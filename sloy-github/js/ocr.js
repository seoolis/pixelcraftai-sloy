'use strict';

// Один локальный бандл позволяет запускать редактор и с диска, и из подпапки Pages.
let enginePromise;
function loadEngine(){
  if(window.sloyEngine)return Promise.resolve(window.sloyEngine);
  if(!enginePromise)enginePromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='assets/ocr-data.js';
    script.onload=()=>window.sloyEngine?resolve(window.sloyEngine):reject(Error('Неполный файл распознавания.'));
    script.onerror=()=>{enginePromise=null;reject(Error('Проверьте, что загружен файл assets/ocr-data.js.'));};
    document.head.append(script);
  });
  return enginePromise;
}

// Код выполняется в Web Worker. Все модели уже в архиве, HTTP-запросов к OCR-сервисам нет.
function ocrThread(){
  async function unpack(base64){
    const compressed=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const stream=new ReadableStream({
      start(controller){controller.enqueue(compressed);controller.close();}
    }).pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  self.onmessage=async({data:{wasm,rus,eng,inputs,lang}})=>{
    try{
      let part=0;
      const core=await TesseractCore({
        wasmBinary:await unpack(wasm),
        TesseractProgress(pct){
          self.postMessage({progress:Math.round((part+Math.max(0,Math.min(1,(pct-30)/70)))/inputs.length*100)});
        }
      });
      for(const [code,data] of Object.entries({rus,eng})){
        if(lang.includes(code))core.FS.writeFile(code+'.traineddata',await unpack(data));
      }
      const api=new core.TessBaseAPI();
      core.FS.writeFile('/config','user_defined_dpi 150\n');
      if(api.Init(null,lang,1,'/config')!==0) throw Error('Ошибка инициализации OCR');
      api.SetVariable('tessedit_pageseg_mode','11');
      api.SetVariable('user_defined_dpi','150');
      const results=[];
      for(const image of inputs){
        core.FS.writeFile('/input',new Uint8Array(image));
        if(api.SetImageFile(1,0)===1) throw Error('Не удалось декодировать скриншот.');
        api.Recognize(null);
        results.push(api.GetTSVText());
        part++;
      }
      api.End();
      self.postMessage({results});
    }catch(error){self.postMessage({error:String(error)});}
  };
}
async function runOCR(inputs,lang,signal,update){
  const {code,...models}=await loadEngine();
  signal.throwIfAborted();
  const url=URL.createObjectURL(new Blob([code,'\n(',ocrThread.toString(),')();'],{type:'text/javascript'}));
  const worker=new Worker(url);
  try{
    return await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      worker.onmessage=({data})=>{
        if(data.results)resolve(data.results);
        else if(data.error)reject(Error(data.error));
        else update(data.progress);
      };
      worker.onerror=e=>reject(Error(e.message||'Ошибка запуска WebAssembly'));
      worker.postMessage({...models,inputs,lang},inputs);
    });
  }finally{worker.terminate();URL.revokeObjectURL(url);}
}

function drawSurface(w,h){
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w));canvas.height=Math.max(1,Math.round(h));
  return canvas.getContext('2d',{willReadFrequently:true});
}
function pngBytes(canvas){
  return new Promise((res,rej)=>canvas.toBlob(blob=>blob?res(blob.arrayBuffer()):rej(Error('Ошибка обработки изображения.')),'image/png'));
}
async function recognizeScreen(surface,lang,signal,update){
  const w=surface.width,h=surface.height;
  const im=surface.getContext('2d').getImageData(0,0,w,h);
  const boxes=buttonCandidates(im);
  const factor=Math.min(2.5,Math.max(1,1900/w),Math.sqrt(6500000/(w*h)));
  const ctx=drawSurface(w*factor,h*factor);
  ctx.drawImage(surface,0,0,ctx.canvas.width,ctx.canvas.height);
  const inputs=[await pngBytes(ctx.canvas)];
  // Выделяем светлые надписи на тёмных панелях, фотографиях и кнопках.
  const pixels=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height);
  const data=pixels.data;
  for(let i=0;i<data.length;i+=4){
    const y=Math.min(data[i],data[i+1],data[i+2]);
    data[i]=data[i+1]=data[i+2]=Math.min(255,Math.max(0,(222-y)*4));
  }
  ctx.putImageData(pixels,0,0);
  inputs.push(await pngBytes(ctx.canvas));
  if(boxes.length)inputs.push(await pngBytes(buttonSheet(im,boxes)));
  const results=await runOCR(inputs,lang,signal,update);
  return {factor,results,boxes};
}
