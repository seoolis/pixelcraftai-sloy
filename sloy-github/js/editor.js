'use strict';

const storeKey='sloy.editor.2';
function readDraft(){
  try{
    const p=JSON.parse(localStorage.getItem(storeKey));
    if(p?.kind==='scan'&&p.sections?.length&&p.items?.section1)return p;
    if(p?.items && Object.keys(defaults).every(k=>p.items[k])) return p;
  }catch{}
  return demoProject();
}
let project=readDraft(), selected='headline', activeTab='props', mode='edit', fileType='html';
let viewport=1440, scale=1, customZoom=null, pan=false;
let expanded=new Set(['hero']);
function bindLayers(reset=false){
  useProjectLayers(project);
  if(reset||!layers[selected]){
    selected=project.kind==='scan'?(Object.keys(layers).find(k=>layers[k][2]==='h1')||
      Object.keys(layers).find(k=>'text' in project.items[k])||roots[0]):'headline';
    expanded=new Set(groups.filter(g=>layers[g][3].includes(selected)));
    activeTab='props';
    $('#propsTab').setAttribute('aria-pressed','true');
    $('#checksTab').setAttribute('aria-pressed','false');
    report=null;
  }
}
let undoList=[], redoList=[], previousField='', previousTime=0;
let saveTimer, toastTimer;
const canvas=$('#canvas'), space=$('#workspace'), inspector=$('#inspector');
document.querySelectorAll('i[data-icon]').forEach(n=>n.outerHTML=icon(n.dataset.icon));
function toast(message){
  $('#toast').textContent=message;
  $('#toast').hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#toast').hidden=true,3000);
}
function save(){
  clearTimeout(saveTimer);
  try{
    localStorage.setItem(storeKey,JSON.stringify(project));
    $('#saved').innerHTML=icon('CircleCheck',16)+'Сохранено';
    $('#saved').title='Сохранено только в этом браузере';
  }catch{
    $('#saved').innerHTML=icon('CircleAlert',16)+'Не сохранено';
    $('#saved').title='Браузер запретил запись или закончилось место';
    toast('Не удалось сохранить в браузере. До закрытия вкладки скачайте ZIP.');
  }
}
function record(field=''){
  const now=Date.now();
  if(!field||field!==previousField||now-previousTime>750){
    undoList.push(structuredClone(project));
    if(undoList.length>45) undoList.shift();
  }
  previousField=field;
  previousTime=now;
  redoList=[];
}
function travel(step){
  const [from,to]=step===-1?[undoList,redoList]:[redoList,undoList];
  if(!from.length) return;
  to.push(project);
  const last=project;
  project=from.pop();
  const swapped=project.kind!==last.kind||project.source?.uri!==last.source?.uri;
  bindLayers(swapped);
  previousField='';
  changed();
  updateUI();
  if(swapped){setWidth(initialWidth());runChecks();}
}
function changed(){
  revision++;
  outdated=true;
  $('#saved').innerHTML='Сохраняем…';
  clearTimeout(saveTimer);
  saveTimer=setTimeout(save,300);
  $('#undo').disabled=!undoList.length;
  $('#redo').disabled=!redoList.length;
  syncReport();
  paint();
  if(mode==='code') changeFile(fileType);
}
function changeField(key,value,group=false){
  const item=project.items[selected];
  if(item[key]===value) return;
  record(group?selected+key:'');
  item[key]=value;
  changed();
}
function updateUI(){
  $('#projectName').textContent=project.name;
  document.title=project.name+' — Слой';
  $('#filename').textContent=project.source?.name||'altai.webp';
  $('#thumbImage').src=project.source?.uri||'assets/reference.webp';
  $('#scanSummary').hidden=project.kind!=='scan';
  if(project.kind==='scan'){
    const n=project.stats;
    $('#scanSummary').innerHTML=`<span title="Текстовые слои">${icon('Type',15)} ${Number(n.texts)}</span><span title="Кнопки">${icon('RectangleHorizontal',16)} ${Number(n.buttons)}</span><span title="Изображения">${icon('Image',16)} ${Number(n.photos)}</span>`;
  }
  $('#undo').disabled=!undoList.length;
  $('#redo').disabled=!redoList.length;
  renderTree();
  renderInspector();
}
function setMode(value){
  mode=value;
  $('#editMode').setAttribute('aria-pressed',mode==='edit');
  $('#codeMode').setAttribute('aria-pressed',mode==='code');
  $('#phoneMode').innerHTML=mode==='edit'?icon('CodeXml')+'Код':icon('MousePointer2')+'Холст';
  $('#codeView').hidden=mode==='edit';
  space.hidden=mode!=='edit';
  $('.toolbar').hidden=mode!=='edit';
  if(mode==='code') changeFile(fileType);
  else requestAnimationFrame(layout);
}
function changeFile(which){
  fileType=which;
  const code=pageSource(project,true)[which];
  $('#htmlFile').setAttribute('aria-pressed',which==='html');
  $('#cssFile').setAttribute('aria-pressed',which==='css');
  $('#source').textContent=code;
}
async function copyCode(){
  try{
    await navigator.clipboard.writeText($('#source').textContent);
    toast('Код скопирован');
  }catch{
    const r=document.createRange(),s=window.getSelection();
    r.selectNodeContents($('#source'));s.removeAllRanges();s.addRange(r);
    toast(document.execCommand('copy')?'Код скопирован':'Нажмите Ctrl + C, чтобы скопировать код');
  }
}
function drawer(side){
  if((side==='right'&&innerWidth>960)||(side==='left'&&innerWidth>1120)) side='';
  document.body.dataset.drawer=side;
  $('#shade').hidden=!side;
}
function tab(value){
  activeTab=value;
  $('#propsTab').setAttribute('aria-pressed',value==='props');
  $('#checksTab').setAttribute('aria-pressed',value==='checks');
  inspector.scrollTop=0;
  renderInspector();
  syncReport();
}
function toggle(k){
  if(expanded.has(k)) expanded.delete(k);
  else expanded.add(k);
  renderTree();
}
function foldTree(){
  expanded=expanded.size?new Set():new Set(groups);
  renderTree();
}
function setHidden(k){
  record();
  project.items[k].hidden=!project.items[k].hidden;
  changed();renderTree();renderInspector();
}
function renderTree(){
  const fold=$('#fold');
  fold.innerHTML=icon(expanded.size?'ChevronsDownUp':'ChevronsUpDown');
  fold.title=expanded.size?'Свернуть все слои':'Развернуть все слои';
  function branch(k){
    const [label,symbol,,kids]=layers[k], open=expanded.has(k), hide=project.items[k].hidden;
    const row=project.items[k];
    const title=project.kind==='scan'&&!kids?(row.text||row.alt||label):label;
    return `<div class="branch">
    <div class="layer row ${k===selected?'current':''} ${hide?'muted':''}">
      ${kids?`<button class="twist" aria-expanded="${open}" title="${open?'Свернуть':'Развернуть'}" onclick="toggle('${k}')">${icon(open?'ChevronDown':'ChevronRight',15)}</button>`:'<span class="twist"></span>'}
      <button class="layer-name" title="${escapeHTML(title)}" onclick="selectLayer('${k}',true)">${icon(symbol,17)}<span>${escapeHTML(title)}</span></button>
      <button class="eye" title="${hide?'Показать':'Скрыть'} слой" onclick="setHidden('${k}')">${icon(hide?'EyeOff':'Eye',15)}</button>
    </div>
    ${kids&&open?`<div class="children">${kids.map(branch).join('')}</div>`:''}</div>`;
  }
  $('#tree').innerHTML=roots.map(branch).join('');
}
function selectLayer(k,scroll=false){
  if(!layers[k])return;
  selected=k;
  previousField='';
  for(let i=0;i<2;i++) for(const id of groups)
    if(layers[id][3].includes(k)){expanded.add(id);k=id;break;}
  renderTree();
  tab('props');
  setPan(false);
  if(mode!=='edit') setMode('edit');
  drawer('right');
  requestAnimationFrame(()=>{
    layout();
    if(scroll) reveal();
    $('.current')?.scrollIntoView({block:'nearest'});
  });
}
function initialWidth(){
  if(innerWidth<660||project.width<=620)return 390;
  return project.width?sizes.slice(0,3).sort((a,b)=>Math.abs(a-project.width)-Math.abs(b-project.width))[0]:1440;
}
function setWidth(w){
  viewport=w;customZoom=null;
  setMode('edit');
  $('#devices').innerHTML=sizes.map((size,i)=>`<button title="${deviceTitles[i]} · ${size} px" aria-pressed="${size===viewport}" onclick="setWidth(${size})">${icon(devices[i],19)}${size===viewport?`<span>${size} px</span>`:''}</button>`).join('');
  canvas.width=w;
  space.scrollTo(0,0);
  layout();
  canvas.contentDocument.fonts.ready.then(layout);
}
function fitZoom(){customZoom=null;layout();}
function changeZoom(delta){
  const old=scale;
  customZoom=Math.max(.15,Math.min(2,Math.round((scale+delta*.1)*100)/100));
  const top=(space.scrollTop+space.clientHeight/2)/old;
  const left=(space.scrollLeft+space.clientWidth/2)/old;
  layout();
  space.scrollTo(left*scale-space.clientWidth/2,top*scale-space.clientHeight/2);
}
function layout(){
  if(!space.clientWidth||!canvas.contentDocument?.body) return;
  const d=canvas.contentDocument;
  const pad=parseFloat(getComputedStyle($('#mat')).paddingLeft);
  scale=customZoom||Math.min(1,(space.clientWidth-2*pad)/viewport);
  const height=Math.ceil(d.body.getBoundingClientRect().height);
  canvas.height=height;
  canvas.style.transform=`scale(${scale})`;
  const paper=$('#paper');
  paper.style.width=viewport*scale+'px';
  paper.style.height=height*scale+'px';
  $('#percent').textContent=Math.round(scale*100)+'%';
  const r=d.getElementById(selected)?.getBoundingClientRect(),line=$('#selection');
  line.hidden=pan||!r||!r.width||!r.height;
  if(line.hidden)return;
  const canResize='size' in project.items[selected];
  const margin=canResize?6:3;
  Object.assign(line.style,{width:scale*r.width+2*margin+'px',height:scale*r.height+2*margin+'px',
    left:r.left*scale-margin+'px',top:r.top*scale-margin+'px'});
  $('#tag').textContent=layers[selected][2].toUpperCase();
  line.classList.toggle('resizable',canResize);
}
function reveal(){
  const mark=$('#selection');
  if(mark.hidden)return;
  const r=mark.getBoundingClientRect(),a=space.getBoundingClientRect();
  if(r.top<a.top+24||r.bottom>a.bottom||r.left<a.left||r.right>a.right)
    space.scrollBy({top:r.top-a.top-Math.max(52,(a.height-r.height)/2),left:r.left-a.left-(a.width-r.width)/2});
}
function paint(){
  const d=fillFrame(canvas,project,true);
  layout();
  d.fonts.ready.then(layout);
}
function setPan(value){
  pan=value;
  space.classList.toggle('pan',pan);
  $('#select').setAttribute('aria-pressed',!pan);
  $('#hand').setAttribute('aria-pressed',pan);
  layout();
}
let grip;
space.addEventListener('pointerdown',e=>{
  if(!pan)return;
  grip=[e.clientX+space.scrollLeft,e.clientY+space.scrollTop];
  space.setPointerCapture(e.pointerId);
});
space.addEventListener('pointermove',e=>{if(grip)space.scrollTo(grip[0]-e.clientX,grip[1]-e.clientY);});
space.addEventListener('lostpointercapture',()=>grip=null);
function setupCanvas(){
  const d=canvas.contentDocument;
  d.addEventListener('paste',event=>{
    const file=Array.from(event.clipboardData?.files||[]).find(f=>/^image\/(png|jpeg)$/.test(f.type));
    if(file&&!dialog.open){event.preventDefault();importDialog(file);}
  });
  d.addEventListener('click',e=>{
    e.preventDefault();
    const id=e.target.closest('[id]')?.id||(project.kind==='scan'?roots[0]:'background');
    selectLayer(id==='hero'?'background':id);
  });
  d.addEventListener('dblclick',e=>{
    e.preventDefault();
    const area=$('#content');
    if(area){area.focus();area.select();}
  });
  d.addEventListener('wheel',e=>{
    if(e.ctrlKey) return;
    space.scrollBy(e.deltaX,e.deltaY);
    e.preventDefault();
  },{passive:false});
  d.addEventListener('keydown',keys);
  new ResizeObserver(layout).observe(d.body);
}

