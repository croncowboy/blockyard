import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import bs58 from 'bs58';
import {admission,migrationMints,addAutomaticBuilding,runDiscovery,discoveryStatus,PUMP_PROGRAM,scanMarkets,verifiedMigrations,rememberCandidate} from '../lib/discovery.mjs';

const mint='33jENUQnjoitkMFpvNJcSHyLAHFWJuHwT6E3E8CNpump',pool='6iep3EgqksbZwgzMBCyAJtiVtVYkCgL9BnPBEwLR8AGQ';
const now=Date.parse('2026-10-12T12:00:00Z');
const info={mint,pump:true,name:'Doge Pepe',symbol:'DOPE',migratedAt:'2026-10-11T13:33:08Z',migratedPool:pool};
const market={mint,available:true,cap:100000,volume:1000000};
function storage(){
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8').replace('id SERIAL PRIMARY KEY','id INTEGER PRIMARY KEY AUTOINCREMENT').replaceAll('ADD COLUMN IF NOT EXISTS','ADD COLUMN'));
  const DB={prepare:q=>({bind:(...args)=>({all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args)||null,run:async()=>sql.prepare(q).run(...args)})})};
  return {sql,DB};
}

test('automatic admission requires more than $30k market cap and a verified recent migration to the expected pool',()=>{
  assert.equal(admission(market,info,{now,pool}).cap,100000);
  for(const cap of [30000,29999,null,undefined,NaN,Infinity])assert.equal(admission({...market,cap,fdv:1000000},info,{now}),null);
  for(const change of [{pump:false},{migratedAt:null},{migratedAt:'2026-10-09T12:00:00Z'},{migratedAt:'2026-10-14T12:00:00Z'},{migratedPool:null},{mint:'different'}])assert.equal(admission(market,{...info,...change},{now}),null);
  assert.equal(admission(market,info,{now,pool:'another'}),null);
  assert.equal(admission({...market,available:false},info,{now}),null);
});

test('migration candidates must come from a successful Pump instruction, including CPI',()=>{
  const accounts=Array(28).fill('11111111111111111111111111111111');accounts[2]=mint;accounts[10]=pool;
  const ix={programId:PUMP_PROGRAM,accounts,data:bs58.encode(Uint8Array.from([187,203,18,31,206,237,254,41]))};
  const tx={blockTime:now/1000,meta:{err:null,innerInstructions:[{instructions:[ix]}]},transaction:{message:{instructions:[]}}};
  assert.deepEqual(migrationMints(tx,'proof'),[{mint,pool,proof:'proof',discoveredAt:now}]);
  assert.deepEqual(migrationMints({...tx,meta:{err:{failed:true}}},'proof'),[]);
  ix.programId='wrong';assert.deepEqual(migrationMints(tx,'proof'),[]);
});

test('automatic additions are idempotent and preserve community ownership and existing plot IDs',async()=>{
  const {sql,DB}=storage();
  sql.prepare('INSERT INTO buildings(owner,mint,name,symbol,plan,created_at) VALUES(?,?,?,?,?,?)').run('wallet:builder',mint,'Mine','M','studio',1);
  const before=sql.prepare('SELECT * FROM buildings').get();
  const token=admission(market,info,{now});
  assert.equal((await addAutomaticBuilding(DB,token,now)).id,2);
  assert.equal(await addAutomaticBuilding(DB,token,now),null);
  assert.deepEqual(sql.prepare('SELECT * FROM buildings WHERE id=1').get(),before);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM buildings WHERE source='migration'").get().n,1);
  assert.equal((await addAutomaticBuilding(DB,{...token,mint:'8PGyHCKvSUjezHkV7KLwMacnmSJLe1YbRM1zvDVApump'},now)).id,3,'Duplicate scans must not consume plot IDs');
  sql.close();
});

test('history fetch failures keep pending transactions for retry after the durable cursor advances',async()=>{
  const {sql,DB}=storage(), originalFetch=globalThis.fetch;
  sql.prepare('INSERT INTO discovery_state(id,started_at,cursor) VALUES(1,?,?)').run(Date.now()-86400000,'previous');
  globalThis.fetch=async(_url,options)=>{
    const request=JSON.parse(options.body);
    if(request.method==='getSignaturesForAddress')return Response.json({result:[{signature:'pending-proof',blockTime:Date.now()/1000,err:null}]});
    return Response.json({error:{message:'Temporarily unavailable'}});
  };
  try {
    await runDiscovery(DB,{},sql.prepare('SELECT * FROM discovery_state').get());
    assert.equal(sql.prepare('SELECT cursor FROM discovery_state').get().cursor,'pending-proof');
    const pending=sql.prepare('SELECT * FROM migration_transactions').get();
    assert.equal(pending.signature,'pending-proof');assert.equal(pending.attempts,1);assert.ok(pending.check_after>Date.now());
  } finally {globalThis.fetch=originalFetch;sql.close();}
});

