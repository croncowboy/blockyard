import bs58 from 'bs58';
import {markets, isAddress} from './market.mjs';


export const MIN_CAP = 30000;
export const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
export const WITHDRAW_AUTHORITY = '39azUYFWPz3VHgKCf3VChUwbpURdCHRxjWVowf5jUJjg';
const AUTO_OWNER = 'system:migrations';
const DAY = 86400000;
const migrationDiscriminators = [[155,234,231,146,236,158,162,30],[187,203,18,31,206,237,254,41]];

export async function rpc(env, method, params) {
  const response = await fetch(env.SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com', {
    method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(8000),
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
  });
  if (!response.ok) throw new Error('Solana history is temporarily unavailable ('+response.status+').');
  const data = await response.json();
  if (data.error) throw new Error('Solana history: '+data.error.message);
  return data.result;
}

// Only a nested PumpSwap CreatePool with the same base mint and pool proves migration.
// Successful retries can execute Migrate without creating anything.
export function verifiedMigrations(tx, signature) {
  const candidates=migrationMints(tx,signature);
  if (!candidates.length) return [];
  const inner=tx.meta.innerInstructions||[];
  return candidates.filter(({mint,pool})=>inner.some(group=>{
    const instructions=[tx.transaction.message.instructions[group.index],...group.instructions];
    return instructions.some((ix,i)=>{
      if(ix?.programId!==PUMP_PROGRAM || !migrationMints({blockTime:tx.blockTime,meta:{},transaction:{message:{instructions:[ix]}}},signature).some(r=>r.mint===mint && r.pool===pool))return false;
      const depth=ix.stackHeight??(i===0?1:2);
      for(const child of instructions.slice(i+1)){
        if(child.stackHeight!=null && child.stackHeight<=depth)break;
        if(child.programId!=='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'||child.accounts?.[0]!==pool||child.accounts[3]!==mint)continue;
        try{const data=bs58.decode(child.data);if([233,146,209,142,207,104,64,188].every((b,j)=>data[j]===b))return true;}catch{}
      }
      return false;
    });
  }));
}

export function migrationMints(tx, signature) {
  if (!tx?.meta || tx.meta.err || !tx.transaction?.message || !Number.isFinite(tx.blockTime)) return [];
  const instructions = [...(tx.transaction.message.instructions || []), ...(tx.meta.innerInstructions || []).flatMap(i=>i.instructions)];
  const found = new Map();
  for (const instruction of instructions) {
    if (instruction.programId !== PUMP_PROGRAM || !instruction.data || !Array.isArray(instruction.accounts)) continue;
    let data; try { data = bs58.decode(instruction.data); } catch { continue; }
    const version = migrationDiscriminators.findIndex(d=>d.every((b,i)=>data[i]===b));
    if (version === -1) continue;
    const mint=instruction.accounts[2], pool=instruction.accounts[version===0?9:10];
    if (isAddress(mint) && isAddress(pool)) found.set(mint,{mint,pool,proof:signature,discoveredAt:tx.blockTime*1000});
  }
  return [...found.values()];
}

export function admission(market, info, {now=Date.now(), since=now-2*DAY, pool=null}={}) {
  const migratedAt = Date.parse(info?.migratedAt);
  if (!market?.available || !Number.isFinite(market.cap) || market.cap <= MIN_CAP) return null;
  if (!info?.pump || !Number.isFinite(migratedAt) || migratedAt < since || migratedAt > now+60000 || !isAddress(info.migratedPool)) return null;
  if (pool && pool !== info.migratedPool) return null;
  if (market.mint !== info.mint) return null;
  return {mint:info.mint,name:String(info.name).slice(0,120),symbol:String(info.symbol).slice(0,32),
    migratedAt,pool:info.migratedPool,cap:market.cap,volume:market.volume};
}

