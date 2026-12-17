import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {rpc,WITHDRAW_AUTHORITY,verifiedMigrations} from '../lib/discovery.mjs';
const file=new URL('../.work/finalized.json',import.meta.url);
await mkdir(new URL('.',file),{recursive:true});
const since=Date.now()-48*3600e3, work=[];
let before;
do {
  const rows=await rpc(process.env,'getSignaturesForAddress',[WITHDRAW_AUTHORITY,{limit:1000,before,commitment:'finalized'}]);
  work.push(...rows.filter(t=>!t.err && t.blockTime*1000>=since));
  before=rows.length===1000&&rows.at(-1).blockTime*1000>=since?rows.at(-1).signature:null;
}while(before);
const data=JSON.parse(await readFile(file,'utf8').catch(()=>'{}'));
const queue=work.filter(t=>!(t.signature in data));
console.log('Pending finalized calls',queue.length);
let failures=0;
for(let i=0;i<queue.length;i+=4){
  await Promise.all(queue.slice(i,i+4).map(async({signature})=>{
    try{
      const tx=await rpc(process.env,'getTransaction',[signature,{encoding:'jsonParsed',maxSupportedTransactionVersion:1,commitment:'finalized'}]);
      if(!tx)throw Error('Pending transaction');
      data[signature]=verifiedMigrations(tx,signature);
    }catch{failures++;}
  }));
  if(i%80===0||i+4>=queue.length){
    console.log('Checked',i+4,'Verified',Object.values(data).flat().length,'Pending retries',failures);
    await writeFile(file,JSON.stringify(data));
  }
  await sleep(failures>i*.15+5?1800:355);
}

// Hand off unresolved signatures together with the high-water mark to the worker.
await writeFile(new URL('scan-head.json',file),JSON.stringify({head:work[0]?.signature,
  pending:work.filter(t=>!(t.signature in data)).map(t=>({signature:t.signature,time:t.blockTime*1000}))}));
