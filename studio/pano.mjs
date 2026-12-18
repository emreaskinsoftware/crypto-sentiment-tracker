const $ = id => document.getElementById(id)
const text = (id, value) => { if ($(id)) $(id).textContent = value }
const labels = {'Extreme Fear':'Aşırı korku', Fear:'Korku', Neutral:'Nötr', Greed:'Açgözlülük', 'Extreme Greed':'Aşırı açgözlülük'}
const date = d => new Date(d * 86400000).toLocaleDateString('tr-TR',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
const fmt = (n,k=2) => n.toLocaleString('tr-TR',{maximumFractionDigits:k})
const pct = (a,b) => (a > b ? '+' : a < b ? '−' : '') + '%' + fmt(Math.abs(a / b - 1) * 100)
const day = t => Math.floor(Number(t) / 86400)
const sources = {BTC:'XBT',ETH:'ETH',SOL:'SOL'}
const data = {}
let pair='BTC', days=30, series=[], scope=0
async function load(key,force){
  if(!force && data[key] && !data[key].offline && Date.now()-data[key].time < 60000) return
  const cache='duygu.v1.'+key
  try {
    const url = key==='index' ? 'https://api.alternative.me/fng/?limit=95' :
      'https://api.kraken.com/0/public/OHLC?pair='+sources[key]+'USD&interval=1440'
    const r=await fetch(url,{signal:AbortSignal.timeout(9500),credentials:'omit'})
    if(!r.ok) throw Error()
    const j=await r.json()
    const rows=key==='index' ? j.data.filter(v=>v.value!==null && Number(v.value)>=0 && Number(v.value)<=100 && Object.hasOwn(labels,v.value_classification))
      .map(v=>[day(v.timestamp),Number(v.value),labels[v.value_classification]]) :
      Object.values(j.result).find(Array.isArray).slice(-95).map(v=>[day(v[0]),Number(v[4])]).filter(v=>v[1]>0)
    if(rows.length<2 || !rows.every(([d,n])=>Number.isFinite(d)&&Number.isFinite(n))) throw Error()
    rows.sort((a,b)=>a[0]-b[0])
    data[key]={rows,time:Date.now()}
    try{localStorage.setItem(cache,JSON.stringify(data[key]))}catch{}
  } catch {
    try { data[key] ||= JSON.parse(localStorage.getItem(cache)) }catch{}
    if(!Array.isArray(data[key]?.rows)) {delete data[key];return}
    data[key].offline=true
  }
}
function summary(){
  const rows=data.index?.rows
  if(!rows){text('mood','Endekse ulaşılamadı');return}
  const [d,n,m]=rows.at(-1)
  const map=new Map(rows)
  text('mood',m)
  text('score',n)
  text('asof',' · '+date(d))
  if($('needle')){
    $('needle').setAttribute('visibility','visible')
    $('needle').setAttribute('transform','rotate('+((n-50)*1.8)+' 200 200)')
  }
  const sentence=m.toLowerCase().includes('korku')?'Piyasada temkinli bir hava var.':m.toLowerCase().includes('açgöz')?'Risk alma isteği yüksek.':'Endeks orta bölgede.'
  const prev=map.get(d-1)
  text('meaning',sentence+' '+(prev===undefined?'':prev===n?'Puan düne göre sabit. ':'Endeks düne göre '+Math.abs(n-prev)+' puan '+(n>prev?'arttı. ':'düştü. '))+'0 aşırı korkuyu, 100 aşırı açgözlülüğü gösterir.')
  for(const [key,count] of [['day',1],['week',7],['month',30]]) text(key,map.get(d-count)??'—')
}
function focus(i){
  const point=series[i]
  if(!point)return
  text('when',date(point.day))
  text('price','$'+fmt(point.p))
  text('value',point.n+'/100')
  $('slider').value=i
  $('slider').setAttribute('aria-valuetext',date(point.day)+' fiyat '+fmt(point.p)+' dolar, endeks '+point.n)
  $('rule').setAttribute('d','M'+(920*i/Math.max(1,series.length-1))+' 0V220')
}
function render(){
  summary()
  const table=$('rows')
  const quotes=new Map(data[pair]?.rows??[])
  const idx=data.index?.rows??[]
  series=idx.filter(([d])=>quotes.has(d)&&d>idx.at(-1)[0]-days).map(([day,n,m])=>({day,n,m,p:quotes.get(day),prev:quotes.get(day-1)}))
  text('which',pair+(table?' · USD':''))
  if(table){table.replaceChildren();$('csv').disabled=!series.length}
  else {
    for(const id of ['area','pricePath','moodPath','rule']) $(id).removeAttribute('d')
    for(const id of ['price','value','when','high','mid','low','first','last']) text(id,'')
    $('slider').max=Math.max(0,series.length-1)
    $('slider').disabled=series.length<2
  }
  if(series.length<2) {text('story','Karşılaştırma için iki ortak gün gerekiyor. Kaynaklar yanıt vermezse Yenile ile tekrar dene.');return}
  const start=series[0], end=series.at(-1), diff=end.n-start.n
  const priceChange=end.p===start.p?'değişmedi':'%'+fmt(Math.abs(end.p/start.p-1)*100)+' '+(end.p>start.p?'yükseldi':'geriledi')
  text('story',date(start.day)+' – '+date(end.day)+' · '+pair+' fiyatı '+priceChange+'. Bitcoin endeksi '+(diff===0?'dönem başındaki değerde.':Math.abs(diff)+' puan '+(diff>0?'yükseldi.':'geriledi.'))+' '+series.length+' ortak gün.'+(end.day===day(Date.now()/1000)?' Bugünkü fiyat henüz kapanmadı.':''))
  if(table){
    for(const v of series.slice().reverse()){
      const tr=table.insertRow()
      for(const value of [date(v.day),'$'+fmt(v.p),v.prev?pct(v.p,v.prev):'—',v.n,v.m]) tr.insertCell().textContent=value
    }
    return
  }
  const values=series.map(v=>v.p), hi=Math.max(...values), lo=Math.min(...values)
  const curve=f=>series.map((v,i)=>(i?'L':'M')+(i*920/(series.length-1)).toFixed(2)+' '+(217-214*f(v)).toFixed(2)).join('')
  const price=curve(v=>hi===lo ? 0.5 : (v.p-lo)/(hi-lo))
  $('pricePath').setAttribute('d',price)
  $('area').setAttribute('d',price+' V220H0Z')
  $('moodPath').setAttribute('d',curve(v=>v.n/100))
  for(const [key,v] of [['high',hi],['mid',(hi+lo)/2],['low',lo]])text(key,'$'+fmt(v,v>500?0:2))
  text('first',date(start.day)); text('last',date(end.day))
  focus(series.length-1)
}
async function refresh(force=false){
  const ticket=++scope
  text('state','Kaynaklar okunuyor…')
  $('refresh').disabled=true
  await Promise.all([load('index',force),load(pair,force)])
  if(ticket!==scope)return
  $('refresh').disabled=false
  const missing=['index',pair].filter(k=>!data[k])
  const cached=['index',pair].filter(k=>data[k]?.offline || (data[k] && data[k].rows.at(-1)[0]<day(Date.now()/1000)))
  const t=Math.min(...['index',pair].map(k=>data[k]?.time??Infinity))
  const stamp=Number.isFinite(t)?new Date(t).toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'}):''
  text('state',missing.length?'Eksik kaynak':(cached.length?'Son kayıt':'Son kontrol')+' · '+stamp)
  text('error',missing.length?(missing.includes('index')?'Alternative.me ':'')+(missing.includes(pair)?'Kraken ':'')+'yanıt vermedi. Bağlantıyı kontrol edip yenile.':cached.length?'Kaynaklardan biri eski. Son kullanılabilir verilerin tarihini kontrol et.':'')
  render()
}
document.querySelectorAll('.group button').forEach(b=>b.onclick=()=>{
  for(const el of b.parentNode.children)el.setAttribute('aria-pressed',String(b===el))
  if(b.dataset.days){days=Number(b.dataset.days);render()}
  else{pair=b.dataset.pair;render();refresh()}
})
$('refresh').onclick=()=>refresh(true)
if($('plot')){
  $('slider').oninput=e=>focus(Number(e.target.value))
  $('plot').onpointermove=e=>{
    const r=$('plot').getBoundingClientRect()
    focus(Math.round((e.clientX-r.left)/r.width*(series.length-1)))
  }
}else{
  $('csv').onclick=()=>{
    const rows=series.map(v=>[new Date(v.day*86400000).toISOString().slice(0,10),v.p,v.n])
    const url=URL.createObjectURL(new Blob([['UTC,'+pair+'_USD_Kraken,BTC_FnG_Alternative.me',...rows.map(r=>r.join(','))].join('\r\n')],{type:'text/csv'}))
    const a=document.createElement('a'); a.download=pair+'-'+days+'-gun.csv'; a.href=url; a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
}
refresh()