export async function addAutomaticBuilding(DB, token, now=Date.now()) {
  if(!Number.isFinite(token.cap)||token.cap<=MIN_CAP)return null;
  const restored=await DB.prepare(`UPDATE buildings SET demolished_at=NULL,demolition_cap=NULL,retirement_reason=NULL,
    created_at=?,admission_cap=?,migration_pool=?,migrated_at=? WHERE owner=? AND mint=? AND demolished_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM discovery_state WHERE id=1 AND paused=TRUE) RETURNING id`)
    .bind(now,token.cap,token.pool,token.migratedAt,AUTO_OWNER,token.mint).first();
  if(restored)return restored;
  return DB.prepare(`INSERT INTO buildings (owner,mint,name,symbol,plan,created_at,source,migrated_at,admission_cap,migration_pool)
    SELECT ?,?,?,?,?,?,'migration',?,?,? WHERE NOT EXISTS (SELECT 1 FROM buildings WHERE owner=? AND mint=?)
    AND NOT EXISTS (SELECT 1 FROM discovery_state WHERE id=1 AND paused=TRUE)
    ON CONFLICT(owner,mint) DO NOTHING RETURNING id`).bind(AUTO_OWNER,token.mint,token.name,token.symbol,
    token.cap>=1000000?'tower':'studio',now,token.migratedAt,token.cap,token.pool,AUTO_OWNER,token.mint).first();
}

export async function rememberCandidate(DB, row, verified=false) {
  await DB.prepare(`INSERT INTO migration_candidates (mint,pool,proof_signature,discovered_at,pool_created)
    VALUES (?,?,?,?,CASE WHEN ?=1 THEN TRUE ELSE FALSE END) ON CONFLICT(mint) DO UPDATE SET pool=excluded.pool,proof_signature=excluded.proof_signature,
    discovered_at=excluded.discovered_at,pool_created=TRUE,check_after=0
    WHERE excluded.pool_created=TRUE AND migration_candidates.pool_created=FALSE`)
    .bind(row.mint,row.pool||null,row.proof||null,row.discoveredAt||Date.now(),verified?1:0).run();
}

async function collectSignatures(DB, env, state) {
  const options={limit:1000,commitment:'finalized'};
  if (state.scan_before) options.before=state.scan_before;
  if (state.cursor) options.until=state.cursor;
  const rows=await rpc(env,'getSignaturesForAddress',[WITHDRAW_AUTHORITY,options]);
  if (!Array.isArray(rows)) throw new Error('Migration history returned no result.');
  const head=state.scan_head || rows[0]?.signature || state.cursor;
  const pending=rows.filter(r=>!r.err && Number.isFinite(r.blockTime) && r.blockTime*1000>=state.started_at);
  // Persist work before advancing the cursor, so provider errors cannot lose a migration.
  if (pending.length) await DB.prepare(`INSERT INTO migration_transactions (signature,block_time) VALUES ${pending.map(()=>'(?,?)').join(',')}
    ON CONFLICT(signature) DO NOTHING`).bind(...pending.flatMap(r=>[r.signature,r.blockTime*1000])).run();
  const complete=rows.length<1000 || rows.at(-1).blockTime*1000<state.started_at;
  await DB.prepare('UPDATE discovery_state SET cursor=?,scan_before=?,scan_head=? WHERE id=1')
    .bind(complete?head:state.cursor,complete?null:rows.at(-1).signature,complete?null:head).run();
  return pending.length;
}

async function resolveTransactions(DB, env, deadline) {
  const {results}=await DB.prepare('SELECT signature,attempts FROM migration_transactions WHERE check_after<=? AND block_time>=? ORDER BY block_time DESC LIMIT 40').bind(Date.now(),Date.now()-2*DAY).all();
  for (let i=0;i<results.length && Date.now()<deadline;i+=4) {
    const outcomes=await Promise.allSettled(results.slice(i,i+4).map(async row=>{
      const tx=await rpc(env,'getTransaction',[row.signature,{encoding:'jsonParsed',maxSupportedTransactionVersion:1,commitment:'finalized'}]);
      if (!tx) throw new Error('Transaction is not indexed yet.');
      for (const candidate of verifiedMigrations(tx,row.signature)) await rememberCandidate(DB,candidate,true);
      await DB.prepare('DELETE FROM migration_transactions WHERE signature=?').bind(row.signature).run();
    }));
    for (let j=0;j<outcomes.length;j++) if (outcomes[j].status==='rejected') {
      const row=results[i+j];
      await DB.prepare('UPDATE migration_transactions SET attempts=attempts+1,check_after=? WHERE signature=?')
        .bind(Date.now()+Math.min(900000,30000*2**Math.min(row.attempts,5)),row.signature).run();
    }
  }
}


