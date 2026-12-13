'use strict';

// Определяем крупные секции по протяжённым горизонтальным границам.
function findSections(im,rows){
  const w=im.width,h=im.height,d=im.data;
  const cuts=[0],step=Math.max(2,Math.floor(w/100));
  for(let y=1;y<h;y++){
    let hits=0;
    for(let x=0;x<w;x+=step){
      const i=(y*w+x)*4,j=i-w*4;
      if(Math.abs(d[i]-d[j])+Math.abs(d[i+1]-d[j+1])+Math.abs(d[i+2]-d[j+2])>20)hits++;
    }
    if(hits<w/step*.78||y-cuts.at(-1)<40||h-y<30)continue;
    if(rows.some(r=>r.y+2<y&&r.y+r.h-2>y))continue;
    // Отсекаем шумные края внутри фотографий.
    const flat=dy=>{
      const c=rgbAt(im,0,y+dy);
      let same=0;
      for(let x=0;x<w;x+=step)if(distance(c,rgbAt(im,x,y+dy))<14)same++;
      return same>w/step*.62;
    };
    if(flat(0)||flat(-1))cuts.push(y);
    if(cuts.length===32)break;
  }
  return cuts.map((y,i)=>({x:0,y,w,h:(cuts[i+1]||h)-y}));
}

function inkInfo(im,b){
  const bg=b.fill||commonColor(edges(im,b));
  const colors=[];
  const inner=b.button?clipBox(b,-Math.floor(b.h*.2),im.width,im.height):b;
  const step=Math.max(1,Math.floor(Math.sqrt(inner.w*inner.h/15000)));
  for(let y=inner.y;y<inner.y+inner.h;y+=step)for(let x=inner.x;x<inner.x+inner.w;x+=step){
    const c=rgbAt(im,x,y);
    const diff=distance(bg,c);
    if(diff>22)colors.push({c,diff});
  }
  colors.sort((a,b)=>b.diff-a.diff);
  const fg=commonColor(colors.slice(0,Math.ceil(colors.length*.42)).map(v=>v.c));
  const count=colors.filter(p=>p.diff>distance(fg,bg)*.52).length;
  return {bg,fg,ink:count*step*step};
}

// Подбираем шрифт и размер по длине строки, высоте букв и площади штрихов.
function fitType(b,ink,ctx){
  if(b.button)return {font:'Onest',size:cap(Math.round(b.inkHeight*1.14),10,Math.round(b.h*.54)),weight:500,offset:0};
  let best={score:Infinity};
  for(const font of ['Onest','Arial','Georgia']){
    for(const weight of (font==='Onest'?[400,500,600,700]:[400,700])){
      ctx.font=`${weight} 64px ${font}`;
      const m=ctx.measureText(b.text);
      const width=m.actualBoundingBoxLeft+m.actualBoundingBoxRight||m.width;
      const height=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
      const z=cap(b.w/Math.max(1,width),.14,2.75);
      const size=cap(Math.round(z*64),Math.max(8,Math.floor(b.h*.7)),Math.min(180,Math.floor(b.h*2.15)));
      const ideal=height*z;
      const area=ink/(b.w*b.h);
      const base=weight>=700?.414:weight>=600?.366:weight>=500?.307:.269;
      const score=Math.abs(Math.log((ideal+1)/(b.h+1)))+Math.abs(area-base)*.89+
        (font==='Georgia'?.145:font==='Arial'?.033:0);
      if(score>=best.score)continue;
      const baseline=((m.fontBoundingBoxAscent||57)-(m.fontBoundingBoxDescent||14))/2;
      const offset=((m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2-baseline)*size/64;
      best={score,font,weight,size,offset};
    }
  }
  return best;
}

// Удаляем распознанную надпись до извлечения графики. На однотонном фоне
// восстанавливаем заливку, на фото заполняем штрихи ближайшими пикселями.
function eraseInk(im,row,fg){
  const pad=cap(Math.round(row.h*.10),3,9);
  const b=clipBox(row,pad,im.width,im.height);
  const border=edges(im,b,1),bg=commonColor(border);
  const flat=border.filter(c=>distance(c,bg)<11).length>border.length*.76;
  const {x,y,w,h}=b,d=im.data,stride=im.width;
  const mask=new Uint8Array(w*h);
  if(!flat&&!row.button){
    const limit=cap(distance(bg,fg)*.52,25,100);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const c=rgbAt(im,x+i,y+j);
      if(distance(c,fg)>limit)continue;
      for(let yy=Math.max(j-2,0);yy<=Math.min(h-1,j+2);yy++)
        mask.fill(1,yy*w+Math.max(i-2,0),yy*w+Math.min(i+3,w));
    }
  }else mask.fill(1);
  for(let i=0;i<w;i++){
    let j=0;
    while(j<h){
      if(!mask[j*w+i]){j++;continue;}
      const start=j;
      while(j<h&&mask[j*w+i])j++;
      const top=flat?bg:rgbAt(im,x+i,Math.max(0,y+start-1));
      const bottom=flat?bg:rgbAt(im,x+i,y+j);
      for(let yy=start;yy<j;yy++){
        const a=(yy-start+1)/(j-start+1);
        const pos=((y+yy)*stride+x+i)*4;
        for(let channel=0;channel<3;channel++)d[pos+channel]=top[channel]*(1-a)+bottom[channel]*a;
      }
    }
  }
}

