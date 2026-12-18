import { collect } from './feeds.mjs';
import { targets } from './targets.mjs';
import { infer } from './finbert.mjs';

import {label} from '../metrics.mjs';
const memo=new Map();

// One record per story, with independent target phrases and scores.
// Descriptions are never served, only the headline and a publisher link.
export async function analyze(items,predict=infer){
  const rows=[],needed=new Set();
  for(const {title,summary,url,time,source} of items){
    const matches=targets(title,summary);
    if(!matches.size || matches.size>12)continue;
    if(needed.size+matches.size>220)continue;
    for(const {phrase} of matches.values())needed.add(phrase);
    rows.push({title,url,time,source,matches});
  }
  const scores=predict===infer ? memo : new Map();
  const todo=[...needed].filter(s=>!scores.has(s));
  if(todo.length){
    const values=await predict(todo);
    if(values.length!==todo.length || values.some(x=>!Number.isFinite(x)||Math.abs(x)>1))throw Error('Invalid score');
    todo.forEach((s,i)=>scores.set(s,values[i]));
  }
  const articles=rows.map(({matches,...story})=>{
    const results={};
    for(const [symbol,{phrase,context}] of matches){
      const score=scores.get(phrase);
      results[symbol]={score,label:label(score),context};
    }
    return {...story,results};
  });
  while(memo.size>700)memo.delete(memo.keys().next().value);
  return articles;
}

export async function snapshot(){
  const checked=Date.now();
  const {items,...sources}=await collect(checked);
  if(!items.length)throw Error('No dated articles');
  const articles=await analyze(items);
  return {checked,model:'ProsusAI/finbert',sources,articles};
}
