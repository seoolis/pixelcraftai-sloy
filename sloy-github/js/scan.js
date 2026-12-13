'use strict';

// Координаты хранятся в пикселях исходного холста до преобразования в проценты.
const cap=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const hexRGB=c=>'#'+c.map(v=>cap(Math.round(v),0,255).toString(16).padStart(2,'0')).join('').toUpperCase();
const distance=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
const center=b=>[b.x+b.w/2,b.y+b.h/2];
const within=(b,[x,y])=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*
  Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
const clipBox=(b,p,w,h)=>{
  const x=cap(Math.floor(b.x-p),0,w-1),y=cap(Math.floor(b.y-p),0,h-1);
  return {x,y,w:cap(Math.ceil(b.x+b.w+p),x+1,w)-x,h:cap(Math.ceil(b.y+b.h+p),y+1,h)-y};
};
function rgbAt(im,x,y){
  const k=4*(cap(Math.floor(y),0,im.height-1)*im.width+cap(Math.floor(x),0,im.width-1));
  return [im.data[k],im.data[k+1],im.data[k+2]];
}
function commonColor(colors){
  const buckets=new Map();
  let best={n:0};
  for(const [r,g,b] of colors){
    const id=(r>>4)*256+(g>>4)*16+(b>>4);
    if(!buckets.has(id))buckets.set(id,{n:0,r:0,g:0,b:0});
    const v=buckets.get(id);
    v.r+=r;v.g+=g;v.b+=b;v.n++;
    if(v.n>best.n)best=v;
  }
  return best.n?[best.r,best.g,best.b].map(x=>Math.round(x/best.n)):[255,255,255];
}
function edges(im,b,p=2){
  const colors=[];
  for(let x=b.x;x<b.x+b.w;x+=2)colors.push(rgbAt(im,x,b.y-p),rgbAt(im,x,b.y+b.h+p));
  for(let y=b.y;y<b.y+b.h;y+=2)colors.push(rgbAt(im,b.x-p,y),rgbAt(im,b.x+b.w+p,y));
  return colors;
}

// Ищем связанные области однородной заливки. Второй проход OCR получает
// подписи без цветной рамки, которую движок иногда считает частью изображения.
function buttonCandidates(im){
  const w=Math.ceil(im.width/2),h=Math.ceil(im.height/2),size=w*h;
  const seen=new Uint8Array(size),q=new Int32Array(size),out=[],d=im.data;
  const at=i=>8*(Math.floor(i/w)*im.width+i%w);
  for(let first=0;first<size;first++){
    if(seen[first])continue;
    const k=at(first),r=d[k],g=d[k+1],b=d[k+2];
    let x0=w,x1=0,y0=h,y1=0,end=1;
    q[0]=first;seen[first]=1;
    function visit(i){
      if(seen[i])return;
      const t=at(i);
      if(Math.abs(d[t]-r)>14||Math.abs(d[t+1]-g)>14||Math.abs(d[t+2]-b)>14)return;
      seen[i]=1;
      q[end++]=i;
    }
    for(let j=0;j<end;j++){
      const i=q[j],x=i%w,y=Math.floor(i/w);
      x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
      if(x)visit(i-1);if(x<w-1)visit(i+1);if(y)visit(i-w);if(y<h-1)visit(i+w);
    }
    const a=2*(x1-x0+1),c=2*(y1-y0+1);
    if(c<19||c>155||a<Math.max(44,c*1.35)||a>im.width*.97||a>c*14||end*4<a*c*.53)continue;
    const rect={x:2*x0,y:2*y0,w:a,h:c};
    const fill=[r,g,b],near=commonColor(edges(im,rect,3));
    if(distance(near,fill)<16)continue;
    let ink=0;
    for(let i=rect.x+c*.18;i<rect.x+a-c*.18;i+=2)
      for(let j=rect.y+c*.17;j<rect.y+c*.83;j+=2)if(distance(rgbAt(im,i,j),fill)>65)ink++;
    if(ink*4<a*c*.009||ink*4>a*c*.31)continue;
    let radius=0;
    while(radius<c/2&&distance(rgbAt(im,rect.x+radius,rect.y+1),fill)>25)radius++;
    out.push({...rect,fill,radius:radius>c*.28?Math.round(c/2):Math.round(radius*1.5)});
    if(out.length>=45)break;
  }
  return out;
}
function buttonSheet(im,boxes){
  if(!boxes.length)return null;
  const ctx=drawSurface(1350,boxes.length*100);
  ctx.fillStyle='white';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
  boxes.forEach((b,index)=>{
    const part=drawSurface(b.w,b.h),mask=part.createImageData(b.w,b.h);
    for(let i=0;i<b.h;i++)for(let j=0;j<b.w;j++){
      const pos=4*(i*b.w+j);
      const padded=i<b.h*.135||i>b.h*.865||j<b.h*.16||j>b.w-b.h*.16;
      const v=padded?255:cap(310-1.95*distance(rgbAt(im,b.x+j,b.y+i),b.fill),0,255);
      mask.data[pos]=mask.data[pos+1]=mask.data[pos+2]=v;mask.data[pos+3]=255;
    }
    part.putImageData(mask,0,0);
    const scale=Math.min(90/b.h,1280/b.w,4);
    ctx.drawImage(part.canvas,25,index*100+5,b.w*scale,b.h*scale);
  });
  return ctx.canvas;
}