// Выделяем отдельные фотографии, логотипы и панели на очищенном холсте.
function detectArt(im,section){
  const sw=im.width,sy=section.y,sh=section.h;
  const step=cap(Math.round(sw/330),2,7);
  const w=Math.ceil(sw/step),h=Math.ceil(sh/step);
  const colors=[];
  for(let y=sy;y<sy+sh;y+=4)for(let x=0;x<sw;x+=Math.max(5,Math.floor(sw/44)))colors.push(rgbAt(im,x,y));
  const bg=commonColor(colors),mask=new Uint8Array(w*h);
  const plain=colors.filter(c=>distance(c,bg)<13).length/colors.length;
  if(plain<.19)return {bg,art:[{...section,under:true}]};
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let different=0;
    for(let y=0;y<step;y+=2)for(let x=0;x<step;x+=2){
      if(distance(rgbAt(im,i*step+x,sy+j*step+y),bg)>18)different++;
    }
    if(different>Math.ceil(step/2)**2*.38)mask[j*w+i]=1;
  }
  const art=[],queue=new Int32Array(w*h);
  for(let k=0;k<mask.length;k++){
    if(!mask[k])continue;
    let end=1,x0=w,x1=0,y0=h,y1=0;
    function next(i){
      if(mask[i]){mask[i]=0;queue[end++]=i;}
    }
    mask[k]=0;queue[0]=k;
    for(let n=0;n<end;n++){
      const i=queue[n],x=i%w,y=Math.floor(i/w);
      x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
      if(x)next(i-1);if(x<w-1)next(i+1);if(y)next(i-w);if(y<h-1)next(i+w);
    }
    const box={x:x0*step,y:sy+y0*step,w:Math.min(sw,(x1+1)*step)-x0*step,h:Math.min(sh,(y1+1)*step)-y0*step};
    if(box.w<18||box.h<13||box.w*box.h<500||end*step*step<230)continue;
    if(end*step*step<box.w*box.h*.085&&box.h>80)continue;
    art.push(box);
  }
  const objects=art.sort((a,b)=>b.w*b.h-a.w*a.h).filter((b,i,all)=>
    !all.slice(0,i).some(c=>overlap(c,b)>b.w*b.h*.88)).slice(0,36);
  return {bg,art:objects};
}

