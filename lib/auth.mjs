import {createHmac, timingSafeEqual, randomBytes, createPublicKey, verify} from 'node:crypto';
import bs58 from 'bs58';

const sessionAge=7*24*60*60, challengeAge=300;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const mac=(value,secret)=>createHmac('sha256',secret).update(value).digest('base64url');
function seal(payload,secret){const value=Buffer.from(JSON.stringify(payload)).toString('base64url');return value+'.'+mac(value,secret);}
function unseal(token,secret){
  try{
    const [value,signature,...extra]=token.split('.');
    if(extra.length||!signature)return null;
    const supplied=Buffer.from(signature),expected=Buffer.from(mac(value,secret));
    if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return null;
    const payload=JSON.parse(Buffer.from(value,'base64url').toString());
    return Number.isFinite(payload.exp)&&payload.exp>Date.now()?payload:null;
  }catch{return null;}
}
function cookieName(request,kind){return (new URL(request.url).protocol==='https:'?'__Host-':'')+'blockyard_'+kind;}
function cookieValue(request,kind){const name=cookieName(request,kind)+'=';return (request.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name))?.slice(name.length)||'';}
function setCookie(response,request,kind,value,age){response.headers.append('Set-Cookie',`${cookieName(request,kind)}=${value}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${age}${new URL(request.url).protocol==='https:'?'; Secure':''}`);}
function publicKey(address){
  if(typeof address!=='string'||address.length<32||address.length>44)throw new Error('Invalid wallet');
  const bytes=bs58.decode(address);if(bytes.length!==32)throw new Error('Invalid wallet');
  return createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),bytes]),format:'der',type:'spki'});
}
export function loginMessage(challenge){
  return `${new URL(challenge.origin).host} wants you to sign in to BLOCKYARD with your Solana account:\n${challenge.address}\n\nSign in to contribute buildings to the shared town. This does not authorize a payment or blockchain transaction.\n\nURI: ${challenge.origin}\nVersion: 1\nChain ID: solana:mainnet\nNonce: ${challenge.nonce}\nIssued At: ${new Date(challenge.issued).toISOString()}\nExpiration Time: ${new Date(challenge.exp).toISOString()}`;
}
export function walletSession(request,secret){
  if(!secret||secret.length<32)return null;
  const session=unseal(cookieValue(request,'session'),secret);
  if(!session||session.kind!=='session'||session.origin!==new URL(request.url).origin)return null;
  try{publicKey(session.address);return session.address;}catch{return null;}
}
export async function auth(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(request.method!=='POST')return json({error:'Method not allowed.'},405);
  if(request.headers.get('origin')!==url.origin)return json({error:'Invalid request origin.'},403);
  if(!env.SESSION_SECRET||env.SESSION_SECRET.length<32)return json({error:'Wallet sign-in is temporarily unavailable.'},503);
  if(path==='/api/auth/logout'){
    const response=json({signedIn:false});setCookie(response,request,'session','',0);setCookie(response,request,'challenge','',0);return response;
  }
  if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'JSON is required.'},415);
  const raw=await request.text();if(raw.length>2048)return json({error:'Request is too large.'},413);
  let body;try{body=JSON.parse(raw);}catch{return json({error:'Invalid JSON.'},400);}
  if(!body||typeof body!=='object')return json({error:'Invalid request.'},400);
  if(path==='/api/auth/challenge'){
    try{publicKey(body.address);}catch{return json({error:'Enter a valid Solana wallet address.'},400);}
    const challenge={kind:'challenge',address:body.address,origin:url.origin,nonce:randomBytes(24).toString('hex'),issued:Date.now(),exp:Date.now()+challengeAge*1000};
    const response=json({message:loginMessage(challenge)});setCookie(response,request,'challenge',seal(challenge,env.SESSION_SECRET),challengeAge);return response;
  }
  if(path==='/api/auth/verify'){
    if(!env.DB)return json({error:'Wallet sign-in storage is temporarily unavailable.'},503);
    const challenge=unseal(cookieValue(request,'challenge'),env.SESSION_SECRET);
    if(!challenge||challenge.kind!=='challenge'||challenge.origin!==url.origin)return json({error:'Sign-in expired. Request a new wallet message.'},401);
    try{
      if(typeof body.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(body.signature))throw new Error('Invalid signature');
      const signature=Buffer.from(body.signature,'base64');
      if(signature.length!==64||!verify(null,Buffer.from(loginMessage(challenge)),publicKey(challenge.address),signature))throw new Error('Invalid signature');
    }catch{return json({error:'The wallet signature could not be verified.'},401);}
    const used=await env.DB.prepare('INSERT INTO used_nonces (nonce,expires_at) VALUES (?,?) ON CONFLICT(nonce) DO NOTHING RETURNING nonce').bind(challenge.nonce,challenge.exp).first();
    if(!used)return json({error:'This sign-in message has already been used. Request a new one.'},401);
    // Expired challenges cannot be reused; their replay records no longer need to be retained.
    await env.DB.prepare('DELETE FROM used_nonces WHERE expires_at < ?').bind(Date.now()).run();
    const response=json({signedIn:true,address:challenge.address});
    setCookie(response,request,'session',seal({kind:'session',address:challenge.address,origin:url.origin,exp:Date.now()+sessionAge*1000},env.SESSION_SECRET),sessionAge);
    setCookie(response,request,'challenge','',0);return response;
  }
  return json({error:'Not found.'},404);
}
