import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import bs58 from 'bs58';
import {neon} from '@neondatabase/serverless';
import {featured} from '../lib/featured.mjs';

const origin='http://127.0.0.1:5181',cookies=new Map();
const keys=generateKeyPairSync('ed25519'),address=bs58.encode(keys.publicKey.export({format:'der',type:'spki'}).subarray(-32));
const sql=neon(process.env.DATABASE_URL);
async function call(path,body,useCookies=true){
  const response=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:useCookies?[...cookies].map(([k,v])=>k+'='+v).join('; '):''},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});
  for(const value of response.headers.getSetCookie()){const pair=value.split(';')[0],i=pair.indexOf('=');cookies.set(pair.slice(0,i),pair.slice(i+1));}
  return {status:response.status,body:await response.json()};
}
try{
  const before=await call('buildings');assert.equal(before.status,200);
  assert.equal((await call('town')).body.signedIn,false);
  const challenge=await call('auth/challenge',{address});assert.equal(challenge.status,200);
  const signature=sign(null,Buffer.from(challenge.body.message),keys.privateKey).toString('base64');
  assert.equal((await call('auth/verify',{signature})).status,200);
  const town=await call('town');assert.equal(town.body.signedIn,true);assert.equal(town.body.walletAddress,address);
  const liveMint=before.body.buildings.find(b=>b.source==='migration')?.mint;assert.ok(liveMint);
  const attempts=await Promise.all([call('buildings',{mint:liveMint,plan:'studio'}),call('buildings',{mint:liveMint,plan:'studio'})]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,201]);
  assert.equal(attempts[0].body.building.id,attempts[1].body.building.id);
  const publicRows=(await call('buildings',undefined,false)).body.buildings;
  assert.ok(publicRows.some(r=>r.id===attempts[0].body.building.id));
  assert.deepEqual(publicRows.filter(r=>before.body.buildings.some(b=>b.id===r.id)),before.body.buildings);
  assert.ok(!JSON.stringify(publicRows).includes(address));
  assert.equal((await call('auth/logout',{})).status,200);
  assert.equal((await call('buildings',{mint:featured[1].mint,plan:'tower'})).status,401);
  console.log('Passed: actual Postgres, wallet login, concurrent construction, public shared reads, preserved imported plots, and logout.');
}finally{
  await sql.query('DELETE FROM buildings WHERE owner=$1',['wallet:'+address]);
  console.log('Removed only this check’s temporary wallet contribution.');
}
