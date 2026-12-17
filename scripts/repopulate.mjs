// One-time transition from the paused October town. Never run on a live queue.
import {neon} from '@neondatabase/serverless';
import {readFile,writeFile} from 'node:fs/promises';
import {markets} from '../lib/market.mjs';
import {fromProof,MIN_CAP} from '../lib/discovery.mjs';
const apply=process.argv.includes('--apply');
const file=new URL('../.work/finalized.json',import.meta.url);
const calls=JSON.parse(await readFile(file,'utf8'));
const since=Date.now()-172800000;
const proofs=new Map(Object.values(calls).flat().filter(t=>t.discoveredAt>=since).map(t=>[t.mint,t]));
const candidates=[...proofs.values()],admitted=[];
for(let i=0;i<candidates.length;i+=30){
  const batch=candidates.slice(i,i+30);
  for(const m of await markets(batch.map(t=>t.mint))){
    const p=proofs.get(m.mint);
    const token=fromProof({pool_created:true,proof_signature:p.proof,discovered_at:p.discoveredAt,mint:p.mint,pool:p.pool},m);
    if(token)admitted.push(token);
  }
}
admitted.sort((a,b)=>b.volume-a.volume);
console.log({proved:candidates.length,eligible:admitted.length,top:admitted.slice(0,6).map(t=>[t.symbol,t.cap])});
if(!admitted.length)throw Error('No verified tokens. Stopping without changes.');
await writeFile(new URL('../.work/next-town.json',import.meta.url),JSON.stringify(admitted));
if(apply){
  const scan=JSON.parse(await readFile(new URL('scan-head.json',file),'utf8'));
  if(!scan.head||!(scan.head in calls)&&!scan.pending.some(t=>t.signature===scan.head))throw Error('Refresh migration scan before applying');
  const sql=neon(process.env.DATABASE_URL);
  const manual=await sql.query("SELECT mint FROM buildings WHERE source='community' AND demolished_at IS NULL");
  const keep=[];
  for(let i=0;i<manual.length;i+=30){
    const quotes=await markets(manual.slice(i,i+30).map(t=>t.mint));
    keep.push(...quotes.filter(m=>m.available && m.cap>=MIN_CAP).map(m=>m.mint));
  }
  // The state lock serializes the refresh. Every write requires the persisted pause.
  const guard='(SELECT paused FROM discovery_state WHERE id=1)';
  const result=await sql.transaction([
    sql.query('SELECT paused FROM discovery_state WHERE id=1 FOR UPDATE'),
    sql.query(`INSERT INTO migration_candidates(mint,pool,proof_signature,discovered_at,pool_created)
      SELECT mint,pool,proof,"discoveredAt",TRUE FROM jsonb_to_recordset($1::jsonb)
      AS x(mint text,pool text,proof text,"discoveredAt" float8) WHERE ${guard}
      ON CONFLICT(mint) DO UPDATE SET pool=excluded.pool,proof_signature=excluded.proof_signature,
      discovered_at=excluded.discovered_at,pool_created=TRUE,check_after=0`,[JSON.stringify(candidates)]),
    sql.query(`UPDATE buildings SET demolished_at=$1,retirement_reason='town_refresh'
      WHERE ${guard} AND demolished_at IS NULL AND (source='migration' OR NOT(mint=ANY($2::text[]))) RETURNING id`,[Date.now(),keep]),
    sql.query(`INSERT INTO buildings(owner,mint,name,symbol,plan,created_at,source,migrated_at,admission_cap,migration_pool)
      SELECT 'system:migrations',mint,name,symbol,CASE WHEN cap>=1000000 THEN 'tower' ELSE 'studio' END,$2,'migration',"migratedAt",cap,pool
      FROM jsonb_to_recordset($1::jsonb) AS x(mint text,name text,symbol text,"migratedAt" float8,cap float8,pool text)
      WHERE ${guard} AND cap>$3
      ON CONFLICT(owner,mint) DO UPDATE SET demolished_at=NULL,demolition_cap=NULL,retirement_reason=NULL,
        admission_cap=excluded.admission_cap,migrated_at=excluded.migrated_at,migration_pool=excluded.migration_pool RETURNING id`,[JSON.stringify(admitted),Date.now(),MIN_CAP]),
    sql.query(`INSERT INTO migration_transactions(signature,block_time)
      SELECT signature,"time" FROM jsonb_to_recordset($1::jsonb) AS x(signature text,"time" float8)
      WHERE ${guard} ON CONFLICT DO NOTHING`,[JSON.stringify(scan.pending)]),
    sql.query(`UPDATE discovery_state SET paused=FALSE,last_enqueued=0,last_error=NULL,last_finished=0,
      started_at=$1,cursor=$2,scan_before=NULL,scan_head=NULL,generation=NULL,lease_until=0
      WHERE id=1 AND paused=TRUE RETURNING id`,[since,scan.head])
  ]);
  if(!result[5].length)throw Error('No changes. A paused town is required.');
  console.log({retired:result[2].length,added:result[3].length,resumed:true});
}