function prepareRows(data,im){
  const raw=combineOCR(data).filter(r=>r.button||r.w>=r.h*.72&&r.h<im.height*.37&&r.confidence>=(r.text.length<6?74:61));
  const rows=[];
  for(const b of raw){
    const near=rows.find(a=>!a.button&&!b.button&&Math.abs(center(a)[1]-center(b)[1])<Math.max(a.h,b.h)*.28&&
      Math.max(b.x-a.x-a.w,a.x-b.x-b.w)<Math.min(a.h,b.h)*1.6);
    if(!near){rows.push(b);continue;}
    const left=near.x<b.x;
    const text=left?near.text+' '+b.text:b.text+' '+near.text;
    const x=Math.min(b.x,near.x),y=Math.min(b.y,near.y);
    const w=Math.max(b.x+b.w,near.x+near.w)-x,h=Math.max(b.y+b.h,near.y+near.h)-y;
    Object.assign(near,{text,x,y,w,h});
  }
  return rows;
}

function buildLayout(surface,ocr,name){
  const w=surface.width,h=surface.height,ctx=surface.getContext('2d');
  const im=ctx.getImageData(0,0,w,h),rows=prepareRows(ocr,im);
  if(!rows.length)throw Error('Не удалось уверенно прочитать текст. Выберите более чёткий скриншот с крупными надписями или смените язык.');
  const source={uri:surface.toDataURL('image/jpeg',.9),name};
  const bands=findSections(im,rows);
  const items={},original={},resources={},sections=[];
  const measure=drawSurface(8,8);
  const biggest=Math.max(...rows.filter(r=>!r.button).map(r=>r.h));
  let serial=0,photoNumber=0,mainTitle=false;
  function add(id,obj){
    items[id]={x:0,y:0,hidden:false,...obj};
    original[id]={...items[id]};
  }
  for(const b of rows){
    const {ink,fg}=inkInfo(im,b);
    b.type=fitType(b,ink,measure);
    if(!b.button&&b.h>=38&&b.h>=biggest*.70&&b.type.weight>=500)b.type.weight=700;
    b.color=hexRGB(fg);
    eraseInk(im,b,fg);
  }
  ctx.putImageData(im,0,0);
  for(const band of bands){
    const {bg,art}=detectArt(im,band);
    const id='section'+(sections.length+1),children=[];
    const lines=rows.filter(b=>within({...band,h:band.h-.01},center(b)));
    add(id,{role:'section',fill:hexRGB(bg),height:band.h});
    for(const box of art){
      const overlapText=lines.some(t=>overlap(box,t)>t.w*t.h*.33);
      const key='image'+(++photoNumber);
      const part=drawSurface(box.w,box.h);
      part.drawImage(surface,box.x,box.y,box.w,box.h,0,0,box.w,box.h);
      resources[key]=part.canvas.toDataURL('image/jpeg',.91);
      add(key,{role:'img',asset:null,alt:'Изображение '+photoNumber,position:50,radius:0,
        left:box.x,top:box.y-band.y,width:box.w,height:box.h,under:!!(box.under||overlapText)});
      children.push(key);
    }
    for(const b of lines){
      const key=(b.button?'button':'text')+(++serial);
      const primary=!mainTitle&&b.h>=biggest*.91&&!b.button;
      if(primary)mainTitle=true;
      const role=b.button?'button':primary?'h1':b.h>=Math.max(24,biggest*.54)?'h2':'p';
      const text=textLayer(b.text,b.type.size,b.type.weight,b.color,115,0);
      text.font=b.type.font;
      const middle=Math.abs(b.x+b.w*.5-w*.5)<Math.max(6,w*.012);
      if(middle||b.button)text.align='center';
      const width=b.button?b.w:Math.min(Math.max(b.w+8,b.w*1.065),w-b.x);
      const left=middle?Math.max(0,(w-width)/2):b.x;
      add(key,{role,...text,confidence:Math.round(b.confidence),
        left:Math.round(left),top:Math.round(b.y-band.y+b.h*.5+b.type.offset),
        width:Math.round(width),height:b.h,
        ...(b.button?{fill:hexRGB(b.fill),radius:b.radius,mobileWidth:0,link:''}:{})});
      children.push(key);
    }
    sections.push({id,children:readingOrder(children,items,w)});
  }
  return {kind:'scan',name:name.replace(/\.[^.]+$/,'').slice(0,64)||'Макет',source,sections,items,original,resources,
    width:w,height:h,stats:{texts:rows.filter(r=>!r.button).length,buttons:rows.filter(r=>r.button).length,photos:photoNumber}};
}

