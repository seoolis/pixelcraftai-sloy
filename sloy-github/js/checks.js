'use strict';

const sizes=[1440,1024,768,390];
const devices=['Monitor','Laptop','Tablet','Smartphone'];
const deviceTitles=['Монитор','Ноутбук','Планшет','Телефон'];
let report=null, outdated=false, running=false, revision=0;
function inspectDOM(doc,width){
  const found=[];
  const outside=new Set();
  for(const node of doc.querySelectorAll('[id]')){
    const box=node.getBoundingClientRect();
    if(!box.width||!box.height) continue;
    const over=Math.max(-box.left,box.right-width);
    // Не дублируем ошибку родительского блока для каждого вложенного элемента.
    if(over>1 && !Array.from(outside).some(parent=>parent.contains(node))){
      found.push({id:node.id,type:'overflow',width,pixels:Math.ceil(over)});
      outside.add(node);
    }
    if(['action','contact'].includes(node.id) && node.scrollWidth>node.clientWidth+1){
      found.push({id:node.id,type:'clip',width,pixels:node.scrollWidth-node.clientWidth});
    }
  }
  return found;
}
async function runChecks(open=false){
  if(open){tab('checks');drawer('right');}
  if(running) return;
  const stamp=revision;
  running=true;
  const lab=$('#lab');
  syncReport();
  try{
    const frames=sizes.map(width=>{
      const frame=document.createElement('iframe');
      frame.width=width;
      frame.height=1000;
      frame.setAttribute('sandbox','allow-same-origin');
      lab.append(frame);
      const doc=fillFrame(frame,project,true);
      doc.body.getBoundingClientRect();
      return {doc,width};
    });
    await Promise.all(frames.map(({doc})=>doc.fonts.ready));
    report=frames.flatMap(({doc,width})=>inspectDOM(doc,width));
    outdated=stamp!==revision;
  }catch(e){
    report=null;outdated=true;
    toast('Проверку не удалось завершить. Запустите ещё раз.');
    console.error(e);
  }finally{
    running=false;
    lab.replaceChildren();
    syncReport();
    renderTree();
  }
}
function syncReport(){
  const count=$('#count');
  count.hidden=running||(!outdated&&!report?.length);
  count.textContent=outdated?'•':report?.length||'';
  $('#smallCount').hidden=count.hidden;
  $('#smallCount').textContent=count.textContent;
  count.title=outdated?'После правки нужна повторная проверка':'Найдено проблем';
  $('#run').disabled=running;
  $('#run').innerHTML=icon(running?'RefreshCw':'ScanLine')+(running?'Проверяем…':outdated||activeTab==='checks'?'Проверить ещё раз':'Проверить макет');
  if(activeTab==='checks') renderReport();
}
function problemName(issue){
  return issue.type==='clip'?'Текст кнопки обрезан':'Выход за край экрана';
}
function renderReport(){
  const panel=$('#inspector');
  if(running||!report){
    panel.innerHTML=`<div class="section"><h3>${running?'Проверяем страницу…':'Запустите проверку'}</h3></div>`;
    return;
  }
  const widths=sizes.map((w,i)=>{
    const error=report.some(r=>r.width===w);
    return `<button class="size-check row" onclick="setWidth(${w});drawer('')">${icon(devices[i])}${w} px
      <span class="${error?'warn':'ok'}">${icon(error?'CircleAlert':'CircleCheck',17)}</span></button>`;
  }).join('');
  const list=report.map((r,i)=>`<button class="issue" onclick="jumpTo(${i})">
    <strong>${icon('TriangleAlert',17)} ${problemName(r)}</strong>
    <span>${layers[r.id][0]} · ${r.width} px · #${r.id}</span>
    <small>${r.type==='clip'?'Не хватает':'За границей окна'} ${r.pixels} px</small>
    <b>Перейти к элементу</b>
  </button>`).join('');
  panel.innerHTML=`<div class="section checklist">
    <h3>Адаптивность</h3>
    <p>Проверяем выход за край экрана и обрезку текста в кнопках.</p>
    <div class="pair">${widths}</div></div>
    <div class="section">
    ${outdated?'<p class="notice">Макет изменён. Запустите проверку ещё раз, чтобы обновить отчёт.</p>':''}
    <h3>${outdated?'Прошлая проверка':'Результат'} · ${report.length}</h3>
    ${list||`<div class="success">${icon('CircleCheck',24)}<b>Нарушений не найдено</b><p>Обе проверки пройдены на четырёх ширинах.</p></div>`}
    </div>`;
}
function jumpTo(index){
  const item=report[index];
  if(!item) return;
  setWidth(item.width);
  selectLayer(item.id,true);
}
function helpFix(id){
  const el=project.items[id];
  if(!mobility.includes(id)||!el.mobileWidth) return '';
  const issue=report?.find(item=>item.id===id);
  if(!issue) return '';
  return `<div class="notice"><strong>${problemName(issue)} · ${issue.width} px</strong>
    <p>Для телефона задана ширина ${el.mobileWidth} px. Разрешите браузеру подобрать её автоматически.</p>
    <button class="btn" onclick="autoWidth()">Исправить ширину</button></div>`;
}
function autoWidth(){
  changeField('mobileWidth',0);
  renderInspector();
  toast('Ширина подобрана. Повторите проверку.');
}
