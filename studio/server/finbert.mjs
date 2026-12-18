import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Tokenizer } from '@huggingface/tokenizers';
import { InferenceSession, Tensor } from 'onnxruntime-node';

const path=name=>resolve(process.cwd(),'.model',name);
const json=async name=>JSON.parse(await readFile(path(name),'utf8'));
let loading;
async function openModel(){
  const [config, rules, settings]=await Promise.all(['config.json','tokenizer.json','tokenizer_config.json'].map(json));
  const tokenizer=new Tokenizer(rules,settings);
  const session=await InferenceSession.create(path('model_quantized.onnx'),{
    executionProviders:['cpu'],intraOpNumThreads:2, interOpNumThreads:1,
    graphOptimizationLevel:'all',logSeverityLevel:3,
  });
  return {session,tokenizer,labels:config.label2id};
}

// Same positive-minus-negative score as backend/app/services/finbert_analyzer.py.
// One title at a time keeps dynamic quantization independent of other headlines.
export async function infer(phrases){
  if(!phrases.length) return [];
  loading??=openModel().catch(e=>{loading=undefined;throw e});
  const {session,tokenizer,labels}=await loading;
  const scores=[];
  for(const phrase of phrases){
    const {ids}=tokenizer.encode(phrase);
    if(!phrase.trim() || ids[0]!==101 || ids.at(-1)!==102) throw Error('Invalid FinBERT input');
    const tokens=ids.length>96?[...ids.slice(0,95),102]:ids;
    const tensor=buf=>new Tensor('int64',buf,[1,tokens.length]);
    const inputs={
      input_ids:tensor(BigInt64Array.from(tokens,BigInt)),
      attention_mask:tensor(new BigInt64Array(tokens.length).fill(1n)),
      token_type_ids:tensor(new BigInt64Array(tokens.length)),
    };
    const outputs=await session.run(Object.fromEntries(session.inputNames.map(k=>[k,inputs[k]])));
    const row=Array.from(outputs[session.outputNames[0]].data);
    const max=Math.max(...row);
    const exp=row.map(x=>Math.exp(x-max));
    const score=(exp[labels.positive]-exp[labels.negative])/exp.reduce((a,b)=>a+b,0);
    if(!Number.isFinite(score)) throw Error('Invalid FinBERT output');
    scores.push(Number(score.toFixed(4)));
  }
  return scores;
}
