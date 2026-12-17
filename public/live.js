export const PUMP_SWAP='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';
const BUY=[103,244,82,31,44,245,119,119], SELL=[62,47,55,10,165,3,220,42];
const quoteDecimals=new Map([
  ['So11111111111111111111111111111111111111112',9],
  ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',6]
]);
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  let n=0n, value='', zeroes=0;
  for (const b of bytes) n=n*256n+BigInt(b);
  while(n){value=alphabet[Number(n%58n)]+value;n/=58n;}
  for (const b of bytes){if(b!==0)break;zeroes++;}
  return '1'.repeat(zeroes)+value;
}

export function decodePumpTrades(value, market, now=Date.now()) {
  if (value?.err!==null || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(value.signature||'') || !Array.isArray(value.logs)) return [];
  const stack=[], trades=[];
  for(let index=0;index<value.logs.length;index++) {
    const log=value.logs[index], invoke=log.match(/^Program (\w+) invoke \[(\d+)\]$/);
    if(invoke){stack.length=Number(invoke[2])-1;stack.push(invoke[1]);continue;}
    const finish=log.match(/^Program (\w+) (?:success|failed:)/);
    if(finish){if(stack.at(-1)===finish[1])stack.pop();continue;}
    if(stack.at(-1)!==PUMP_SWAP || !log.startsWith('Program data: '))continue;
    try {
      const bytes=Uint8Array.from(atob(log.slice(14)),c=>c.charCodeAt(0));
      if(bytes.length<184)continue;
      const buy=BUY.every((b,i)=>bytes[i]===b), sell=SELL.every((b,i)=>bytes[i]===b);
      if(!buy&&!sell)continue;
      const data=new DataView(bytes.buffer), pool=base58(bytes.subarray(120,152));
      if(pool!==market.pool)continue;
      const time=Number(data.getBigInt64(8,true))*1000;
      if(!Number.isFinite(time)||time<1577836800000||time>now+60000)continue;
      const decimals=quoteDecimals.get(market.quoteMint), rawQuote=data.getBigUint64(64,true);
      const quoteAmount=decimals===undefined?null:Number(rawQuote)/10**decimals;
      const usd=quoteAmount!==null && market.quoteUsd>0 && now-market.fetchedAt<120000 ? quoteAmount*market.quoteUsd : null;
      trades.push({id:value.signature+':'+index,hash:value.signature,wallet:base58(bytes.subarray(152,184)),
        buy,usd,time,mint:market.mint,pool,quoteAmount,quoteSymbol:market.quoteSymbol,live:true,estimatedUsd:usd!==null});
    } catch { /* An unrelated or truncated program event isn't a trade. */ }
  }
  return trades;
}

export function mergeTrades(previous, incoming, limit=300) {
  const rows=new Map(previous.map(t=>[t.id,t]));
  for(const trade of incoming) {
    // The history index and the RPC use different event IDs for the same swap.
    if(!trade.live && [...rows.values()].some(t=>t.live&&t.hash===trade.hash&&t.mint===trade.mint&&t.buy===trade.buy))continue;
    if(trade.live)for(const [id,t] of rows)if(!t.live&&t.hash===trade.hash&&t.mint===trade.mint&&t.buy===trade.buy)rows.delete(id);
    rows.set(trade.id,trade);
  }
  return [...rows.values()].sort((a,b)=>b.time-a.time||b.id.localeCompare(a.id)).slice(0,limit);
}

export function createTradeStream({onTrade,onStatus,url='wss://solana-rpc.publicnode.com',Socket=globalThis.WebSocket}) {
  let socket=null, markets=new Map(), pending=new Map(), subscriptions=new Map(), subscribed=new Set(), retryTimer, heartbeat, subscribeTimer, connectTimer, attempt=0, nextId=0, stopped=true, lastMessage=0;
  const status=(state)=>onStatus({state,connected:subscriptions.size,total:markets.size,pools:state==='offline'||state==='reconnecting'?[]:[...subscriptions.values()]});
  const report=()=>status(markets.size&&subscriptions.size===markets.size?'live':subscriptions.size?'limited':'connecting');
  function send(method,params,context) {
    if(socket?.readyState!==1)return;
    const id=++nextId;
    if(context)pending.set(id,{pool:context,sentAt:Date.now()});
    socket.send(JSON.stringify({jsonrpc:'2.0',id,method,params}));
  }
  function subscribe() {
    for(const [pool] of markets)if(!subscribed.has(pool)){
      subscribed.add(pool);send('logsSubscribe',[{mentions:[pool]},{commitment:'confirmed'}],pool);
      break;
    }
  }
  function connect() {
    if(stopped||socket)return;
    status('connecting');socket=new Socket(attempt%2?'wss://api.mainnet-beta.solana.com':url);
    const current=socket;
    connectTimer=setTimeout(()=>{if(current===socket)current.close();},15000);
    current.onopen=()=>{
      if(current!==socket)return;
      clearTimeout(connectTimer);lastMessage=Date.now();subscribe();
      subscribeTimer=setInterval(subscribe,300);
      connectTimer=setTimeout(()=>{if(current===socket&&markets.size&&!subscriptions.size)current.close();},12000);
      heartbeat=setInterval(()=>{
        if(Date.now()-lastMessage>45000||[...pending.values()].some(p=>Date.now()-p.sentAt>60000)){current.close();return;}
        send('getSlot',[{commitment:'confirmed'}]);
      },15000);
    };
    current.onmessage=event=>{
      if(current!==socket)return;
      lastMessage=Date.now();let message;try{message=JSON.parse(event.data);}catch{return;}
      if(pending.has(message.id)) {
        const {pool}=pending.get(message.id);pending.delete(message.id);
        if(message.error){subscribed.delete(pool);status('limited');return;}
        if(!markets.has(pool)){send('logsUnsubscribe',[message.result]);return;}
        subscriptions.set(message.result,pool);attempt=0;report();return;
      }
      if(message.method!=='logsNotification')return;
      const pool=subscriptions.get(message.params?.subscription), market=markets.get(pool);
      if(market)for(const trade of decodePumpTrades(message.params.result.value,market))onTrade(trade);
    };
    current.onerror=()=>current.close();
    current.onclose=()=>{
      if(current!==socket)return;
      clearInterval(heartbeat);clearInterval(subscribeTimer);clearTimeout(connectTimer);socket=null;pending.clear();subscriptions.clear();subscribed.clear();
      if(stopped){status('offline');return;}
      status('reconnecting');retryTimer=setTimeout(connect,Math.min(30000,1000*2**Math.min(attempt++,5)));
    };
  }
  return {
    update(rows) {
      markets=new Map(rows.filter(m=>m?.available&&m.dex==='pumpswap').map(m=>[m.pool,m]));
      for(const [id,pool] of subscriptions)if(!markets.has(pool)){send('logsUnsubscribe',[id]);subscriptions.delete(id);subscribed.delete(pool);}
      if(!stopped){if(socket?.readyState===1){subscribe();report();}else connect();}
    },
    start(){stopped=false;connect();},
    stop(){stopped=true;clearTimeout(retryTimer);clearInterval(heartbeat);clearInterval(subscribeTimer);clearTimeout(connectTimer);socket?.close();status('offline');}
  };
}
