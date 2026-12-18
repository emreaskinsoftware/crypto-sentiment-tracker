import './model.mjs';
import {mkdir,copyFile,readdir} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
const names=(await readdir('.', {withFileTypes:true})).filter(e=>e.isFile()).map(e=>e.name);
for(const name of names){
  if(!/\.(css|woff2|svg|mjs|html)$/.test(name) && !['coins.json','Archivo.txt'].includes(name))continue;
  await copyFile(name,'dist/'+name);
}
