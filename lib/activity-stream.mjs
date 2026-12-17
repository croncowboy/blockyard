import {markets,isAddress} from './market.mjs';
import {createTradeStream} from '../public/live.js';

export function activityResponse(request,{getMarkets=markets,createStream=createTradeStream,lifetimeMs=280000,env=process.env}={}) {
  if(request.method!=='GET')return new Response(null,{status:405});
  const mints=[...new Set((new URL(request.url).searchParams.get('mints')||'').split(','))];
  if(!mints.length||mints.length>30||!mints.every(isAddress))return Response.json({error:'Choose between 1 and 30 valid token mints.'},{status:400});
  const encoder=new TextEncoder();let stream,closed=false,expiry,refreshTimer,heartbeat,controller;
  const send=data=>{if(!closed)controller.enqueue(encoder.encode('data: '+JSON.stringify(data)+'\n\n'));};
  function close(cancelled=false){
    if(closed)return;closed=true;clearTimeout(expiry);clearInterval(refreshTimer);clearInterval(heartbeat);
    request.signal.removeEventListener('abort',aborted);stream?.stop();if(!cancelled)controller.close();
  }
  const aborted=()=>close();
  let refreshing=false;
  async function refresh(){
    if(refreshing||closed)return;refreshing=true;
    try{const rows=await getMarkets(mints);if(!closed){stream.update(rows);stream.start();}}
    catch{send({type:'status',state:'reconnecting',connected:0,total:mints.length,pools:[]});}
    finally{refreshing=false;}
  }
  const body=new ReadableStream({
    start(output){
      controller=output;output.enqueue(encoder.encode('retry: 1500\n\n'));
      // The public mainnet endpoint permits server clients. Its browser handshake
      // is rejected; PublicNode acknowledges some pools without delivering logs.
      stream=createStream({url:env.SOLANA_WS_URL||'wss://api.mainnet-beta.solana.com',
        onTrade:trade=>send({type:'trade',trade}),onStatus:state=>send({type:'status',...state})});
      request.signal.addEventListener('abort',aborted,{once:true});
      expiry=setTimeout(()=>close(),lifetimeMs);
      heartbeat=setInterval(()=>send({type:'heartbeat'}),10000);
      refreshTimer=setInterval(refresh,30000);
      if(request.signal.aborted)close();else refresh();
    },
    cancel(){close(true);}
  });
  return new Response(body,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
}
