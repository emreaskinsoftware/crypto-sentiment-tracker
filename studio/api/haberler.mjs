import { snapshot } from '../server/analysis.mjs';

let pending,last;
const ttl=15*60*1000;
export default async function handler(req,res){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  // A single public cache key. No arbitrary URLs or inference inputs.
  if(!['GET','HEAD'].includes(req.method)){
    res.setHeader('Allow','GET, HEAD');
    return res.status(405).end();
  }
  if(req.url.includes('?'))return res.status(400).end();
  const fresh=last && Date.now()-last.checked<ttl;
  let stale=false;
  if(!fresh){
    try{
      pending??=snapshot().finally(()=>{pending=undefined});
      last=await pending;
    }catch(err){
      console.error('News refresh failed',err.name,String(err.message).slice(0,160));
      stale=true;
      if(!last || Date.now()-last.checked>6*3600000){
        res.setHeader('Vercel-CDN-Cache-Control','public, max-age=60');
        return res.status(503).json({error:'unavailable'});
      }
    }
  }
  const maxAge=stale?60:Math.max(1,Math.ceil((last.checked+ttl-Date.now())/1000));
  res.setHeader('Cache-Control','public, max-age=30');
  res.setHeader('Vercel-CDN-Cache-Control','public, max-age='+maxAge+', stale-while-revalidate=90');
  return res.status(200).json({...last,stale});
}
