import {summarize,tones} from './metrics.mjs';
const $=id=>document.getElementById(id);
const make=(tag,css='',text='')=>{
  const el=document.createElement(tag);
  el.className=css;
  el.textContent=text;
  return el;
};
const stamp=(t)=>new Date(t).toLocaleString('tr-TR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const score=n=>n===null?'—':Math.abs(n)<.0005?'0':(n>0?'+':n<0?'−':'')+Math.abs(n*100).toLocaleString('tr-TR',{maximumFractionDigits:1});
const mainSymbols=['BTC','ETH','SOL'];
const url=new URL(location.href);
const names=await fetch('/coins.json').then(r=>r.json());
let active=url.searchParams.get('coin')?.toUpperCase();
if(!Object.hasOwn(names,active))active='BTC';
let hours=72,limit=8,data,groups,busy=false,offline=false;
const desk=$('desk');
const cache='duygu.finbert.v1';
const ageLimit=6*3600000;
const interval=15*60000;
const dateOfCheck=()=>data?Date.now()-data.checked:Infinity;
const icon=s=>make('span','symbol '+s,({BTC:'₿',ETH:'Ξ',SOL:'≋'})[s]??s.slice(0,1));

function strip(){
  const parent=$('newsCards');
  parent.replaceChildren();
  for(const s of mainSymbols){
    const g=groups[s];
    const link=make('a','stripCoin '+g.tone);
    link.href='/haberler.html?coin='+s;
    link.append(icon(s),make('b','',s),make('strong','',score(g.avg)),
      make('span','hint',!data?(busy?'Bekleniyor':'Erişilemedi'):g.count?tones[g.tone]+' · '+g.count+' haber':'Haber yok'));
    parent.append(link);
  }
}

function select(symbol){
  active=symbol;
  url.searchParams.set('coin',symbol);
  history.replaceState(null,'',url);
  limit=8;
  $('tone').value='';
  $('search').value='';
  paint();
  const chosen=$('coinList').querySelector('[aria-pressed="true"]');
  if(chosen){
    chosen.focus({preventScroll:true});
    const list=$('coinList');
    const box=list.getBoundingClientRect(),target=chosen.getBoundingClientRect();
    if(target.left<box.left || target.right>box.right)list.scrollLeft+=target.left-box.left;
    if(target.top<box.top || target.bottom>box.bottom)list.scrollTop+=target.top-box.top;
  }
}
function coins(){
  const term=$('search').value.trim().replace(/^\$/,'').toLowerCase();
  const all=Object.values(groups);
  $('scope').textContent=!data?'':all.filter(g=>g.count).length+' coin için haber var';
  const list=$('coinList');
  const priority=s=>mainSymbols.includes(s)?mainSymbols.indexOf(s):3;
  const hits=all.filter(({symbol:s})=>(s+' '+names[s]).toLowerCase().includes(term))
    .sort((a,b)=>priority(a.symbol)-priority(b.symbol)||b.count-a.count||a.symbol.localeCompare(b.symbol));
  list.replaceChildren();
  for(const {symbol:s,count,avg,tone} of hits){
    const b=make('button','rowCoin '+tone);
    b.type='button';
    b.setAttribute('aria-pressed',String(active===s));
    b.setAttribute('aria-label',s+' '+names[s]+' · '+count+' haber');
    b.append(icon(s),make('b','',s),make('span','hint',count?count+' haber':'Haber yok'),make('strong','',score(avg)));
    b.onclick=()=>select(s);
    list.append(b);
  }
  if(!hits.length)list.append(make('p','note','Eşleşen coin bulunamadı.'));
}
function meter(g){
  const box=$('analysis');
  box.replaceChildren();
  $('asset').replaceChildren(icon(active),make('b','',active),make('span','hint',names[active]));
  if(!g.count){
    const msg=data?'Son '+hours+' saatte '+active+' için eşleşen haber bulunamadı.':busy?'FinBERT son haberleri tarıyor…':'Şu anda haber akışına ulaşılamıyor.';
    box.append(make('p','emptyState',msg),make('p','hint',data?'Daha uzun bir dönem veya başka bir coin seçebilirsin.':''));
    return;
  }
  const title=make('div','bigScore '+g.tone);
  title.append(make('strong','',score(g.avg)),make('b','',tones[g.tone]));
  const bar=make('div','rangeBar');
  const track=make('progress',g.tone);
  track.max=200;
  track.value=(g.avg+1)*100;
  track.setAttribute('aria-label','Haber tonu');
  track.setAttribute('aria-valuetext',score(g.avg)+' puan');
  const ticks=make('div','line');
  ticks.append(make('span','','−100'),make('span','','0'),make('span','','+100'));
  bar.append(track,ticks);
  const banner=make('div','scoreBlock');
  banner.append(title,bar);
  const outlets=new Set(g.stories.map(t=>t.source));
  const line=g.count+' haber · '+outlets.size+' yayıncı · Son '+hours+' saat'+(g.count<4?' · Az sayıda haber':'');
  const split=make('div','distribution');
  for(const [k,v] of Object.entries(tones)){
    const b=make('button','breakdown '+k);
    const line=make('progress',k);
    line.value=g[k];
    line.max=g.count;
    line.setAttribute('aria-label',v+' haber');
    b.append(make('b','',g[k]+' '+v.toLowerCase()),line);
    b.title=v+' haberleri göster';
    b.onclick=()=>{$('tone').value=$('tone').value===k?'':k;limit=8;stories()};
    split.append(b);
  }
  box.append(banner,make('p','hint',line),split);
}
function stories(){
  const articles=$('articles');
  const tone=$('tone').value;
  const g=groups[active];
  const selected=g.stories.filter(r=>!tone||tone===r.tone);
  articles.replaceChildren();
  for(const story of selected.slice(0,limit)){
    let url;
    try{url=new URL(story.url)}catch{continue}
    if(url.protocol!=='https:')continue;
    const block=make('article','story');
    const top=make('div','line');
    const time=make('time','',stamp(story.time));
    time.dateTime=new Date(story.time).toISOString();
    const left=make('div','source');
    left.append(make('b','',story.source),time);
    top.append(left,make('span','verdict '+story.tone,tones[story.tone]+'  '+score(story.score)));
    const link=make('a','headline',story.title+' ↗');
    link.href=url.href;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.hreflang='en';
    const tail=make('div','related');
    tail.append(make('span','',story.context?'Başlık ve özet':'Başlık'));
    for(const [s,item] of Object.entries(story.results)){
      if(s===active || !Object.hasOwn(names,s))continue;
      const alt=make('a',item.label,s+' '+score(item.score)+' →');
      alt.href='/haberler.html?coin='+s;
      tail.append(alt);
    }
    block.append(top,link,tail);
    articles.append(block);
  }
  if(!selected.length && g.count) articles.append(make('p','note','Bu dönemde seçtiğin tonda haber yok.'));
  $('more').hidden=selected.length<=limit;
  $('tone').disabled=!g.count;
}
function paint(){
  const now=Date.now();
  if(data && dateOfCheck()>ageLimit)data=null;
  groups=summarize(names,data?.articles??[],hours,now);
  const lagging=data && (data.stale || dateOfCheck()>interval*1.5);
  const sources=data?.sources;
  const status=$('newsStatus');
  status.textContent=data?((offline||lagging?'Eski kayıt':'FinBERT')+' · '+stamp(data.checked)+' · '+sources.available.length+' yayıncı'):
    busy?'FinBERT haberleri tarıyor…':'Haberler yüklenemedi. Yeniden dene.';
  status.classList.toggle('lagging',Boolean(offline||lagging||sources?.failed));
  if(!desk){strip();return}
  $('warning').textContent=offline||lagging?'Güncelleme gecikti. Puanların son kontrol saatine dikkat et.':
    sources?.failed?sources.failed+' akışa ulaşılamadı. Puanlar erişilebilen haberleri kapsıyor.':'';
  $('sources').textContent=sources?'Taranan yayınlar · '+sources.available.join(' · '):'';
  coins();
  meter(groups[active]);
  stories();
}
async function refresh(){
  if(busy)return;
  busy=true;
  if($('retry'))$('retry').disabled=true;
  if(!data)paint();
  try{
    const response=await fetch('/api/haberler',{signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error('News unavailable');
    const payload=await response.json();
    if(!Array.isArray(payload.articles) || !Number.isFinite(payload.checked) || !payload.sources?.available?.length) throw Error('Bad data');
    data=payload;
    offline=false;
    try{localStorage.setItem(cache,JSON.stringify(data))}catch{}
  }catch{offline=true}
  finally{
    busy=false;
    if($('retry'))$('retry').disabled=false;
    paint();
  }
}
if(desk){
  $('search').oninput=coins;
  $('search').onkeydown=e=>{if(e.key==='Enter')$('coinList').querySelector('button')?.click()};
  $('tone').onchange=()=>{limit=8;stories()};
  $('more').onclick=()=>{limit+=8;stories()};
  $('retry').onclick=refresh;
  document.querySelectorAll('[data-window]').forEach(b=>b.onclick=()=>{
    hours=Number(b.dataset.window);
    document.querySelectorAll('[data-window]').forEach(item=>item.setAttribute('aria-pressed',String(item===b)));
    limit=8;
    paint();
  });
}else $('refresh')?.addEventListener('click',refresh);
try{
  const old=JSON.parse(localStorage.getItem(cache));
  if(old?.model==='ProsusAI/finbert' && Array.isArray(old.articles) && old.sources?.available?.length && Date.now()-old.checked<ageLimit)data=old;
}catch{}
if(data)paint();
refresh();
setInterval(()=>{if(!document.hidden)refresh()},interval);
document.addEventListener('visibilitychange',()=>{if(!document.hidden && dateOfCheck()>interval)refresh()});
