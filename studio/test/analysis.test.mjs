import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dedupe,parseFeed} from '../server/feeds.mjs';
import {mentions,targets} from '../server/targets.mjs';
import {analyze} from '../server/analysis.mjs';
import {summarize,label} from '../metrics.mjs';
import coins from '../coins.json' with {type:'json'};
import handler from '../api/haberler.mjs';

const now=Date.UTC(2026,11,18,12);
const item=(title,time=now-5000)=>({title,time,url:'https://coin.example/'+time,source:'Test',summary:''});
const source=['Example','https://coin.example/rss'];
const xml=(link,time=now,title='Bitcoin and Ethereum rise')=>'<rss><channel><item><title><![CDATA['+title+']]></title><description>Text &amp; news</description><link>'+link+'</link><pubDate>'+new Date(time).toUTCString()+'</pubDate></item></channel></rss>';

test('all tracked coin tickers are searchable and unambiguous with a cashtag',()=>{
  assert.equal(Object.keys(coins).length,100);
  for(const s of Object.keys(coins))assert.deepEqual([...targets('$'+s+' makes the news').keys()],[s]);
});
test('no substring matches, incidental words or political name',()=>{
  assert.equal(mentions('Trump said one hot stock rose near the link. People are optimistic about the future.').length,0);
  assert.equal(mentions('bitcoinization ETHOS solvent Solarium').length,0);
  assert.deepEqual(mentions('Bitcoin Cash and Ethereum Classic with Wrapped Bitcoin').map(r=>r.symbol),['BCH','ETC','WBTC']);
  assert.deepEqual(mentions('$NEAR and $LINK rally').map(r=>r.symbol),['NEAR','LINK']);
});
test('separate clauses but preserve a list sharing a predicate',()=>{
  const t=targets('Bitcoin, Ethereum and Solana rise 5% while XRP drops 2%');
  assert.equal(t.size,4);
  for(const s of ['BTC','ETH','SOL'])assert.match(t.get(s).phrase,/increased by 5%/);
  assert.match(t.get('XRP').phrase,/fell by 2%/);
});
test('negation and questions do not become statements of fact',()=>{
  for(const headline of ['Will Bitcoin rise?','Bitcoin may rise','Bitcoin did not rise','Bitcoin jumps if lawmakers agree','Bitcoin drops 5%?']){
    assert.equal(targets(headline).get('BTC').phrase,headline);
  }
});
test('a summary must refer only to the target',()=>{
  const a=targets('Solana weekly recap','Solana usage grew. Bitcoin fell.');
  assert.equal(a.get('SOL').context,true);
  assert.ok(!a.get('SOL').phrase.includes('Bitcoin'));
  assert.equal(targets('Solana weekly recap','Bitcoin and Solana rose.').get('SOL').context,false);
});
test('RSS extraction decodes text, removes tracking, rejects foreign sites and bad dates',()=>{
  const [article]=parseFeed(xml('https://coin.example/abc?utm_source=test'),source,now);
  assert.equal(article.url,'https://coin.example/abc');
  assert.equal(article.summary,'Text & news');
  for(const url of ['javascript:alert(1)','https://coin.example.bad/abc','https://x@coin.example/x','http://coin.example/y']){
    assert.equal(parseFeed(xml(url),source,now).length,0);
  }
  for(const t of [now+5000,now-8*86400000,NaN])assert.equal(parseFeed(xml('https://coin.example/a',t),source,now).length,0);
  assert.equal(parseFeed(xml('https://coin.example/a',now,'Sponsored Bitcoin update'),source,now).length,0);
  assert.throws(()=>parseFeed('<!DOCTYPE rss>'+xml('x'),source,now));
});
test('deduplication by publisher URL or normalized headline',()=>{
  const a=item('Bitcoin rally!');
  const b={...a,title:'Other story'};
  const c={...a,url:'https://coin.example/b',title:'bitcoin RALLY'};
  assert.equal(dedupe([a,b,c]).length,1);
});
test('invalid inference does not masquerade as a neutral reading',async()=>{
  await assert.rejects(analyze([item('Bitcoin surges')],async()=>[NaN]));
  await assert.rejects(analyze([item('Bitcoin surges')],async()=>{throw Error('model unavailable')}));
});
test('scores, window boundaries, no news and distinct assets',async()=>{
  const articles=await analyze([item('Bitcoin rises, Ether falls'),item('BTC drops',now-25*3600000)],async texts=>texts.map(s=>s.includes('increased')?.8:-.6));
  const day=summarize(coins,articles,24,now);
  assert.equal(day.BTC.positive,1);
  assert.equal(day.ETH.negative,1);
  assert.equal(day.SOL.avg,null);
  assert.equal(day.SOL.tone,'empty');
  const week=summarize(coins,articles,168,now);
  assert.ok(Math.abs(week.BTC.avg-.1)<1e-6);
  assert.equal(week.BTC.tone,'neutral');
  assert.equal(label(-.15),'neutral');
  assert.equal(label(.15),'neutral');
});
test('API accepts neither outside URLs nor arbitrary text',async()=>{
  for(const [method,url,expected] of [['POST','/api/haberler',405],['GET','/api/haberler?x=1',400]]){
    const res={setHeader(){},status(x){this.code=x;return this},end(){}};
    await handler({method,url},res);
    assert.equal(res.code,expected);
  }
});
test('real FinBERT separates price directions in one headline',async()=>{
  const [story]=await analyze([item('Bitcoin jumps 10%, Ethereum drops 4%')]);
  assert.ok(story.results.BTC.score>.15);
  assert.ok(story.results.ETH.score<-.15);
  assert.ok(!Object.hasOwn(story,'summary'));
});
test('real FinBERT compares two subjects from both directions',async()=>{
  const [story]=await analyze([item('Ethereum beats Solana in a risk test')]);
  assert.equal(story.results.ETH.label,'positive');
  assert.equal(story.results.SOL.label,'negative');
});
test('adding other inference inputs does not change existing scores',async()=>{
  const h=item('Solana network resumes after an outage');
  const [a]=await analyze([h]);
  const [,b]=await analyze([item('Bitcoin jumps 10%'),h]);
  assert.deepEqual(a.results,b.results);
});
