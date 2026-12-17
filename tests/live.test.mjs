import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodePumpTrades,mergeTrades,createTradeStream,PUMP_SWAP} from '../public/live.js';

const event=JSON.parse(readFileSync(new URL('fixtures/pumpswap-buy.json',import.meta.url)));
const market={available:true,dex:'pumpswap',mint:'HMYd9tosnUXuNHmq7pXmoePRVBLBBjA3JBfydq6upump',pool:'12jc1DzJpzbCDaKuM4brAKh9jcFry2TLG1FfGsL4ftCG',
  quoteMint:'So11111111111111111111111111111111111111112',quoteSymbol:'SOL',quoteUsd:200,fetchedAt:1791820192000};

test('decodes a confirmed mainnet PumpSwap trade and rejects failed, spoofed or unrelated events',()=>{
  const trades=decodePumpTrades(event,market,market.fetchedAt);
  assert.equal(trades.length,1);
  assert.equal(trades[0].wallet,'CqCtHLbyx9j91Zq2F3tAEPUafGidvimHcfBChhDy2MZk');
  assert.equal(trades[0].buy,true);assert.equal(trades[0].quoteAmount,.031924055);
  assert.equal(trades[0].usd,6.384811);assert.equal(trades[0].time,1791820192000);
  assert.deepEqual(decodePumpTrades({...event,err:{failed:true}},market),[]);
  assert.deepEqual(decodePumpTrades(event,{...market,pool:'wrong'}),[]);
  const data=event.logs.find(l=>l.startsWith('Program data:'));
  assert.deepEqual(decodePumpTrades({...event,logs:[data]},market),[]);
  assert.deepEqual(decodePumpTrades({...event,logs:['Program Fake invoke [1]',data,'Program Fake success']},market),[]);
  assert.deepEqual(decodePumpTrades({...event,logs:[`Program ${PUMP_SWAP} invoke [1]`,'Program data: bad']},market),[]);
  assert.equal(decodePumpTrades(event,{...market,quoteMint:'unknown'},market.fetchedAt)[0].usd,null);
  assert.equal(decodePumpTrades(event,market,market.fetchedAt+120001)[0].usd,null,'Stale quote prices must not imply precise current USD values');
});

test('merges history and live swaps without duplicates and bounds retained activity',()=>{
  const live=decodePumpTrades(event,market,market.fetchedAt)[0];
  const historical={...live,id:'index-id',live:false};
  assert.deepEqual(mergeTrades([historical],[live,live]),[live]);
  assert.deepEqual(mergeTrades([live],[historical]),[live]);
  const rows=Array.from({length:400},(_,i)=>({...live,id:String(i),time:i}));
  assert.equal(mergeTrades([],rows).length,300);assert.equal(mergeTrades([],rows)[0].time,399);
});

test('one socket deduplicates pools, waits for subscription acknowledgement and removes stale subscriptions',()=>{
  const sockets=[],states=[],received=[];
  class Socket {
    readyState=0;sent=[];
    constructor(){sockets.push(this);}
    send(value){this.sent.push(JSON.parse(value));}
    close(){this.readyState=3;this.onclose?.();}
    open(){this.readyState=1;this.onopen();}
    message(value){this.onmessage({data:JSON.stringify(value)});}
  }
  const stream=createTradeStream({Socket,onStatus:s=>states.push(s),onTrade:t=>received.push(t)});
  stream.update([market,market]);stream.start();assert.equal(sockets.length,1);
  const socket=sockets[0];socket.open();
  assert.equal(socket.sent.length,1);assert.equal(socket.sent[0].method,'logsSubscribe');
  assert.equal(states.at(-1).state,'connecting');
  socket.message({id:socket.sent[0].id,result:11});assert.equal(states.at(-1).connected,1);
  socket.message({method:'logsNotification',params:{subscription:11,result:{value:event}}});assert.equal(received.length,1);
  stream.update([]);assert.equal(socket.sent.at(-1).method,'logsUnsubscribe');stream.stop();
});
