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
dialog.addEventListener('close',()=>{dialog.replaceChildren();pending=null;});
function about(){
  modal('Слой · учебный прототип',`<p>Визуальный редактор лендингов с проверкой адаптивности. В основе примера — вымышленный клуб путешествий «Вершина».</p>
    <h3>Как попробовать</h3>
    <ol><li>Выберите текст на холсте и измените его в свойствах.</li>
    <li>Запустите проверку. В примере на ширине 390 px есть две ошибки.</li>
    <li>Из отчёта перейдите к элементу, нажмите «Исправить ширину» и повторите проверку.</li>
    <li>Откройте просмотр или скачайте готовый лендинг.</li></ol>
    <p>При загрузке скриншота браузер подбирает цвета для шаблона. Нейросеть и сервер не подключены. Изменения хранятся в этом браузере.</p>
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
  record();project=p;selected='headline';expanded=new Set(['hero']);
  dialog.close();drawer('');setPan(false);
  setMode('edit');tab('props');
  changed();updateUI();
  setWidth(innerWidth<660?390:1440);runChecks();
  toast('Проект открыт');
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
    <p>Скачается только страница с холста. В неё войдут все фотографии шаблона, включая ваши замены. Исходный макет для сравнения отдельно не добавляется.</p>
    ${outdated||running||!report||report.length?`<div class="notice">${outdated||running||!report?'Для последних правок нет актуального отчёта.':'Есть замечания к вёрстке ('+report.length+').'} Можно выгрузить текущую версию или сначала проверить страницу.</div>`:'<div class="success">Проверки на четырёх ширинах пройдены.</div>'}
    <div class="buttons row">
      <button class="btn" onclick="dialog.close();runChecks(true)">Проверить</button>
      <button class="btn primary" onclick="downloadSite()">${icon('Download')} Скачать ZIP</button>
    </div>`);
}

// Для загруженного макета используется локальная палитра. Текст и слои задаёт шаблон.
function paletteOf(image){
  const c=document.createElement('canvas');
  c.width=64;c.height=64;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,64,64);
  const data=ctx.getImageData(0,0,64,64).data;
  const bins=new Map();
  for(let i=0;i<data.length;i+=4){
    const rgb=Array.from(data.slice(i,i+3)), key=rgb.map(v=>v>>5).join();
    if(!bins.has(key))bins.set(key,{sum:[0,0,0],n:0});
    const b=bins.get(key);
    rgb.forEach((v,j)=>b.sum[j]+=v);
    b.n++;
  }
  const colors=Array.from(bins.values(),b=>{
    const rgb=b.sum.map(n=>n/b.n);
    const sat=Math.max(...rgb)-Math.min(...rgb);
    return {rgb,score:Math.sqrt(b.n)*(sat+2)**1.5};
  });
  const rgb=colors.sort((a,b)=>b.score-a.score)[0].rgb;
  const hex=values=>'#'+values.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('').toUpperCase();
  const luma=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114;
  return {accent:hex(rgb),ink:luma>155?'#15171D':'#FFFFFF',
    pale:hex(rgb.map(v=>235+.07*v)),dark:hex(rgb.map(v=>14+v*.21))};
}
async function loadPicture(file){
  if(!file||!['image/png','image/jpeg'].includes(file.type))throw Error('Выберите PNG или JPG.');
  if(file.size>12*1024*1024)throw Error('Выберите файл меньше 12 МБ.');
  const url=URL.createObjectURL(file), image=new Image();
  image.src=url;
  try{await image.decode();}
  catch{throw Error('Не удалось прочитать изображение. Попробуйте другой файл.');}
  finally{URL.revokeObjectURL(url);}
  const c=document.createElement('canvas'),s=Math.min(1,1800/Math.max(image.width,image.height));
  c.width=Math.max(1,Math.round(image.width*s));c.height=Math.max(1,Math.round(image.height*s));
  const ctx=c.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
  return {uri:c.toDataURL('image/jpeg',.84),name:file.name,palette:paletteOf(c)};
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
let pending=null;
function importDialog(){
  pending=null;
  modal('Загрузить макет',`<p>Загрузите скриншот для сравнения. Браузер подберёт цвета кнопки, секции и подвала. Структура и текст останутся из демопримера.</p>
    <button class="dropzone" id="drop">${icon('CloudUpload',32)}Выберите файл или перетащите сюда<small>PNG или JPG до 12 МБ</small></button>
    <div id="importStatus" role="status"></div>
    <label class="row cover-choice"><input type="checkbox" id="asCover">Использовать файл как фон главного экрана</label>
    <p>Это локальная имитация генерации без ИИ. Черновик заменит текущий проект. Действие можно отменить.</p>
    <div class="buttons row"><button class="btn" onclick="dialog.close()">Отмена</button>
      <button class="btn primary" id="build" disabled>Создать черновик</button></div>`);
  const drop=$('#drop'),status=$('#importStatus'),build=$('#build');
  async function accept(file){
    build.disabled=true;status.textContent='Обрабатываем изображение…';
    try{
      const data=await loadPicture(file);
      if(!drop.isConnected)return;
      pending=data;
      drop.innerHTML=`<img src="${data.uri}" alt="Миниатюра файла">${escapeHTML(data.name)}<small>Выбрать другой файл</small>`;
      status.innerHTML=`<div class="row">Цвет кнопки <span style="background:${data.palette.accent};width:22px;height:22px;border-radius:6px;border:1px solid #ddd"></span>${data.palette.accent}</div>`;
      build.disabled=false;
    }catch(error){status.textContent=error.message;}
  }
  drop.onclick=()=>browsePicture(accept);
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');accept(e.dataTransfer.files[0]);};
  build.onclick=()=>{
    if(!pending)return;
    const p=demoProject();
    p.source={name:pending.name,uri:pending.uri};
    p.name=pending.name.replace(/\.[^.]+$/,'').slice(0,64)||'Новый проект';
    p.items.action.fill=pending.palette.accent;p.items.action.color=pending.palette.ink;
    p.items.club.fill=pending.palette.pale;p.items.footer.fill=pending.palette.dark;
    if($('#asCover').checked){
      p.items.background.asset=pending.uri;
      p.items.background.alt='Обложка страницы';
      p.items.background.dim=36;
    }
    replaceProject(p);
  };
}
