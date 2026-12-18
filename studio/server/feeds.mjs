import { XMLParser } from 'fast-xml-parser';

export const feeds = [
  ['CoinDesk','https://www.coindesk.com/arc/outboundfeeds/rss/'],
  ['Cointelegraph','https://cointelegraph.com/rss'],
  ['CryptoNews','https://cryptonews.com/news/feed/'],
  ['Decrypt','https://decrypt.co/feed'],
  ['The Block','https://www.theblock.co/rss.xml'],
  ['CryptoSlate','https://cryptoslate.com/feed/'],
  ['NewsBTC','https://www.newsbtc.com/feed/'],
  ['Bitcoinist','https://bitcoinist.com/feed/'],
  ...['solana','ethereum','ripple','cardano','defi'].map(tag=>['Cointelegraph','https://cointelegraph.com/rss/tag/'+tag]),
];

const parser=new XMLParser({ignoreAttributes:true,parseTagValue:false,processEntities:false,trimValues:true});
const bytesMax=2400000;
const text=(v,max)=>{
  if(typeof v!=='string')return '';
  return v.slice(0,5000).replace(/&(?:amp|lt|gt|apos|quot|nbsp|rsquo|lsquo|ldquo|rdquo|ndash|mdash|#\d{1,7}|#x[\da-f]{1,6});/gi,key=>{
    const value=key.slice(1,-1).toLowerCase();
    if(value.startsWith('#')){
      const n=value[1]==='x'?parseInt(value.slice(2),16):Number(value.slice(1));
      return n>=32 && n<=0x10ffff?String.fromCodePoint(n):' ';
    }
    return ({amp:'&',lt:'<',gt:'>',apos:"'",quot:'"',nbsp:' ',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',ndash:'–',mdash:'—'})[value];
  }).replace(/<[^>]{1,1800}>/g,' ').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ')
    .replace(/\s+/g,' ').trim().slice(0,max);
};
function articleLink(value,origin){
  try{
    const u=new URL(text(value,1300));
    if(u.protocol!=='https:' || u.port || u.username || u.password ||
      u.hostname.replace(/^www\./,'')!==origin.hostname.replace(/^www\./,'') || u.pathname==='/')return null;
    u.hash='';
    for(const key of [...u.searchParams.keys()]) if(/^(utm_|ref$|source$|outputtype$)/i.test(key))u.searchParams.delete(key);
    return u.href;
  }catch{return null}
}

export function parseFeed(xml,[source,feed],now){
  if(Buffer.byteLength(xml)>bytesMax || /<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Invalid feed');
  const items=parser.parse(xml)?.rss?.channel?.item;
  if(!items)throw Error('No RSS entries');
  const origin=new URL(feed);
  const result=[];
  for(const entry of [items].flat().slice(0,45)){
    const title=text(entry.title,280);
    const url=articleLink(entry.link,origin);
    const time=Date.parse(entry.pubDate);
    if(!url || title.length<10 || !Number.isFinite(time) || time>now || now-time>7*86400000) continue;
    const metadata=[entry.category].flat().filter(x=>typeof x==='string').join(' ');
    if(/\b(sponsored|advertorial|partner content|press release|presales?)\b/i.test(metadata+' '+title))continue;
    result.push({title,url,time,source,summary:text(entry.description,420)});
  }
  return result;
}

async function fetchOne(feed,now){
  const r=await fetch(feed[1],{redirect:'error',signal:AbortSignal.timeout(5500),
    headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'Duygu/1.0 (+https://duygu.emreaskin.com.tr/)'}});
  if(!r.ok || !r.body || Number(r.headers.get('content-length'))>bytesMax)throw Error('Unavailable feed');
  let size=0;
  const chunks=[];
  for await (const chunk of r.body){
    size+=chunk.length;
    if(size>bytesMax)throw Error('Oversize RSS');
    chunks.push(chunk);
  }
  return parseFeed(Buffer.concat(chunks).toString('utf8'),feed,now);
}

export function dedupe(items){
  const links=new Set(), titles=new Set();
  return [...items].sort((a,b)=>b.time-a.time).filter(item=>{
    const key=item.title.normalize('NFKC').toLowerCase().replace(/[^\p{N}\p{L}]/gu,'');
    if(!key || links.has(item.url) || titles.has(key))return false;
    titles.add(key);
    links.add(item.url);
    return true;
  });
}

export async function collect(now){
  const results=await Promise.allSettled(feeds.map(feed=>fetchOne(feed,now)));
  const available=new Set();
  const missing=new Set();
  const items=[];
  results.forEach((r,i)=>{
    if(r.status==='fulfilled'){
      available.add(feeds[i][0]);
      items.push(...r.value);
    } else missing.add(feeds[i][0]);
  });
  if(!available.size)throw Error('No news sources reached');
  return {
    available:[...available],unavailable:[...missing].filter(s=>!available.has(s)),
    failed:results.filter(r=>r.status==='rejected').length,items:dedupe(items),
  };
}
