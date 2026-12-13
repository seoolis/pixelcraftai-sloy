'use strict';

const dialog=$('#dialog');
function modal(title,content,big=false){
  dialog.className=big?'big':'';
  dialog.innerHTML=`<div class="dialog-head row">
    <h2 id="modalHeading">${escapeHTML(title)}</h2>
    <button class="square" title="Закрыть" onclick="dialog.close()">${icon('X',20)}</button>
    </div>${big?content:`<div class="content">${content}</div>`}`;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
});
dialog.addEventListener('close',()=>{dialog.replaceChildren();pending=null;scanTask?.abort();});
function about(){
  modal('Слой · учебный прототип',`<p>Загрузите скриншот сайта. «Слой» распознает строки текста, выделит графику и кнопки и соберёт черновик HTML и CSS.</p>
    <h3>Как попробовать</h3>
    <ol><li>Нажмите «Загрузить макет». Выберите свой скриншот или «Попробовать на примере».</li>
    <li>Нажмите «Распознать макет». Выберите текст или кнопку на холсте и отредактируйте свойства.</li>
    <li>Запустите проверку и откройте «Код». Нажмите «Экспорт», чтобы скачать лендинг.</li></ol>
    <p>Для отдельного теста диагностики выберите «Вернуть демопример» в меню проекта. На ширине 390 px в нём специально оставлены две ошибки.</p>
    <p>Для чтения текста используется Tesseract OCR. Секции, фотографии и кнопки определяются по цвету и геометрии. После импорта проверьте подписи и расположение слоёв. Обработка и сохранение работают в браузере.</p>
    <p>Проект Вероники Малышевой. Прототип собран с помощью ИИ.</p>
    <button class="btn primary" onclick="dialog.close()">К редактору</button>`);
}
function projectDialog(){
  modal('Настройки проекта',`<label class="field">Название проекта
    <input id="newName" maxlength="64" required value="${escapeHTML(project.name)}"></label>
    <p>В этом браузере сохраняется один проект. При отключённом хранилище изменения доступны до закрытия страницы.</p>
    <button class="textlink" onclick="importDialog()">${icon('Upload')} Загрузить новый макет</button>
    <button class="textlink reset" onclick="confirmReset()">${icon('RotateCcw')} Вернуть демопример</button>
    <div class="buttons row"><button class="btn" onclick="dialog.close()">Отмена</button>
    <button id="applyName" class="btn primary">Сохранить</button></div>`);
  const input=$('#newName');
  $('#applyName').onclick=()=>{
    if(!input.value.trim()){input.setCustomValidity('Введите название проекта');input.reportValidity();return;}
    if(input.value.trim()!==project.name){
      record();project.name=input.value.trim();
      updateUI();changed();
    }
    dialog.close();
  };
  input.oninput=()=>input.setCustomValidity('');
  input.onkeydown=e=>{if(e.key==='Enter')$('#applyName').click();};
  input.focus();input.select();
}
function confirmReset(){
  modal('Вернуть демопример?',`<p>Восстановятся исходные тексты, изображения и две учебные ошибки. Отменить замену можно до перезагрузки вкладки.</p>
    <div class="buttons row"><button class="btn" onclick="dialog.close()">Отмена</button>
    <button class="btn primary" onclick="replaceProject(demoProject())">Вернуть пример</button></div>`);
}
function replaceProject(p){
  record();project=p;bindLayers(true);
  dialog.close();drawer('');setPan(false);
  setMode('edit');tab('props');
  changed();updateUI();
  setWidth(initialWidth());runChecks();
  toast(p.kind==='scan'?'Макет перенесён. Выберите слой для правки.':'Проект открыт');
}
function previewPage(){
  modal('Предпросмотр', '<iframe title="Предпросмотр лендинга" id="largePage" sandbox="allow-same-origin"></iframe>',true);
  const doc=fillFrame($('#largePage'),project);
  doc.addEventListener('click',e=>{
    const a=e.target.closest('a');
    if(!a)return;
    const dest=a.getAttribute('href');
    if(dest.startsWith('#')){
      e.preventDefault();
      if(dest==='#')doc.defaultView.scrollTo(0,0);
      else doc.getElementById(dest.slice(1))?.scrollIntoView({behavior:'smooth'});
    }else if(dest.startsWith('mailto:')){
      e.preventDefault();
      const email=doc.getElementById('email');
      email.title='Почтовая ссылка работает в выгруженном HTML';
      const range=doc.createRange();range.selectNodeContents(email);
      const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
    }
  });
  doc.addEventListener('keydown',e=>{if(e.key==='Escape')dialog.close();});
}
function referenceDialog(){
  modal(project.source?.name||'Исходный макет', '<div class="full-ref"><img alt="Исходный макет"></div>',true);
  $('.full-ref img').src=project.source?.uri||'assets/reference.webp';
}
function exportDialog(){
  modal('Экспорт лендинга',`<div class="row">${icon('Archive',24)}<h3>${escapeHTML(project.name)}.zip</h3></div>
    <p>В архиве будут index.html, style.css, фотографии и шрифты. Распакуйте его и откройте index.html в браузере.</p>
    <p>Скачается только страница с холста. В архив попадут ресурсы страницы, включая скрытые слои. Перед публикацией проверьте содержимое изображений.</p>
    ${outdated||running||!report||report.length?`<div class="notice">${outdated||running||!report?'Для последних правок нет актуального отчёта.':'Есть замечания к вёрстке ('+report.length+').'} Можно выгрузить текущую версию или сначала проверить страницу.</div>`:'<div class="success">Проверки на четырёх ширинах пройдены.</div>'}
    <div class="buttons row">
      <button class="btn" onclick="dialog.close();runChecks(true)">Проверить</button>
      <button class="btn primary" onclick="downloadSite()">${icon('Download')} Скачать ZIP</button>
    </div>`);
}