// Если несколько строк имеют одни и те же колонки, читаем их по колонкам.
// Так заголовок, изображение и подпись карточки остаются рядом на телефоне.
function readingOrder(keys,items,width){
  const under=keys.filter(k=>items[k].under);
  const y=k=>items[k].top-(items[k].role==='img'?0:items[k].height/2);
  const lines=[];
  for(const key of keys.filter(k=>!items[k].under).sort((a,b)=>y(a)-y(b))){
    const last=lines.at(-1);
    if(last&&Math.abs(y(last[0])-y(key))<=Math.min(18,Math.max(8,items[key].height*.48)))last.push(key);
    else lines.push([key]);
  }
  for(const row of lines)row.sort((a,b)=>items[a].left-items[b].left);
  const result=[...under];
  for(let i=0;i<lines.length;i++){
    const row=lines[i],next=lines[i+1];
    if(row.length===1){result.push(row[0]);continue;}
    const sameColumns=other=>other?.length===row.length&&other.every((k,j)=>{
      const a=items[row[j]],b=items[k];
      return Math.abs(a.left-b.left)<width*.046||
        Math.abs(a.left+a.width/2-b.left-b.width/2)<width*.048;
    });
    if(!sameColumns(next)){
      result.push(...row);
      if(row.length>=3&&row.every(k=>items[k].role!=='img'))row.forEach(k=>items[k].inline=true);
      continue;
    }
    let end=i+1;
    while(sameColumns(lines[end+1]))end++;
    for(let j=0;j<row.length;j++){
      for(let n=i;n<=end;n++){
        const key=lines[n][j];
        items[key].column=true;
        if(n===i&&j>0)items[key].breakBefore=true;
        result.push(key);
      }
    }
    i=end;
  }
  return result;
}

