// sha256 values fixed to a single ProsusAI/finbert ONNX conversion.
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';

const revision='8f269abebfdd9009d7d9b5e96af7e5c6bfe50b20';
const required = {
  'config.json': '3629C9707884176D61AF8452D8779EE167169DB85D81E2183AFE939A88C483B8',
  'tokenizer.json': 'D241A60D5E8F04CC1B2B3E9EF7A4921B27BF526D9F6050AB90F9267A1F9E5C66',
  'tokenizer_config.json': '9261E7D79B44C8195C1CADA2B453E55B00AEB81E907A6664974B4D7776172AB3',
  'model_quantized.onnx': '56CD19C7068CA5670C326816845BB7D7EDDA508B68A228697A1460D0E821CE76',
};
const sha=b=>createHash('sha256').update(b).digest('hex').toUpperCase();
await mkdir('.model',{recursive:true});
await Promise.all(Object.entries(required).map(async ([name,digest])=>{
  const dest='.model/'+name;
  const cached=await readFile(dest).catch(()=>null);
  if(cached && sha(cached)===digest) return;
  const path=name.endsWith('.onnx')?'onnx/'+name:name;
  for(let attempt=1;attempt<=3;attempt++){
    try{
      const response=await fetch('https://huggingface.co/Xenova/finbert/resolve/'+revision+'/'+path,{signal:AbortSignal.timeout(90000)});
      if(!response.ok) throw Error('Model HTTP '+response.status);
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(sha(bytes)!==digest) throw Error('FinBERT hash mismatch: '+name);
      await writeFile(dest,bytes);
      return;
    }catch(e){
      if(attempt===3) throw e;
      await new Promise(ok=>setTimeout(ok,attempt*1500));
    }
  }
}));
console.log('FinBERT verified',revision);
