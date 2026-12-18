import coins from '../coins.json' with {type:'json'};

const aliases = new Map();
const extra = {ETH:['ether'],XRP:['ripple'],BNB:['binance coin'],MATIC:['POL'],EGLD:['elrond'],FET:['artificial superintelligence alliance']};
for (const [symbol,name] of Object.entries(coins)){
  for(const term of [symbol,name,...(extra[symbol]??[])]) aliases.set(term.toLowerCase(),symbol);
}
const quoted=Array.from(aliases.keys()).sort((a,b)=>b.length-a.length).map(s=>s.replaceAll('.','\\.'));
const entity=new RegExp('(?<![\\p{L}\\p{N}_])\\$?('+quoted.join('|')+')(?![\\p{L}\\p{N}_])','giu');
const wordSymbols=new Set('TRUMP HOT ONE NEAR LINK OP AR TON ETC DOT PI COMP APT PUMP ROSE SAND FIL BAT DASH HYPE WAVES VET UNI ATOM CAKE STX CHZ CRV RUNE OMG INJ'.split(' '));
const ambiguousNames=new Set(['compound','waves','stacks','maker','curve','avalanche','optimism','cosmos','stellar','harmony','jupiter','the graph','dash','neo','plasma','theta','injective','holo','cronos','bonk','sui','sei','pepe']);
const context=/^\s*(?:coin|tokens?|holders?|whales?|price|blockchain|network|ETFs?|protocol|crypto|memecoin|traders?|wallet|slips?|tumbles?|climbs?|falls?|gains?|jumps?|rises?|drops?|rall(?:y|ies)|crash(?:es)?|surges?|[+-]?\d+%)\b/i;
export function mentions(text){
  const found=[];
  for(const match of text.matchAll(entity)){
    const raw=match[1], key=raw.toLowerCase(),symbol=aliases.get(key);
    const prefix=text.slice(0,match.index), suffix=text.slice(match.index+match[0].length);
    const explicit=match[0].startsWith('$') || /\($/.test(prefix) && /^\)/.test(suffix);
    const ticker=raw===symbol || raw==='POL';
    if(!explicit){
      if((key===symbol.toLowerCase() || key==='pol') && !ticker && key!==coins[symbol].toLowerCase()) continue;
      if(wordSymbols.has(symbol) && ticker && !context.test(suffix) && !/^(?:,\s+|\s+(?:and|or)\s+)[A-Z]{2,6}\b/.test(suffix) && !/[A-Z]{2,6},\s+$/.test(prefix) && !/\/(?:USD|BTC|USDT)\b/i.test(suffix)) continue;
      if(ambiguousNames.has(key) && !ticker && !context.test(suffix) && !suffix.toUpperCase().includes('('+symbol+')')) continue;
      if(symbol==='BTC' && /^[- ](?:sv|cash|gold)\b/i.test(suffix)) continue;
      if(symbol==='ETH' && /^[- ]classic\b/i.test(suffix)) continue;
    }
    found.push({symbol,start:match.index,end:match.index+match[0].length});
  }
  return found;
}

const rising='surges?|rises?|jumps?|gains?|rallies|rally|soars?|climbs?|rebounds?|advances?|rose|gained|surged|jumped|rallied|climbed|up';
const falling='falls?|drops?|sinks?|loses?|slides?|plunges?|declines?|tumbles?|dips?|crashes?|slips?|fell|lost|dropped|declined|plunged|slid|down';
const move=new RegExp('^(?:price\\s+)?('+rising+'|'+falling+')(?:\\s+(?:by\\s+)?(\\d+(?:[.,]\\d+)?%))?(?:\\s+(?:to|below|above|past|under|over|after|as|on|amid|following|despite|from|in)\\b.*)?[.!]?$','i');
const up=new RegExp('^(?:'+rising+')$','i');
const split=/(?:\s+(?:while|whereas|but|whilst|as|yet|and|even as|despite|versus|vs\.?)\s+|[;:|]|,\s+|\s+[—–-]\s+|[.!?]\s+)/gi;
const predicate=/\b(?:is|are|was|were|has|have|will|may|could|with|to|over|for|under|above|outpaces?|lags?|beats?|sees?|\w+(?:s|ed|ing))\b|\d+%/i;
const joinOnly=/^(?:\s|[(),&+/]|and|or|both|plus|also|alongside)*$/i;

