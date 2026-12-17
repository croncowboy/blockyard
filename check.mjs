import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('./public/',import.meta.url));
const html=await readFile(resolve(root,'index.html'),'utf8');
const app=await readFile(resolve(root,'app.js'),'utf8');
execFileSync(process.execPath,['--check',resolve(root,'app.js')]);
const checked=new Set();
async function checkModule(file){
  if(checked.has(file))return;
  checked.add(file);
  const source=await readFile(file,'utf8');
  execFileSync(process.execPath,['--check',file]);
  for(const match of source.matchAll(/(?:from|import)\s*['"](\.\.?\/[^'"]+)['"]/g))await checkModule(resolve(dirname(file),match[1]));
}
await checkModule(resolve(root,'app.js'));
for(const match of html.matchAll(/(?:src|href)="(?!#|data:|https?:|\.\/)([^"?]+\.(?:js|css))"/g))assert.ok((await stat(resolve(root,match[1]))).isFile(),`Missing asset ${match[1]}`);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.ok(!/demo|prototype|simulat|fictional/i.test(html+'\n'+app),'Retired product copy remains');
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const match of app.matchAll(/\$\('#([\w-]+)'\)/g)){
  assert.ok(ids.includes(match[1])||app.includes(`id="${match[1]}"`),`Missing interactive target ${match[1]}`);
}
console.log(`Passed: JavaScript syntax, ${checked.size} local modules, assets, unique IDs, and interaction targets.`);