test('a persisted pause blocks automatic additions and scans while preserving the shared town',async()=>{
  const {sql,DB}=storage();
  try {
    const token=admission(market,info,{now});
    await addAutomaticBuilding(DB,token,now);
    sql.prepare('INSERT INTO discovery_state(id,started_at,paused) VALUES(1,?,TRUE)').run(now-86400000);
    assert.equal(await addAutomaticBuilding(DB,{...token,mint:'8PGyHCKvSUjezHkV7KLwMacnmSJLe1YbRM1zvDVApump'},now),null);
    assert.deepEqual(await runDiscovery(DB,{},sql.prepare('SELECT * FROM discovery_state').get()),{checked:0,added:0,queued:0});
    const state=await discoveryStatus(DB);
    assert.equal(state.paused,true);assert.equal(state.error,null);assert.equal(state.automaticBuildings,1);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM buildings').get().n,1);
    sql.exec('UPDATE discovery_state SET paused=FALSE');
    assert.ok(await addAutomaticBuilding(DB,{...token,mint:'8PGyHCKvSUjezHkV7KLwMacnmSJLe1YbRM1zvDVApump'},now));
  } finally {sql.close();}
});

test('only a matching nested PumpSwap creation counts, not a retry or unrelated pool',()=>{
  const accounts=Array(26).fill(mint);accounts[9]=pool;
  const migrate={programId:PUMP_PROGRAM,accounts,data:bs58.encode(Uint8Array.from([155,234,231,146,236,158,162,30]))};
  const create={programId:'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA',accounts:[pool,'','',mint],data:bs58.encode(Uint8Array.from([233,146,209,142,207,104,64,188])),stackHeight:2};
  const tx={blockTime:now/1000,meta:{err:null,innerInstructions:[]},transaction:{message:{instructions:[migrate]}}};
  assert.equal(verifiedMigrations(tx,'s').length,0);
  tx.meta.innerInstructions.push({index:0,instructions:[create]});
  assert.equal(verifiedMigrations(tx,'s').length,1);
  create.accounts[0]=mint;
  assert.equal(verifiedMigrations(tx,'s').length,0);
});

test('live scan admits, removes below $30k, restores on recovery and ignores missing caps, FDV and stale candidates',async()=>{
  const {sql,DB}=storage();
  const current=Date.now();
  await rememberCandidate(DB,{mint,pool,proof:'verified',discoveredAt:current},true);
  const quote={...market,pool,dex:'pumpswap',cap:30001,name:'Token',symbol:'T'};
  const scan=async cap=>scanMarkets(DB,Infinity,async()=>[{...quote,cap,fdv:1e6}]);
  assert.equal((await scan(30000)).added,0);
  sql.exec('UPDATE migration_candidates SET check_after=0');
  assert.equal((await scan(30001)).added,1);
  const id=sql.prepare('SELECT id FROM buildings').get().id;
  sql.prepare('INSERT INTO buildings(owner,mint,name,symbol,plan,created_at) VALUES(?,?,?,?,?,?)').run('wallet:owner',mint,'Mine','M','studio',current);
  for(const cap of [null,undefined,NaN,30000])assert.equal((await scan(cap)).removed,0);
  await assert.rejects(scanMarkets(DB,Infinity,async()=>{throw Error('Offline')}));
  assert.equal((await scan(29999)).removed,2);
  assert.equal(sql.prepare('SELECT count(*) n FROM buildings WHERE demolished_at IS NULL').get().n,0);
  assert.equal(sql.prepare('SELECT demolition_cap FROM buildings WHERE id=?').get(id).demolition_cap,29999);
  sql.exec('UPDATE migration_candidates SET check_after=0');
  assert.equal((await scan(32000)).added,1);
  assert.equal(sql.prepare('SELECT id FROM buildings WHERE demolished_at IS NULL').get().id,id);
  assert.equal((await scan(0)).removed,1);
  sql.exec('UPDATE migration_candidates SET check_after=0, discovered_at=1');
  assert.equal((await scan(40000)).added,0);
  sql.close();
});