const roleNames={h1:'Заголовок',h2:'Подзаголовок',p:'Текст',button:'Кнопка',img:'Изображение',section:'Секция'};
function scannedLayers(p){
  const tree={};
  p.sections.forEach(({id,children},i)=>{
    tree[id]=['Секция '+(i+1),'PanelsTopLeft','section',children];
    for(const k of children){
      const f=p.items[k],iconName=f.role==='img'?'Image':f.role==='button'?'RectangleHorizontal':'Type';
      tree[k]=[roleNames[f.role],iconName,f.role];
    }
  });
  return tree;
}
function scanSource(p,external){
  const pct=n=>Number((100*n/p.width).toFixed(4))+'%';
  const unit=n=>`calc(${Number(n.toFixed(3))} * var(--u))`;
  const rules=[],narrow=[];
  const compact=p.width<=620;
  function renderItem(k){
    const f=p.items[k],img=f.role==='img',button=f.role==='button';
    const css=[`left:${pct(f.left)}`,`top:${unit(f.top)}`,`width:${pct(f.width)}`];
    let html;
    if(f.hidden)css.push('display:none !important');
    if(f.x||f.y)css.push(`translate:${f.x}px ${f.y}px`);
    if('radius' in f)css.push('border-radius:'+unit(f.radius));
    if(img){
      const src=external?'assets/'+k+'.jpg':f.asset||p.resources[k];
      html=`<img id="${k}"${f.under?' class="backdrop"':''} src="${src}" alt="${escapeHTML(f.alt)}">`;
      css.push('height:'+unit(f.height),`object-position:${f.position}% center`);
    }else{
      css.push('color:'+f.color,`font:${f.weight} ${unit(f.size)}/${f.line}% ${families[f.font]}`,
        'text-align:'+f.align,'letter-spacing:'+unit(f.tracking));
      const text=escapeHTML(f.text);
      if(button){
        const target=p.sections.find(s=>s.id===f.link);
        html=target?`<a class="cta" id="${k}" href="#${target.id}">${text}</a>`:
          `<button type="button" class="cta" id="${k}">${text}</button>`;
        css.push('background:'+f.fill,'height:'+unit(f.height));
      }else html=`<${f.role} id="${k}">${text}</${f.role}>`;
    }
    rules.push(`#${k} {\n  ${css.join(';\n  ')};\n}`);
    if(!compact){
      const small=[];
      if(img&&f.under){
        small.push('inset:0','width:100%','height:100%');
      }else if(img){
        small.push('width:min(100%, '+f.width+'px)','height:auto');
      }else{
        const heading=f.role==='h1'||f.role==='h2';
        const size=cap(f.size,14,button?19:f.inline?17:heading?36:f.role==='p'?18:23);
        small.push('font-size:'+size+'px','letter-spacing:'+f.tracking+'px');
        if(f.column)small.push('text-align:left');
        if(button){
          small.push('height:auto','min-height:44px','border-radius:'+f.radius+'px',
            'width:'+(f.mobileWidth?f.mobileWidth+'px':'fit-content'));
          if(Math.abs(f.left+f.width/2-p.width/2)<20)small.push('align-self:center');
        }else small.push(f.inline?'width:fit-content':'width:100%');
      }
      if(f.breakBefore)small.push('margin-top:16px');
      if(f.role==='button')small.push('margin-top:8px','padding:.65em 1.15em','max-width:100%');
      if(f.role==='button'&&f.align==='center'&&Math.abs(f.left+f.width/2-p.width/2)<20)small.push('margin-inline:auto');
      narrow.push(`  #${k} { ${small.join('; ')}; }`);
    }
    return '    '+html;
  }
  const body='<main>\n'+p.sections.map(({id,children})=>{
    const f=p.items[id];
    rules.push(`#${id} { min-height:${unit(f.height)}; background:${f.fill}; translate:${f.x}px ${f.y}px;${f.hidden?' display:none !important;':''} }`);
    return `  <section id="${id}">\n${children.map(renderItem).join('\n')}\n  </section>`;
  }).join('\n')+'\n</main>';
  const html=`<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHTML(p.name)}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
${body}
</body>
</html>`;
  const css=`${fontCSS(file=>external?'assets/'+file:localURLs[file])}

* { box-sizing:border-box; margin:0; }
body { overflow-x:hidden; margin:0; background:${p.items.section1.fill}; }
main { width:100%; max-width:${Math.round(p.width*(compact?1:1.55))}px; margin:auto; container-type:inline-size; }
section { --u:${Number((100/p.width).toFixed(7))}cqw; position:relative; isolation:isolate; }
section > * { position:absolute; }
img { object-fit:cover; display:block; }
img.backdrop { z-index:-1; }
section > :not(img) { transform:translateY(-50%); white-space:pre-wrap; overflow-wrap:anywhere; }
section > .cta { padding:.28em .55em; border:none; white-space:nowrap; text-decoration:none; overflow:hidden; text-overflow:ellipsis; align-content:center; }
a.cta:hover { filter:brightness(.91); }

${rules.join('\n')}
${compact?'':`
@media (max-width:620px) {
  main section[id] { display:flex; flex-flow:row wrap; align-items:center; padding:24px 6%; gap:8px 14px; min-height:0; }
  main section[id]:empty { display:none; }
  main section[id]:has(.backdrop) { padding-block:38px; }
  section > :not(.backdrop) { position:static; transform:none; }
  section > img:not(.backdrop) { margin-inline:auto; }
  section > .cta { flex:none; }
  section:has(> img.backdrop:only-child) { aspect-ratio:1.6; }
${narrow.join('\n')}
}`}`;
  return {html,body,css};
}
