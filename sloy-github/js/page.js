'use strict';

// Одна модель используется редактором, проверками, предпросмотром и экспортом.
const $ = selector => document.querySelector(selector);
const escapeHTML = value => String(value).replace(/[&<>"']/g, ch =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const icon = (name, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const faces = {Regular: 400, Medium: 500, SemiBold: 600, Bold: 700};
const families = {Onest:'Onest, Arial, sans-serif',Arial:'Arial, sans-serif',Georgia:'Georgia, serif',Verdana:'Verdana, sans-serif'};
function fontCSS(file) {
  return Object.entries(faces).map(([name,weight]) =>
    `@font-face { font-family: Onest; font-weight: ${weight}; src: url("${file('Onest-' + name + '.ttf')}") format("truetype"); font-display: swap; }`).join('\n');
}
function bytes(uri) {
  return Uint8Array.from(atob(uri.split(',')[1]), c => c.charCodeAt(0));
}
const localURLs = Object.fromEntries(Object.entries(mediaFiles).map(([name,uri]) =>
  [name, URL.createObjectURL(new Blob([bytes(uri)], {type:uri.slice(5,uri.indexOf(';'))}))]));
const localFont = document.createElement('style');
localFont.textContent = fontCSS(f=>localURLs[f]);
document.head.append(localFont);

const demoLayers = {
  header: ['Шапка сайта','PanelTop','header',['brand','menu','contact']],
  brand: ['Логотип','Type','a'], menu:['Навигация','Text','nav'], contact:['Связаться','RectangleHorizontal','a'],
  hero: ['Главный экран','SquareDashed','section',['headline','intro','action','background']],
  headline: ['Заголовок','Type','h1'], intro:['Описание','Text','p'],
  action: ['Кнопка','RectangleHorizontal','a'], background:['Фоновое фото','Image','img'],
  tours:['Маршруты','LayoutGrid','section',['subhead','cards']],
  subhead:['Заголовок','Type','h2'], cards:['Карточки','GalleryHorizontalEnd','div',['lake','lakeTitle','peak','peakTitle','valley','valleyTitle']],
  lake:['Озеро','Image','img'], lakeTitle:['Маршрут 1','Type','h3'],
  peak:['Горы','Image','img'], peakTitle:['Маршрут 2','Type','h3'],
  valley:['Долина','Image','img'], valleyTitle:['Маршрут 3','Type','h3'],
  club:['О клубе','PanelsTopLeft','section',['aboutTitle','aboutText']],
  aboutTitle:['Заголовок','Type','h2'], aboutText:['Текст о клубе','Text','p'],
  footer:['Подвал','PanelBottom','footer',['footerTitle','email']],
  footerTitle:['Подпись','Type','p'], email:['Эл. почта','Type','a']
};
let layers,groups,roots,photos;
function useProjectLayers(p){
  layers=p.kind==='scan'?scannedLayers(p):demoLayers;
  groups=Object.keys(layers).filter(k=>layers[k][3]);
  roots=groups.filter(k=>k!=='cards');
  photos=Object.keys(layers).filter(k=>layers[k][2]==='img');
}
const routes = ['lake','peak','valley'];
const mobility = ['action','cards'];
const files = {background:'altai.webp',lake:'lake.webp',peak:'peak.webp',valley:'valley.webp'};
const textLayer = (text,size,weight=400,color='#FFFFFF',line=140,tracking=0) =>
  ({text,size,weight,color,line,tracking,font:'Onest',align:'left'});
const defaults = {
  header:{},brand:textLayer('Вершина',34,700,'#FFFFFF',120,-1),
  menu:textLayer('Маршруты\nО клубе\nКонтакты',20,500),
  contact:{...textLayer('Связаться',20,500),radius:60},
  hero:{}, headline:textLayer('Открой Алтай\nпо-новому',96,700,'#FFFFFF',101,-3),
  intro:textLayer('Авторские путешествия в горы Алтая\nв небольших группах с опытными гидами',26,400,'#FFFFFF',140),
  action:{...textLayer('Выбрать маршрут',22,600),fill:'#FF713B',radius:60,mobileWidth:148},
  background:{asset:null,alt:'Путешественник на фоне Алтайских гор',position:50,dim:12},
  tours:{fill:'#FFFFFF'},subhead:textLayer('Популярные маршруты',50,600,'#171C21',118,-1.5),
  cards:{gap:28,mobileWidth:440},
  lake:{asset:null,alt:'Бирюзовое озеро',position:50,radius:24},
  peak:{asset:null,alt:'Вершины на закате',position:50,radius:24},
  valley:{asset:null,alt:'Дорога среди холмов',position:50,radius:24},
  lakeTitle:textLayer('Мультинские озёра',30,600,'#171C21',120,-.6),
  peakTitle:textLayer('К подножию Белухи',30,600,'#171C21',120,-.6),
  valleyTitle:textLayer('Чуйский тракт',30,600,'#171C21',120,-.6),
  club:{fill:'#F4F5F2'},aboutTitle:textLayer('О клубе',46,600,'#171C21',120,-1),
  aboutText:textLayer('Мы собираем небольшие группы и вместе исследуем Алтай. Выбираем тропы, на которых можно идти в своём темпе, останавливаться у горных озёр и встречать рассвет в тишине.',25,400,'#333C43',150),
  footer:{fill:'#19292B'},footerTitle:textLayer('Клуб путешествий «Вершина»',24,600),
  email:textLayer('hello@vershina.example',22,500)
};
for(const el of Object.values(defaults)) Object.assign(el,{x:0,y:0,hidden:false});
function demoProject(){
  return {name:'Алтай — лендинг',source:null,items:structuredClone(defaults)};
}
function assetFile(p,k){
  return p.items[k].asset ? k+'.jpg' : files[k];
}
function pageSource(p,external=false){
  if(p.kind==='scan')return scanSource(p,external);
  const c=p.items;
  const src=k=> external?'assets/'+assetFile(p,k):c[k].asset||localURLs[files[k]];
  const txt=k=>escapeHTML(c[k].text);
  const links=['tours','club','footer'];
  const nav=c.menu.text.split('\n').slice(0,3).map((text,i)=>`<a href="#${links[i]}">${escapeHTML(text)}</a>`).join('\n      ');
  const cardList=routes.map((id,i)=>`      <article>
        <img id="${id}" src="${src(id)}" alt="${escapeHTML(c[id].alt)}">
        <h3 id="${id}Title">${txt(id+'Title')}</h3>
        <p>${['5 дней · Пеший поход','8 дней · Треккинг','4 дня · Автотур'][i]}</p>
      </article>`).join('\n');
  const body=`<div class="cover">
  <img id="background" src="${src('background')}" alt="${escapeHTML(c.background.alt)}">
  <header id="header">
    <a id="brand" href="#">
      <svg viewBox="0 0 58 38" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 33 21 5l8 13 7-11 19 26H3Zm16 0 10-15 10 15"/>
      </svg>${txt('brand')}
    </a>
    <nav id="menu">
      ${nav}
    </nav>
    <a id="contact" href="#footer">${txt('contact')}</a>
  </header>
  <section id="hero">
    <h1 id="headline">${txt('headline')}</h1>
    <p id="intro">${txt('intro')}</p>
    <a id="action" href="#tours">${txt('action')}</a>
  </section>
</div>
<main>
  <section id="tours">
    <h2 id="subhead">${txt('subhead')}</h2>
    <div id="cards">
${cardList}
    </div>
  </section>
  <section id="club">
    <h2 id="aboutTitle">${txt('aboutTitle')}</h2>
    <p id="aboutText">${txt('aboutText')}</p>
  </section>
</main>
<footer id="footer">
  <p id="footerTitle">${txt('footerTitle')}</p>
  <a id="email" href="mailto:${encodeURIComponent(c.email.text.trim()).replace('%40','@')}">${txt('email')}</a>
</footer>`;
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
  const rules=Object.entries(c).map(([id,f])=>{
    const css=[];
    if(f.hidden) css.push('display:none !important');
    if(f.x||f.y) css.push(`translate:${f.x}px ${f.y}px`);
    if(f.fill) css.push('background-color:'+f.fill);
    if('radius' in f) css.push(`border-radius:${f.radius}px`);
    if('position' in f) css.push(`object-position:${f.position}% center`);
    if('text' in f){
      css.push('font-family:'+families[f.font],`font-size:calc(${f.size} * var(--unit))`,
        'font-weight:'+f.weight,`line-height:${f.line}%`,`letter-spacing:calc(${f.tracking} * var(--unit))`,
        'text-align:'+f.align,'color:'+f.color,'white-space:pre-line');
    }
    return css.length?`#${id} {\n  ${css.join(';\n  ')};\n}`:'';
  }).join('\n');
  const css=`${fontCSS(f=>external?'assets/'+f:localURLs[f])}

* { box-sizing:border-box; margin:0; }
:root { --unit:clamp(.65px, .0694444vw, 1.25px); --gutter:7%; }
body { font:400 18px Onest, Arial, sans-serif; color:#171c21; overflow-x:hidden; }
a { color:inherit; text-decoration:none; }
a:hover { opacity:.83; }
img { display:block; object-fit:cover; }
h1,h2,h3,p { overflow-wrap:anywhere; }
.cover { isolation:isolate; position:relative; background:#18333d; color:white; }
.cover::after,#background { position:absolute; inset:0; width:100%; height:100%; z-index:-1; }
#background { z-index:-2; }
.cover::after {
  content:"";
  background:linear-gradient(180deg,rgba(0,15,27,.32),transparent 30%),
    linear-gradient(90deg,rgba(3,18,24,.35),transparent 80%),rgba(6,15,18,${c.background.dim/100});
}
header,footer,nav,#brand { display:flex; align-items:center; }
#header { padding:calc(38 * var(--unit)) var(--gutter); gap:5%; justify-content:space-between; }
#brand { gap:.38em; }
#brand svg { width:1.55em; }
nav { gap:2.1em; margin-left:auto; }
nav a { white-space:nowrap; }
#contact, #action {
  display:block; width:max-content; max-width:100%;
  white-space:nowrap !important; overflow:hidden; text-overflow:ellipsis;
}
#contact { border:1.5px solid #ffffffbf; padding:.62em 1.42em; }
#hero { padding:calc(121 * var(--unit)) var(--gutter) calc(138 * var(--unit)); }
#headline, #intro { width:fit-content; max-width:100%; }
#intro { margin-top:calc(31 * var(--unit)); }
#action { padding:.95em 1.78em; margin-top:calc(44 * var(--unit)); }
#tours,#club { padding:calc(78 * var(--unit)) var(--gutter); }
#cards {
  margin-top:calc(42 * var(--unit)); display:grid; grid-template-columns:repeat(3,minmax(0,1fr));
  gap:calc(${c.cards.gap} * var(--unit));
}
article img { width:100%; aspect-ratio:1.38; }
article h3 { margin:.74em 0 .32em; }
article p { color:#57636a; font-size:calc(20 * var(--unit)); }
#club { display:grid; grid-template-columns:1fr 2fr; gap:4%; }
footer { justify-content:space-between; padding:calc(48 * var(--unit)) var(--gutter); gap:20px; }

${rules}

@media(max-width:850px) {
  #menu { display:none; }
  #hero { padding-block:90px 108px; }
  #intro { font-size:calc(${c.intro.size} * .73px); }
  #cards { grid-template-columns:repeat(2,minmax(0,1fr)); }
  #club { display:block; }
  #aboutText { margin-top:20px; }
}
@media(max-width:600px) {
  :root { --gutter:6%; }
  #headline { font-size:calc(${c.headline.size} * .48px); }
  #intro { white-space:normal; font-size:calc(${c.intro.size} * .66px); max-width:78%; }
  #action { ${c.action.mobileWidth?`width:${c.action.mobileWidth}px;`:''} padding-inline:1.5em; }
  #cards { grid-template-columns:minmax(0,1fr); ${c.cards.mobileWidth?`width:${c.cards.mobileWidth}px;`:''} gap:${c.cards.gap}px; }
  #header { padding-block:22px; }
  #hero { padding-block:85px 90px; }
  #background { object-position:${Math.min(100,c.background.position+17)}% center; }
  #subhead { font-size:calc(${c.subhead.size} * .56px); }
  footer { flex-direction:column; align-items:flex-start; gap:10px; }
}`;
  return {body,css,html};
}

// Встраиваем ровно тот же HTML и CSS, что получит скачанная страница.
function fillFrame(frame,p,editing=false) {
  const d=frame.contentDocument;
  if(d.compatMode!=='CSS1Compat'){
    d.open();
    d.write('<!doctype html><html lang="ru"><head></head><body></body></html>');
    d.close();
  }
  const {body,css}=pageSource(p);
  d.documentElement.lang='ru';
  d.head.innerHTML=`<meta charset="utf-8"><style>${css}${editing?'html{overflow:hidden} [id]:hover{cursor:default}':''}</style>`;
  d.body.innerHTML=body;
  return d;
}