async function loadPicture(file,example=false){
  if(!example&&(!file||!['image/png','image/jpeg'].includes(file.type)))throw Error('Выберите PNG или JPG.');
  if(!example&&file.size>12*1024*1024)throw Error('Выберите файл меньше 12 МБ.');
  if(example)await loadEngine();
  const url=example?window.sloySample:URL.createObjectURL(file), image=new Image();
  image.src=url;
  try{await image.decode();}
  catch{throw Error('Не удалось прочитать изображение. Попробуйте другой файл.');}
  finally{if(!example)URL.revokeObjectURL(url);}
  const s=Math.min(1,1920/image.width,4800/image.height,Math.sqrt(5000000/(image.width*image.height)));
  const ctx=drawSurface(image.width*s,image.height*s);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
  ctx.drawImage(image,0,0,ctx.canvas.width,ctx.canvas.height);
  return {canvas:ctx.canvas,uri:ctx.canvas.toDataURL('image/jpeg',.9),name:example?'sample.png':file.name};
}
function browsePicture(callback){
  const input=$('#imageFile');input.value='';
  input.onchange=()=>{if(input.files[0])callback(input.files[0]);};
  input.click();
}
function pickReplacement(){
  const target=selected;
  browsePicture(async file=>{
    try{
      const data=await loadPicture(file);
      record();
      project.items[target].asset=data.uri;
      changed();renderInspector();
      toast('Изображение заменено');
    }catch(error){toast(error.message);}
  });
}

let pending=null,scanTask=null;
function importDialog(pastedFile){
  pending=null;
  modal('Перенос по скриншоту',`<p>Загрузите снимок страницы без рамки браузера. Распознаем текст, найдём кнопки и изображения и соберём редактируемый HTML и CSS.</p>
    <button class="dropzone" id="drop">${icon('CloudUpload',32)}Выберите файл или перетащите сюда<small>PNG или JPG до 12 МБ · можно вставить Ctrl + V</small></button>
    <button class="textlink" id="sample">${icon('FileImage')}Попробовать на примере</button>
    <label class="field">Язык текста<select id="ocrLang">
      <option value="rus+eng">Русский и английский</option>
      <option value="rus">Русский</option>
      <option value="eng">Английский</option>
    </select></label>
    <div id="importStatus" role="status" hidden></div>
    <p class="privacy">Обработка идёт в браузере. Скриншот не отправляется на сервер. Новый черновик заменит текущий проект. Действие можно отменить.</p>
    <div class="buttons row"><button class="btn" onclick="dialog.close()">Отмена</button>
      <button class="btn primary" id="build" disabled>Распознать макет</button></div>`);
  const drop=$('#drop'),status=$('#importStatus'),build=$('#build'),example=$('#sample'),lang=$('#ocrLang');
  let fileRevision=0;
  function message(text,progress){
    status.hidden=false;status.textContent=text;
    if(progress!==undefined){
      const bar=document.createElement('progress');bar.max=100;bar.value=progress;status.append(bar);
    }
  }
  async function accept(file,isExample=false){
    if(drop.disabled)return;
    const seq=++fileRevision;
    build.disabled=true;pending=null;message('Открываем файл…');
    try{
      const data=await loadPicture(file,isExample);
      if(!drop.isConnected||seq!==fileRevision)return;
      pending=data;
      drop.innerHTML=`<img src="${data.uri}" alt="Миниатюра файла">${escapeHTML(data.name)}<small>${data.canvas.width} × ${data.canvas.height} px · сменить файл</small>`;
      status.hidden=true;build.disabled=false;
    }catch(error){message(error.message);}
  }
  drop.onclick=()=>browsePicture(file=>accept(file));
  example.onclick=()=>accept(null,true);
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');accept(e.dataTransfer.files[0]);};
  drop.onpastefile=accept;
  if(pastedFile)accept(pastedFile);
  build.onclick=async()=>{
    if(!pending||build.disabled)return;
    const input=pending;
    const task=new AbortController();scanTask=task;
    drop.disabled=example.disabled=build.disabled=lang.disabled=true;
    build.textContent='Распознаём…';
    message('Загружаем движок распознавания…',3);
    try{
      await new Promise(r=>setTimeout(r,45));
      const ocr=await recognizeScreen(input.canvas,lang.value,task.signal,progress=>message('Читаем надписи и кнопки…',8+Math.round(.8*progress)));
      task.signal.throwIfAborted();
      message('Выделяем изображения и собираем страницу…',94);
      await new Promise(r=>setTimeout(r,50));
      task.signal.throwIfAborted();
      const p=buildLayout(input.canvas,ocr,input.name);
      scanTask=null;replaceProject(p);
    }catch(err){
      if(task.signal.aborted)return;
      console.warn('Ошибка распознавания',err);
      message(/^[А-ЯЁ]/.test(err.message)?err.message:'Не удалось запустить распознавание. Откройте сайт в актуальном Chrome или Edge и попробуйте ещё раз.');
      drop.disabled=example.disabled=build.disabled=lang.disabled=false;
      build.textContent='Повторить';
    }
  };
}
document.addEventListener('paste',event=>{
  if(event.target.closest?.('input,textarea,[contenteditable]'))return;
  const file=Array.from(event.clipboardData?.files||[]).find(f=>/^image\/(png|jpeg)$/.test(f.type));
  if(!file||dialog.open&&!$('#drop'))return;
  event.preventDefault();
  if(dialog.open)$('#drop').onpastefile(file);
  else importDialog(file);
});