// Метка перемещает слой, угловые маркеры регулируют размер шрифта.
const controlBox=$('#selection');
controlBox.querySelectorAll('i').forEach(n=>n.title='Потяните, чтобы изменить размер шрифта');
controlBox.addEventListener('pointerdown',e=>{
  if(e.button!==0||pan)return;
  e.preventDefault();
  const moving=e.target.id==='tag';
  const item=project.items[selected];
  const {size,x,y}=item;
  if(!moving&&!size)return;
  const handle=[...controlBox.querySelectorAll('i')].indexOf(e.target);
  const initial=controlBox.getBoundingClientRect();
  const clamp=(n,limit,low=-limit)=>Math.min(limit,Math.max(low,Math.round(n)));
  let modified=false;
  controlBox.setPointerCapture(e.pointerId);
  controlBox.onpointermove=event=>{
    const dx=event.clientX-e.clientX, dy=event.clientY-e.clientY;
    if(!modified){
      if(Math.hypot(dx,dy)<3)return;
      record();
      modified=true;
    }
    if(moving){
      item.x=clamp(x+dx/scale,1440);
      item.y=clamp(y+dy/scale,900);
    }else{
      const ratio=((handle%2?dx:-dx)*initial.width+(handle>1?dy:-dy)*initial.height)/
        (initial.width**2+initial.height**2);
      item.size=clamp(size*(1+ratio),180,8);
    }
    for(const key of moving?['x','y']:['size']){
      const input=inspector.querySelector('[data-key="'+key+'"]');
      if(input)input.value=item[key];
    }
    paint();
  };
  controlBox.onlostpointercapture=()=>{
    controlBox.onpointermove=null;
    if(modified)changed();
  };
});