function readLines(tsv,factor=1){
  const lines=new Map();
  for(const row of tsv.trim().split('\n')){
    const parts=row.split('\t');
    if(parts[0]!=='5'||!parts[11]?.trim())continue;
    const key=parts.slice(1,5).join('.');
    const [x,y,w,h]=parts.slice(6,10).map(v=>Math.round(Number(v)/factor));
    const confidence=Number(parts[10]),text=parts[11].trim();
    if(confidence<24||w<1||h<1)continue;
    if(confidence<80&&text.length<=2&&/^[A-Z]{2}$/.test(text))continue;
    if(!lines.has(key))lines.set(key,[]);
    const chunks=lines.get(key),last=chunks.at(-1);
    if(!last||x-(last.x+last.w)>Math.max(10,Math.min(h,last.h)*1.32)){
      chunks.push({x,y,w,h,text,confidence,n:1});
    }else{
      last.h=Math.max(y+h,last.y+last.h)-Math.min(y,last.y);
      last.y=Math.min(last.y,y);last.w=Math.max(last.w,x+w-last.x);
      last.text+=' '+text;
      last.confidence=(last.confidence*last.n+confidence)/(last.n+1);last.n++;
    }
  }
  return [...lines.values()].flat().filter(b=>b.h>=5&&/[\p{L}\d]/u.test(b.text)&&b.confidence>=(b.text.length<3?90:59));
}
function combineOCR({results,factor,boxes}){
  let all=results.slice(0,2).flatMap((t,i)=>readLines(t,factor).map(row=>({...row,pass:i})));
  const buttons=[];
  const sheet=results[2]?readLines(results[2]):[];
  boxes.forEach((box,i)=>{
    const cut=sheet.filter(b=>Math.floor(center(b)[1]/100)===i);
    const original=all.filter(b=>within(box,center(b))&&b.w<box.w&&b.h<box.h*.85);
    let preferred=original.sort((a,b)=>b.confidence-a.confidence)[0];
    const label=cut.sort((a,b)=>a.x-b.x).map(b=>b.text).join(' ');
    if(!label&&!preferred)return;
    const better=label&&(!preferred||cut[0].confidence>preferred.confidence-2||label.length>preferred.text.length+3);
    buttons.push({...box,button:true,text:better?label:preferred.text,
      confidence:better?cut[0].confidence:preferred.confidence,
      inkHeight:preferred?.h||Math.round((cut[0]?.h||30)/Math.min(90/box.h,1280/box.w,4))});
    all=all.filter(b=>!within(box,center(b)));
  });
  const result=[];
  // Оставляем лучший вариант одной и той же строки из двух проходов.
  const quality=b=>b.confidence+Math.min(16,b.text.length*.95)-b.pass*1.2;
  for(const row of all.sort((a,b)=>quality(b)-quality(a))){
    if(result.some(b=>overlap(row,b)>.36*Math.min(b.w*b.h,row.w*row.h)))continue;
    result.push(row);
  }
  return [...result,...buttons].sort((a,b)=>a.y-b.y||a.x-b.x).slice(0,250);
}
