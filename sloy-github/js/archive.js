'use strict';

// ZIP без сжатия. Фотографии уже в WebP или JPEG. Библиотека и сервер не нужны.
function zipFiles(entries) {
  const encoder=new TextEncoder(), chunks=[], index=[];
  let offset=0, indexLength=0;
  function crc32(arr) {
    let v=-1;
    for(const n of arr){
      v^=n;
      for(let b=0;b<8;b++) v=(v>>>1)^((v&1)?0xedb88320:0);
    }
    return (~v)>>>0;
  }
  function block(fields){
    const a=new Uint8Array(fields.reduce((size,[n])=>size+n,0));
    const dv=new DataView(a.buffer);
    let at=0;
    for(const [n,v] of fields){
      if(n===4) dv.setUint32(at,v,true);
      else dv.setUint16(at,v,true);
      at+=n;
    }
    return a;
  }
  const now=new Date(),date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  const time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
  for(const [key,data] of Object.entries(entries)){
    const name=encoder.encode(key), raw=typeof data==='string'?encoder.encode(data):data;
    const common=[[2,20],[2,2048],[2,0],[2,time],[2,date],[4,crc32(raw)],[4,raw.length],[4,raw.length],[2,name.length],[2,0]];
    const head=block([[4,0x04034b50],...common]);
    const central=block([[4,0x02014b50],[2,20],...common,[2,0],[2,0],[2,0],[4,0],[4,offset]]);
    chunks.push(head,name,raw);
    index.push(central,name);
    offset+=head.length+name.length+raw.length;
    indexLength+=central.length+name.length;
  }
  const count=index.length/2;
  const end=block([[4,0x06054b50],[2,0],[2,0],[2,count],[2,count],[4,indexLength],[4,offset],[2,0]]);
  return new Blob([...chunks,...index,end],{type:'application/zip'});
}
function downloadSite(){
  const {html,css}=pageSource(project,true);
  const items={'index.html':html,'style.css':css};
  for(const id of photos){
    if(project.kind==='scan')items['assets/'+id+'.jpg']=bytes(project.items[id].asset||project.resources[id]);
    else items['assets/'+assetFile(project,id)]=bytes(project.items[id].asset||mediaFiles[files[id]]);
  }
  for(const [file,data] of Object.entries(mediaFiles)){
    if(/\.(ttf|txt)$/.test(file)) items['assets/'+file]=bytes(data);
  }
  const a=document.createElement('a');
  a.href=URL.createObjectURL(zipFiles(items));
  a.download=(project.name.replace(/[^\p{L}\d_-]+/gu,'-').replace(/^-|-$/g,'')||'landing')+'.zip';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  $('#dialog').close();
  toast('Архив с лендингом подготовлен');
}