// Keep a shared predicate for lists, but separate complete clauses with different subjects.
function clauses(text){
  const all=mentions(text);
  if(!all.length) return [];
  let start=0;
  const out=[];
  for(const cut of text.matchAll(split)){
    const left=all.filter(t=>t.start>=start && t.end<=cut.index);
    const after=cut.index+cut[0].length;
    const right=all.find(t=>t.start>=after);
    if(!left.length || !right) continue;
    const tail=text.slice(left.at(-1).end,cut.index);
    const leader=text.slice(after,right.start);
    if(/(?:\bNo|\bMr|\bDr|\bU\.S|\bvs)$/i.test(text.slice(0,cut.index)) && cut[0].startsWith('.')) continue;
    if(/^(as|while|but|whereas|whilst|even as|yet)$/i.test(cut[0].trim()) && predicate.test(text.slice(left[0].end,cut.index))){
      out.push(text.slice(start,cut.index).replace(/[, ]+$/,'').trim());
      start=after;
      continue;
    }
    if(joinOnly.test(tail) && joinOnly.test(leader)) continue;
    if(!predicate.test(tail) && tail.trim().length<3 && !predicate.test(leader)) continue;
    out.push(text.slice(start,cut.index).replace(/[, ]+$/,'').trim());
    start=after;
  }
  out.push(text.slice(start).trim());
  return out;
}

// Expand terse financial headlines into sentences. Never change negations or forecasts.
function focus(clause, symbol){
  const refs=mentions(clause);
  const first=refs[0], last=refs.at(-1);
  const list=refs.every((r,i)=>!i || joinOnly.test(clause.slice(refs[i-1].end,r.start)));
  const lead=clause.slice(0,first.start).trim();
  const action=clause.slice(last.end).trim();
  // State the same explicit comparison from each side. Never infer a price
  // move from a ranking or replace a conditional prediction with an assertion.
  if(refs.length>=2 && !/\b(?:not|never|if|could|might|may|would|can|will|unlikely|expected|won't)\b|\?/i.test(clause)){
    const relation=clause.slice(first.end,refs[1].start).trim();
    if(/^(?:takes?|retakes?|reclaims?|regains?) (?:the )?(?:no\. [\d]+|top|first|second|third) (?:spot|place|position) from$/i.test(relation) &&
      first.symbol!==refs[1].symbol && (symbol===first.symbol || symbol===refs[1].symbol)){
      const subject=symbol===first.symbol;
      return coins[symbol]+(subject?' ranked higher than ':' ranked lower than ')+coins[subject?refs[1].symbol:first.symbol]+'.';
    }
    if(/^(?:(?:has|have)\s+)?(?:outperform(?:s|ed)?|underperform(?:s|ed)?|beat(?:s)?|lags?(?: behind)?|trail(?:s|ed)?|outpace(?:s|d)?|surpass(?:es|ed)?)$/i.test(relation) &&
      (symbol===first.symbol || symbol===refs[1].symbol)){
      const wins=!/\b(?:underperform|lag|trail)/i.test(relation);
      const subject=symbol===first.symbol;
      const other=subject?refs[1].symbol:first.symbol;
      return coins[symbol]+(wins===subject?' performed better than ':' performed worse than ')+coins[other]+'.';
    }
  }
  const movement=move.exec(action);
  if(list && !lead && movement && !/\b(?:not|never|if|could|might|may|would|won't)\b|\?/i.test(clause)){
    const verb=up.test(movement[1])?'increased':'fell';
    const by=movement[2]?' by '+movement[2]:'';
    // Keep any financial context after the price movement.
    const tail=action.replace(/^(?:price\s+)?\S+?(?=\s|$)(?:\s+(?:by\s+)?\d+(?:[.,]\d+)?%)?/i,'').trim().replace(/[.!]$/,'');
    return 'The price of '+coins[symbol]+' '+verb+by+(tail?' '+tail:'')+'.';
  }
  if(list && !lead && refs.length>1 && action) return coins[symbol]+' '+action;
  return clause;
}

export function targets(headline,summary=''){
  const result=new Map();
  for(const clause of clauses(headline)){
    for(const {symbol} of mentions(clause)){
      if(result.has(symbol)) continue;
      const text=focus(clause,symbol);
      // Context is used only if one asset is mentioned unambiguously.
      const lead=summary.split(/(?<=[.!?])\s+/)[0]?.slice(0,270) || '';
      const described=new Set(mentions(lead).map(r=>r.symbol));
      const same=described.size===1 && described.has(symbol);
      const canAdd=clause===headline && text===clause && same && !lead.toLowerCase().startsWith(clause.toLowerCase());
      const phrase=canAdd ? text.replace(/[.!]+$/,'')+'. '+lead : text;
      result.set(symbol,{phrase,context:canAdd});
    }
  }
  return result;
}