// A missing quote or provider failure must never be interpreted as a zero cap.
export async function reconcileBuildingCaps(DB, rows, now=Date.now()){
  const below=rows.filter(m=>m.available && Number.isFinite(m.cap) && m.cap>=0 && m.cap<MIN_CAP);
  if(!below.length)return 0;
  const {results}=await DB.prepare(`UPDATE buildings SET demolished_at=?,retirement_reason='below_cap',
    demolition_cap=CASE mint ${below.map(()=> 'WHEN ? THEN CAST(? AS DOUBLE PRECISION)').join(' ')} END
    WHERE demolished_at IS NULL AND mint IN (${below.map(()=>'?').join(',')})
    AND NOT EXISTS (SELECT 1 FROM discovery_state WHERE id=1 AND paused=TRUE) RETURNING id`)
    .bind(now,...below.flatMap(m=>[m.mint,m.cap]),...below.map(m=>m.mint)).all();
  return results.length;
}

export function fromProof(row,market,now=Date.now()){
  if(!row.pool_created || !row.proof_signature || market?.pool!==row.pool || market?.dex!=='pumpswap')return null;
  return admission(market,{mint:row.mint,name:market.name||row.mint.slice(0,8),symbol:market.symbol||row.mint.slice(0,5),
    migratedAt:new Date(row.discovered_at).toISOString(),migratedPool:row.pool,pump:true},{now,pool:row.pool});
}

export async function scanMarkets(DB, deadline, lookup=markets) {
  const now=Date.now(), since=now-2*DAY;
  const {results:active}=await DB.prepare('SELECT DISTINCT mint FROM buildings WHERE demolished_at IS NULL').bind().all();
  const {results:candidates}=await DB.prepare(`SELECT c.* FROM migration_candidates c WHERE c.pool_created=TRUE
    AND c.discovered_at>=? AND c.check_after<=?
    AND NOT EXISTS(SELECT 1 FROM buildings b WHERE b.mint=c.mint AND b.owner=? AND b.demolished_at IS NULL)
    ORDER BY c.check_after,c.discovered_at DESC LIMIT 900`).bind(since,now,AUTO_OWNER).all();
  let added=0,checked=0,removed=0,errors=0;
  // Prioritize standing buildings, then newly verified migrations, then rotating retries.
  const queue=[...new Set([...active,...candidates].map(r=>r.mint))];
  const byMint=new Map(candidates.map(c=>[c.mint,c]));
  for(let i=0;i<queue.length && Date.now()<deadline;i+=30){
    const batch=queue.slice(i,i+30);
    let quotes;
    try{quotes=await lookup(batch);}catch{errors++;continue;}
    removed+=await reconcileBuildingCaps(DB,quotes);
    const done=[];
    for(const market of quotes){
      const row=byMint.get(market.mint);
      if(!row)continue;
      const token=fromProof(row,market);
      if(token && await addAutomaticBuilding(DB,token))added++;
      done.push(market.mint);
    }
    if(done.length)await DB.prepare(`UPDATE migration_candidates SET checked_at=?,check_after=?
      WHERE mint IN (${done.map(()=>'?').join(',')})`).bind(now,now+60000,...done).run();
    checked+=quotes.length;
  }
  if(errors||checked<active.length)throw Error('Market check incomplete. Retrying.');
  return {checked,added,removed};
}

export async function runDiscovery(DB,env,state) {
  if(state.paused)return {checked:0,added:0,queued:0};
  const start=Date.now();
  let queued=0,failed;
  try{
    queued=await collectSignatures(DB,env,state);
    await resolveTransactions(DB,env,start+14000);
  }catch(error){failed=error;}
  const counts=await scanMarkets(DB,start+39500);
  if(failed)throw failed;
  return {...counts,queued};
}

export async function discoveryStatus(DB) {
  const state=await DB.prepare('SELECT paused,last_started,last_finished,last_error FROM discovery_state WHERE id=1').bind().first();
  const total=await DB.prepare("SELECT COUNT(*) AS total FROM buildings WHERE source='migration' AND demolished_at IS NULL").bind().first();
  const pending=await DB.prepare('SELECT COUNT(*) AS total FROM migration_transactions WHERE block_time>=?').bind(Date.now()-2*DAY).first();
  return {threshold:MIN_CAP,intervalSeconds:60,automaticBuildings:Number(total?.total||0),paused:!!state?.paused,
    lastCheckedAt:state?.last_finished||null,healthy:!state?.paused && !!state?.last_finished && Date.now()-state.last_finished<180000 && !state.last_error,
    catchingUp:!state?.paused && Number(pending?.total||0)>40,error:!state?.paused && state?.last_error?'Discovery delayed; retrying automatically.':null};
}
