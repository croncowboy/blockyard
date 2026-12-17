import test from 'node:test';
import assert from 'node:assert/strict';
import {activityResponse} from '../lib/activity-stream.mjs';
import {createRelayStream} from '../public/stream.js';

const mint='33jENUQnjoitkMFpvNJcSHyLAHFWJuHwT6E3E8CNpump';
const market={mint,pool:'6iep3EgqksbZwgzMBCyAJtiVtVYkCgL9BnPBEwLR8AGQ',available:true,dex:'pumpswap'};

test('relay validates input before connecting to external services',()=>{
  const createStream=()=>{throw new Error('Invalid input must not connect');};
  for(const query of ['', 'invalid',Array.from({length:31},(_,i)=>'1'.repeat(32)+String.fromCharCode(65+i)).join(',')]) {
    assert.equal(activityResponse(new Request('https://blockyard.test/api/activity?mints='+query),{createStream}).status,400);
  }
});

test('server relays confirmed events and releases its socket on client disconnect',async()=>{
  let callbacks,stopped=false;
  const response=activityResponse(new Request('https://blockyard.test/api/activity?mints='+mint),{
    getMarkets:async()=>[market],
    createStream:options=>{callbacks=options;return {update:()=>{},start:()=>options.onStatus({state:'live',connected:1,total:1,pools:[market.pool]}),stop:()=>{stopped=true;}};}
  });
  assert.match(response.headers.get('content-type'),/text\/event-stream/);
  const reader=response.body.getReader(),decode=value=>new TextDecoder().decode(value);
  assert.match(decode((await reader.read()).value),/retry:/);
  assert.match(decode((await reader.read()).value),/"state":"live"/);
  callbacks.onTrade({id:'verified-event',mint});
  assert.match(decode((await reader.read()).value),/verified-event/);
  await reader.cancel();assert.equal(stopped,true);
});

test('browser relay overlaps renewal, avoids duplicate connections and bounds failed replacements',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const sources=[],states=[],trades=[];
  class Source {constructor(url){this.url=url;sources.push(this);} close(){this.closed=true;} message(value){this.onmessage({data:JSON.stringify(value)});} }
  const stream=createRelayStream({Source,onStatus:s=>states.push(s),onTrade:t=>trades.push(t),rotateMs:1000});
  const live={type:'status',state:'live',connected:1,total:1,pools:[market.pool]};
  stream.update([market,market]);stream.start();stream.update([market]);
  assert.equal(sources.length,1);sources[0].message(live);assert.equal(states.at(-1).connected,1);
  t.mock.timers.tick(1000);assert.equal(sources.length,2);assert.ok(!sources[0].closed,'Keep the current connection until its replacement is ready');
  sources[1].message(live);assert.ok(sources[0].closed);
  sources[1].message({type:'trade',trade:{id:'event'}});assert.equal(trades.length,1);
  t.mock.timers.tick(1000);t.mock.timers.tick(1000);assert.ok(sources[1].closed,'An unavailable provider must not create an unbounded set of streams');
  stream.stop();assert.ok(sources.every(s=>s.closed));assert.equal(states.at(-1).state,'offline');
});

test('a changing town keeps unaffected pools live during replacement and drops retired trades',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const sources=[],states=[],trades=[];
  class Source {constructor(url){this.url=url;sources.push(this);}close(){this.closed=true;}message(data){this.onmessage({data:JSON.stringify(data)});}}
  const next={...market,mint:'newMint',pool:'newPool'},retired={...market,mint:'oldMint',pool:'oldPool'};
  const stream=createRelayStream({Source,onStatus:s=>states.push(s),onTrade:tx=>trades.push(tx)});
  stream.update([market,retired]);stream.start();
  sources[0].message({type:'status',state:'live',pools:[market.pool,retired.pool]});
  stream.update([market,next]);
  assert.equal(states.at(-1).connected,1);assert.ok(!sources[0].closed);
  sources[0].message({type:'trade',trade:{mint:retired.mint}});
  sources[0].message({type:'trade',trade:{mint:market.mint}});
  assert.equal(trades.length,1);
  sources[1].message({type:'status',state:'live',pools:[market.pool,next.pool]});
  assert.ok(sources[0].closed);assert.equal(states.at(-1).connected,2);
  stream.update([market]);t.mock.timers.tick(15001);
  assert.ok(sources[1].closed);assert.equal(states.at(-1).connected,0);
  stream.stop();assert.ok(sources.every(s=>s.closed));
});
