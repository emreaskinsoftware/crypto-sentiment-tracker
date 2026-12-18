const el=id=>document.getElementById(id)
const fmt=(n,max=3)=>n===null?'—':n.toLocaleString('tr-TR',{maximumFractionDigits:max})
const time=t=>new Date(t).toLocaleString('tr-TR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'})+' UTC'
const cursor=el('cursor')
const chart=el('chart')
let source,points,limit=0
const demo={
  symbol:'TEST',
  data:Array.from({length:120},(_,i)=>({
    timestamp:new Date(Date.UTC(2026,0,1,i)).toISOString(),
    price:100+Math.sin(i*.13)*12+Math.cos(i*.36)*4+Math.sin(i*2.16)*2+i*.16,
    sentiment_score:.39*Math.sin(i*.12+.9)+Math.cos(i*.53)*.18+Math.sin(i*.03)*.21
  }))
}
function select(i) {
  const p=points[i]
  cursor.value=i
  el('stamp').textContent=time(p.timestamp)
  el('price').textContent=fmt(p.price,8)
  el('score').textContent=fmt(p.sentiment_score)
  cursor.setAttribute('aria-valuetext',[time(p.timestamp),fmt(p.price,8),fmt(p.sentiment_score)].join(', '))
  el('marker').setAttribute('d','M'+(1000*i/(points.length-1))+' 0v240')
}
function draw() {
  points=source.data.slice(-limit)
  const values=points.map(p=>p.price)
  const low=Math.min(...values),high=Math.max(...values)
  const scored=points.filter(p=>p.sentiment_score!==null)
  function series(key,y) {
    let start=true
    return points.map((p,i)=>{
      if(p[key]===null){start=true; return ''}
      const cmd=start?'M':'L'
      start=false
      return cmd+(i*1000/(points.length-1)).toFixed(2)+' '+(225-210*y(p[key])).toFixed(2)+'h0'
    }).join(' ')
  }
  el('a').setAttribute('d',series('price',value=>high===low ? .5 : (value-low)/(high-low)))
  el('b').setAttribute('d',series('sentiment_score',value=>(value+1)/2))
  el('from').textContent=time(points[0].timestamp)
  el('to').textContent=time(points.at(-1).timestamp)
  el('mode').textContent=source===demo?'ÖRNEK VERİ  /  SENTETİK SERİ':'YEREL DOSYA  /  KAYIT İNCELEME'
  el('symbol').textContent=source.symbol
  el('count').textContent=fmt(points.length,0)
  el('mean').textContent=fmt(scored.length?scored.reduce((s,p)=>s+p.sentiment_score,0)/scored.length:null)
  cursor.max=points.length-1
  select(points.length-1)
  chart.classList.remove('trace')
  requestAnimationFrame(()=>chart.classList.add('trace'))
}
function setRange(n) {
  limit=n
  for(const button of document.querySelectorAll('[data-points]'))button.setAttribute('aria-pressed',String(+button.dataset.points===n))
  draw()
}
for(const b of document.querySelectorAll('[data-points]'))b.onclick=()=>setRange(+b.dataset.points)
chart.onpointermove=chart.onpointerdown=e=>{
  const rect=chart.getBoundingClientRect()
  select(Math.round(Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))*(points.length-1)))
}
cursor.oninput=()=>select(+cursor.value)
el('file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
    if(file.size>2000000)throw Error()
    const item=JSON.parse(await file.text())
    if(typeof item.symbol!=='string'||!/^[\w.\-]{1,24}$/.test(item.symbol)||!Array.isArray(item.data)||item.data.length<2||item.data.length>10000)throw Error()
    for(const p of item.data){
      const s=p.sentiment_score
      if(typeof p.timestamp!=='string'||!Number.isFinite(Date.parse(p.timestamp))||!Number.isFinite(p.price)||p.price<0||(s!==null&&(!Number.isFinite(s)||Math.abs(s)>1)))throw Error()
    }
    item.data.sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp))
    source=item
    el('alert').textContent=''
    setRange(0)
  }catch{el('alert').textContent='Dosya açılamadı. Aşağıdaki biçimde, 2–10.000 ölçüm içeren en fazla 2 MB boyutunda bir JSON dosyası seç.'}
}
el('reset').onclick=()=>{source=demo;el('alert').textContent='';setRange(0)}
el('reset').click()
