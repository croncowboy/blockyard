import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,randomBytes} from 'node:crypto';
import bs58 from 'bs58';
import {auth,walletSession} from '../lib/auth.mjs';
import {handle} from '../api/index.js';

function fixture(){
  const keys=generateKeyPairSync('ed25519'),address=bs58.encode(keys.publicKey.export({format:'der',type:'spki'}).subarray(-32));
  const used=new Set();
  const env={SESSION_SECRET:randomBytes(48).toString('hex'),DB:{prepare:()=>({bind:nonce=>({first:async()=>{if(used.has(nonce))return null;used.add(nonce);return {nonce};},run:async()=>{}})})}};
  const request=(path,body,cookie='',origin='https://tryblockyard.fun')=>new Request('https://tryblockyard.fun/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const cookies=response=>response.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
  return {keys,address,env,request,cookies};
}
test('wallet login verifies ownership, origin, browser challenge and one-time nonce',async()=>{
  const {keys,address,env,request,cookies}=fixture();
  assert.equal((await auth(request('auth/challenge',{address},'','https://evil.test'),env)).status,403);
  assert.equal((await auth(request('auth/challenge',{address:'invalid'}),env)).status,400);
  assert.equal((await auth(request('auth/challenge'),env)).status,405);
  const challenge=await auth(request('auth/challenge',{address}),env);assert.equal(challenge.status,200);
  const {message}=await challenge.json(),cookie=cookies(challenge);
  assert.ok(message.startsWith('tryblockyard.fun wants you to sign in'));
  assert.ok(message.includes(address));assert.ok(message.includes('does not authorize a payment'));
  assert.match(challenge.headers.get('set-cookie'),/HttpOnly; Path=\/; SameSite=Strict; Max-Age=300; Secure/);
  const signature=sign(null,Buffer.from(message),keys.privateKey).toString('base64');
  assert.equal((await auth(request('auth/verify',{signature}),env)).status,401,'A signature alone cannot log another browser in');
  const wrongKeys=generateKeyPairSync('ed25519');
  assert.equal((await auth(request('auth/verify',{signature:sign(null,Buffer.from(message),wrongKeys.privateKey).toString('base64')},cookie),env)).status,401);
  const crossDomain=new Request('https://other.test/api/auth/verify',{method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({signature})});
  assert.equal((await auth(crossDomain,env)).status,401);
  const replies=await Promise.all([auth(request('auth/verify',{signature},cookie),env),auth(request('auth/verify',{signature},cookie),env)]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,401]);
  const success=replies.find(r=>r.status===200),session=cookies(success);
  assert.equal(walletSession(request('town',undefined,session),env.SESSION_SECRET),address);
  const response=await handle(request('town',undefined,session),env),town=await response.json();
  assert.equal(town.signedIn,true);assert.equal(town.walletAddress,address);assert.match(town.builder,/Builder /);
  assert.equal(walletSession(new Request('https://other.test/api/town',{headers:{Cookie:session}}),env.SESSION_SECRET),null);
  assert.equal(walletSession(request('town',undefined,session.replace('=','=tampered')),env.SESSION_SECRET),null);
  const logout=await auth(request('auth/logout',{},session),env);assert.equal(logout.status,200);
  assert.ok(logout.headers.getSetCookie().every(c=>c.includes('Max-Age=0')));
});
test('expired challenges fail and client identity headers never authenticate',async t=>{
  const {keys,address,env,request,cookies}=fixture();
  const challenge=await auth(request('auth/challenge',{address}),env),{message}=await challenge.json();
  const signature=sign(null,Buffer.from(message),keys.privateKey).toString('base64');
  const now=Date.now();t.mock.method(Date,'now',()=>now+301000);
  assert.equal((await auth(request('auth/verify',{signature},cookies(challenge)),env)).status,401);t.mock.restoreAll();
  const forged=new Request('https://tryblockyard.fun/api/town',{headers:{'oai-authenticated-user-id':'wallet:'+address,'x-user-id':address}});
  const town=await(await handle(forged,env)).json();assert.equal(town.signedIn,false);assert.equal(town.walletAddress,null);
  const mutation=new Request('https://tryblockyard.fun/api/buildings',{method:'POST',headers:{'oai-authenticated-user-id':'wallet:'+address,'Content-Type':'application/json',Origin:'https://tryblockyard.fun'},body:JSON.stringify({mint:'1'.repeat(32),plan:'studio'})});
  assert.equal((await handle(mutation,env)).status,401);
  const rewrite=await handle(new Request('https://tryblockyard.fun/api/index?route=town'),env);
  assert.equal(rewrite.status,200);assert.equal((await rewrite.json()).signedIn,false);
});