function num(key,label,lo,hi,unit='px',step=1,symbol=''){
  return `<label class="field">${label?`<span>${label}</span>`:''}
    <span class="control">${symbol?icon(symbol,16):''}<input type="number" aria-label="${label||key}" data-key="${key}" value="${project.items[selected][key]}" min="${lo}" max="${hi}" step="${step}"><em>${unit}</em></span></label>`;
}
function choice(key,items){
  return `<select aria-label="${key==='font'?'Шрифт':'Начертание'}" data-key="${key}">${Object.entries(items).map(([v,name])=>`<option value="${v}" ${String(project.items[selected][key])===v?'selected':''}>${name}</option>`).join('')}</select>`;
}
function color(key,name){
  const hex=project.items[selected][key];
  return `<label class="field color">${name}<span class="control">
    <input type="color" aria-label="${name}" data-key="${key}" value="${hex}">
    <input type="text" data-hex="${key}" aria-label="${name} HEX" value="${hex}" maxlength="7" spellcheck="false">
    ${icon('Palette',16)}</span></label>`;
}
function renderInspector(){
  if(activeTab==='checks'){renderReport();return;}
  const id=selected,f=project.items[id], [name,symbol,tagName]=layers[id];
  const text='text' in f;
  const alignment=['left','center','right','justify'];
  inspector.innerHTML=`<div class="section heading">
    <div class="row"><span class="symbol">${icon(symbol,19)}</span><h2>${name}</h2><span class="tag">${tagName.toUpperCase()}</span>
      <button class="square" title="Сбросить свойства слоя" onclick="resetLayer()">${icon('RotateCcw',16)}</button></div>
    ${f.hidden?`<p class="notice">Слой скрыт. <button onclick="setHidden('${id}')">Показать</button></p>`:''}
    ${helpFix(id)}
    ${text&&project.kind==='scan'?importControls(f):''}
    ${text?`<label class="field">Текст
      <textarea id="content" rows="${id==='aboutText'?5:id==='menu'?3:2}" data-key="text" maxlength="${id==='aboutText'||project.kind==='scan'?1500:240}">${escapeHTML(f.text)}</textarea></label>
      ${id==='menu'?'<p>Три ссылки, каждая с новой строки.</p>':''}`:''}
    ${photos.includes(id)?`<img class="asset" src="${f.asset||project.resources?.[id]||localURLs[files[id]]}" alt="">
      <button class="btn wide" onclick="pickReplacement()">${icon('Replace')}Заменить фото</button>
      <label class="field">Описание фото<input data-key="alt" value="${escapeHTML(f.alt)}" maxlength="180"></label>
      ${num('position','Фокус по горизонтали',0,100,'%')}
      ${id==='background'?num('dim','Затемнение',0,100,'%'):''}`:''}
    ${groups.includes(id)?`<p>Вложенные слои (${layers[id][3].length})</p>
      <div class="inner-list">${layers[id][3].map(key=>`<button onclick="selectLayer('${key}',true)">${icon(layers[key][1],16)}${layers[key][0]}${icon('ChevronRight',15)}</button>`).join('')}</div>`:''}
    </div>
    ${text?`<div class="section type">
      <h3>Типографика</h3>
      ${choice('font',Object.fromEntries(Object.keys(families).map(v=>[v,v])))}
      <div class="pair weight">${choice('weight',{400:'Regular',500:'Medium',600:'SemiBold',700:'Bold'})}${num('size','',8,180)}</div>
      <div class="pair">${num('line','Интерлиньяж',60,250,'%',1,'ArrowUpDown')}${num('tracking','Трекинг',-8,20,'px',.1,'ArrowLeftRight')}</div>
      <div class="align row">${alignment.map((align,i)=>`<button aria-pressed="${f.align===align}" title="${['По левому краю','По центру','По правому краю','По ширине'][i]}" onclick="changeField('align','${align}');renderInspector()">${icon('Align'+align[0].toUpperCase()+align.slice(1))}</button>`).join('')}</div>
      ${color('color','Цвет текста')}
    </div>`:''}
    ${'fill' in f||'radius' in f?`<div class="section"><h3>Оформление</h3>
      ${'fill' in f?color('fill','Цвет фона'):''}
      ${'radius' in f?num('radius','Скругление',0,120):''}</div>`:''}
    <div class="section">
      <h3>Расположение</h3>
      ${project.kind==='scan'&&'width' in f?`<div class="pair">${num('width','Ширина',1,4200)}${f.role==='button'||f.role==='img'?num('height','Высота',1,6000):num('left','Слева',0,4200)}</div>`:''}
      <div class="pair">${num('x','Сдвиг X',-1440,1440)}${num('y','Сдвиг Y',-900,900)}</div>
      ${id==='cards'?num('gap','Промежуток',0,100):''}
      ${mobility.includes(id)?num('mobileWidth','Ширина на телефоне',0,1200)+'<p>0 — автоматическая ширина.</p>':''}
    </div>`;
  const size=inspector.querySelector('[data-key="size"]');
  if(size) size.setAttribute('aria-label','Размер шрифта');
}
function importControls(f){
  const types=['h1','h2','p','button'];
  return `<label class="field">Тип слоя
    <select onchange="convertRole(this.value)" id="roleChoice">
      ${types.map(role=>`<option value="${role}" ${f.role===role?'selected':''}>${roleNames[role]} · ${role.toUpperCase()}</option>`).join('')}
    </select></label>
    ${f.role==='button'?`<label class="field">Переход при нажатии
      <select data-key="link"><option value="">Без действия</option>
      ${project.sections.map(({id},i)=>`<option value="${id}" ${id===f.link?'selected':''}>Секция ${i+1}</option>`).join('')}</select>
    </label>`:''}
    ${f.confidence<83?'<p class="notice">Проверьте текст по исходнику. Распознавание могло ошибиться.</p>':''}`;
}
function convertRole(role){
  const item=project.items[selected];
  if(item.role===role||!['h1','h2','p','button'].includes(role))return;
  record();
  if(role==='button'){
    Object.assign(item,{fill:'#6045D9',color:'#FFFFFF',radius:8,link:'',mobileWidth:0,align:'center',
      height:Math.round(item.size*2.35),width:Math.min(project.width-item.left,item.width+Math.ceil(item.size*1.6))});
  }else if(item.role==='button'){
    const orig=project.original[selected];
    for(const k of ['fill','radius','link','mobileWidth'])delete item[k];
    item.color=orig.role==='button'?'#222233':orig.color;
  }
  item.role=role;
  useProjectLayers(project);
  changed();renderTree();renderInspector();
}
function resetLayer(){
  record();
  project.items[selected]=structuredClone((project.original||defaults)[selected]);
  useProjectLayers(project);
  changed();renderInspector();renderTree();
}
function editValue(e){
  const el=e.target,key=el.dataset.key,hex=el.dataset.hex;
  if(hex){
    const value=el.value.replace(/^#/,'').toUpperCase();
    if(/^[A-F0-9]{6}$/.test(value)){
      changeField(hex,'#'+value,true);
      inspector.querySelector(`[data-key="${hex}"]`).value='#'+value;
    }else if(e.type==='change')el.value=project.items[selected][hex];
  }
  if(!key)return;
  let v=el.value;
  if(el.type==='number'){
    if(v===''||!el.validity.valid){
      if(e.type==='change') el.value=project.items[selected][key];
      return;
    }
    v=Number(v);
  }
  if(key==='weight') v=Number(v);
  if(el.type==='color'){
    v=v.toUpperCase();
    inspector.querySelector(`[data-hex="${key}"]`).value=v;
  }
  changeField(key,v,true);
  if(project.kind==='scan'&&(key==='text'||key==='alt'))renderTree();
  if(key==='mobileWidth'&&e.type==='change')renderInspector();
}
inspector.addEventListener('input',editValue);
inspector.addEventListener('change',editValue);
function keys(e){
  if($('#dialog').open||e.target.matches('input,textarea,select'))return;
  const k=e.code;
  if((e.ctrlKey||e.metaKey)&&(k==='KeyZ'||k==='KeyY')){
    e.preventDefault();travel(e.shiftKey||k==='KeyY'?1:-1);
  }else if(e.ctrlKey||e.metaKey||e.altKey) return;
  else if(k==='Escape'){drawer('');setPan(false);}
  else if(k==='KeyH') setPan(true);
  else if(k==='KeyV') setPan(false);
}
document.addEventListener('keydown',keys);
window.addEventListener('resize',()=>{layout();if(innerWidth>1120)drawer('');});
window.addEventListener('pagehide',save);
function initialize(){
  bindLayers(true);
  paint();
  setupCanvas();
  setWidth(initialWidth());
  updateUI();
  save();
  runChecks();
}
initialize();
