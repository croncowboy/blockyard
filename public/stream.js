export function createRelayStream({onTrade,onStatus,Source=globalThis.EventSource,rotateMs=250000}) {
  const groups=new Map();let rows=[],stopped=true;
  let wanted=new Set(),graceTimer;
  function closePrevious(){
    clearTimeout(graceTimer);graceTimer=null;
    for(const [key,group] of groups)if(!wanted.has(key)){
      for(const entry of group)retire(group,entry);
      groups.delete(key);
    }
  }
  function report(){
    const active=new Set(rows.map(m=>m.pool)),ready=new Set(),pools=new Set();let reconnecting=false;
    for(const [key,group] of groups)for(const entry of group){
      for(const pool of entry.status?.pools||[])if(active.has(pool)){
        pools.add(pool);if(wanted.has(key))ready.add(pool);
      }
      if(entry.status?.state==='reconnecting')reconnecting=true;
    }
    const total=active.size,connected=pools.size;
    if(graceTimer&&ready.size===total)closePrevious();
    onStatus({state:stopped?'offline':total&&connected===total?'live':connected?'limited':reconnecting?'reconnecting':'connecting',
      connected:stopped?0:connected,total,pools:stopped?[]:[...pools]});
  }
  function retire(group,entry){clearTimeout(entry.timer);entry.source.close();group.delete(entry);}
  function open(key,group){
    if(group.size>=2)retire(group,[...group][0]);
    const source=new Source('/api/activity?mints='+encodeURIComponent(key));
    const entry={source,status:null,timer:null};group.add(entry);
    source.onmessage=event=>{
      if(stopped||!group.has(entry))return;
      let message;try{message=JSON.parse(event.data);}catch{return;}
      if(message.type==='trade'){if(!message.trade?.mint||rows.some(m=>m.mint===message.trade.mint))onTrade(message.trade);return;}
      if(message.type!=='status')return;
      entry.status=message;
      // Establish the replacement before retiring the previous function's stream.
      if(message.state==='live'&&[...group].at(-1)===entry)for(const old of [...group])if(old!==entry)retire(group,old);
      report();
    };
    source.onerror=()=>{entry.status={state:'reconnecting',pools:[]};report();};
    entry.timer=setTimeout(()=>{if(!stopped&&wanted.has(key)&&group.has(entry))open(key,group);},rotateMs);
  }
  function sync(){
    const pending=new Set(rows.map(m=>m.mint));
    const next=new Set();
    // Preserve full groups. A single departure should not reshuffle every socket.
    for(const key of wanted){
      const group=key.split(',');
      if(group.length===30 && group.every(m=>pending.has(m))){
        next.add(key);group.forEach(m=>pending.delete(m));
      }
    }
    const mints=[...pending].sort();
    for(let i=0;i<mints.length;i+=30)next.add(mints.slice(i,i+30).join(','));
    if([...wanted].some(key=>!next.has(key))){
      closePrevious();
      wanted=next;
      if(!next.size||stopped)closePrevious();
      else graceTimer=setTimeout(()=>{closePrevious();report();},15000);
    }else wanted=next;
    if(!stopped)for(const key of wanted)if(!groups.has(key)){const group=new Set();groups.set(key,group);open(key,group);}
    report();
  }
  return {
    update(markets){rows=markets.filter(m=>m?.available&&m.dex==='pumpswap');sync();},
    start(){stopped=false;sync();},
    stop(){stopped=true;clearTimeout(graceTimer);graceTimer=null;for(const group of groups.values())for(const entry of group)retire(group,entry);groups.clear();report();}
  };
}
