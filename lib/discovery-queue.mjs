import {send} from '@vercel/queue';
import {database} from './database.mjs';
import {runDiscovery} from './discovery.mjs';

const TOPIC='blockyard-migrations';
const enqueue=(generation,step,delaySeconds=60)=>send(TOPIC,{generation,step},{region:'lhr1',delaySeconds,retentionSeconds:86400,idempotencyKey:generation+':'+step});

export async function ensureDiscovery(env=process.env) {
  if (env.VERCEL_ENV!=='production') return;
  const DB=database(env.DATABASE_URL), now=Date.now(), deployment=env.VERCEL_DEPLOYMENT_ID || env.VERCEL_URL;
  await DB.prepare('INSERT INTO discovery_state (id,started_at) VALUES (1,?) ON CONFLICT(id) DO NOTHING').bind(now-172800000).run();
  const generation=crypto.randomUUID();
  const claimed=await DB.prepare(`UPDATE discovery_state SET generation=?,deployment=?,last_enqueued=?,lease_until=0
    WHERE id=1 AND paused=FALSE AND (deployment IS NULL OR deployment<>? OR last_enqueued<?) RETURNING id`)
    .bind(generation,deployment,now,deployment,now-180000).first();
  if (claimed) {
    try { await enqueue(generation,0,0); }
    catch (error) {
      await DB.prepare('UPDATE discovery_state SET last_enqueued=0 WHERE id=1 AND generation=?').bind(generation).run();
      throw error;
    }
  }
}

export async function consumeDiscovery(message, env=process.env) {
  if (env.VERCEL_ENV!=='production' || typeof message?.generation!=='string' || !Number.isSafeInteger(message.step)) return;
  const DB=database(env.DATABASE_URL), now=Date.now();
  const state=await DB.prepare(`UPDATE discovery_state SET lease_until=?,last_started=? WHERE id=1
    AND paused=FALSE AND generation=? AND lease_until<? RETURNING *`).bind(now+55000,now,message.generation,now).first();
  if (!state) return;
  try {
    const result=await runDiscovery(DB,env,state);
    console.log('Migration scan',result);
    await DB.prepare('UPDATE discovery_state SET last_finished=?,last_error=NULL WHERE id=1 AND generation=?').bind(Date.now(),message.generation).run();
  } catch (error) {
    console.error('Migration scan interrupted:',error.message);
    await DB.prepare('UPDATE discovery_state SET last_error=? WHERE id=1 AND generation=?').bind(String(error.message).slice(0,250),message.generation).run();
  } finally {
    await DB.prepare('UPDATE discovery_state SET lease_until=0 WHERE id=1 AND generation=?').bind(message.generation).run();
  }
  const current=await DB.prepare('SELECT generation,paused FROM discovery_state WHERE id=1').bind().first();
  if (current.paused || current.generation!==message.generation) return;
  await enqueue(message.generation,message.step+1,Math.max(5,60-Math.floor((Date.now()-now)/1000)));
  await DB.prepare('UPDATE discovery_state SET last_enqueued=? WHERE id=1 AND generation=?').bind(Date.now(),message.generation).run();
}
