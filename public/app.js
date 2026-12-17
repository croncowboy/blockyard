import {createDirectory} from './directory.js';
import {styleOf} from './architecture.js';
import {publicRequest} from './providers.js';
import {createTown} from './world.js';
import {mergeTrades} from './live.js';
import {createRelayStream} from './stream.js';
import {createActivity} from './activity.js';
const $=s=>document.querySelector(s), icon=name=>`<svg><use href="#i-${name}"/></svg>`;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=value=>value?value.slice(0,5)+'…'+value.slice(-5):'—';
const address=value=>/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
const money=value=>value==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:value>=10000?'compact':'standard',maximumFractionDigits:value>0&&value<.01?8:2}).format(value);
const count=value=>value==null?'—':value.toLocaleString();
const age=value=>{if(!value)return 'unknown time';const seconds=Math.max(0,Math.floor((Date.now()-Number(value))/1000));return seconds<60?seconds+'s ago':seconds<3600?Math.floor(seconds/60)+'m ago':seconds<86400?Math.floor(seconds/3600)+'h ago':Math.floor(seconds/86400)+'d ago';};
const date=value=>value?new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'Not supplied';
const link=(url,label,cls='')=>`<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
const explorer=(kind,value,label)=>link(`https://solscan.io/${kind}/${encodeURIComponent(value)}`,label||short(value));
const colors=[['#dfcbae','#987750'],['#adc8c6','#638b88'],['#c3cfa6','#718657'],['#b7c795','#5d7950'],['#d3c4a3','#8c7f5a'],['#d8ac94','#a86e52'],['#c6c4d7','#8f85a5']];
let tokens=[],selected=null,activeTab='overview',view='town',plan='studio',toastTimer,buildChoice=null,buildSearchVersion=0,buildTimer,building=false,refreshing=false,signedIn=false,sessionAddress=null,signingIn=false,hasSnapshot=false,townSync=null;
const town=createTown({onSelect:selectToken,onBuild:openBuild,onNotice:notify,onInspect(token,tx){
  selectToken(token,true);
  $('#resident-trade').hidden=false;
  $('#resident-trade').innerHTML=explorer('tx',tx.hash,(tx.buy?'Buy':'Sell')+' · '+(tx.estimatedUsd?'≈ ':'')+money(tx.usd)+' · '+short(tx.wallet))+'<small>Confirmed PumpSwap trade · '+esc(date(tx.time))+'</small>';
}});
let streamState={state:'connecting',connected:0,total:0}, liveTimes=[];
const directory=createDirectory({getTokens:()=>tokens,getSelected:()=>selected,inspect:t=>{setView('town');selectToken(t,true);},notify,esc,money,icon,refreshLabels:()=>town.refresh()});
$('#focus-plot').onclick=()=>{if(selected){town.focus(selected);$('.town-view').scrollIntoView({block:'nearest'});}};
const activity=createActivity({isWatched:directory.has,element:$('#workspace-panel'),getTokens:()=>tokens,onSelect:mint=>{setView('town');selectToken(tokens.find(t=>t.mint===mint),true);},esc,money,age,explorer});
const live=createRelayStream({onStatus:state=>{streamState=state;activity.status(state);updateLiveStatus();renderTransactions();},onTrade:trade=>{
  if(!tokens.some(t=>t.mint===trade.mint)||activity.rows.some(t=>t.id===trade.id))return;
  activity.trade(trade);liveTimes.push({time:Date.now(),buy:trade.buy});
  for(const token of tokens.filter(t=>t.mint===trade.mint)){
    token.tradeData={pool:trade.pool,fetchedAt:Date.now(),source:'Solana',trades:mergeTrades(token.tradeData?.trades||[],[trade],100)};
    token.tradesError=null;
  }
  if(selected?.mint===trade.mint)renderTransactions();
  town.pulse(trade);
}});
function updateLiveStatus(){
  liveTimes=liveTimes.filter(row=>row.time>Date.now()-60000);
  const buys=liveTimes.filter(row=>row.buy).length;
  $('#flow-buys').textContent=streamState.connected?count(buys):'—';
  $('#flow-sells').textContent=streamState.connected?count(liveTimes.length-buys):'—';
  $('#town-activity').textContent=streamState.connected?count(liveTimes.length):'—';
  $('#town-activity').title='Confirmed trades received in the last 60 seconds across '+streamState.connected+' PumpSwap pools';
  const label={live:'LIVE TRADES',connecting:'CONNECTING',reconnecting:'RECONNECTING',limited:'PARTIAL FEED',offline:'FEED OFFLINE'}[streamState.state];
  $('#connection-status').title=streamState.connected+' of '+streamState.total+' tracked PumpSwap pools connected. Open Activity for coverage.';
  $('#connection-status').innerHTML='<i></i>'+label;$('#connection-status').dataset.state=streamState.state;
}
async function refreshDiscovery(){
  try{const state=await api('discovery');$('#discovery-status').textContent=state.paused?'Auto growth · paused':state.healthy?'$30K floor · checked '+age(state.lastCheckedAt):'Auto growth · '+(state.error?'retrying':'starting');$('#discovery-status').title=state.paused?'Automatic additions are paused. Existing buildings and live trades remain available.':'Pump.fun migrations with indexed market cap above $30K. Checks run every minute.'+(state.catchingUp?' Catching up on migration history.':'');}
  catch{$('#discovery-status').textContent='Auto growth · reconnecting';}
}
function notify(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4500);}
async function api(path,options={}){if(!options.method&&(path.startsWith('markets?')||path.startsWith('search?')||/^token\/[^/]+(?:\/(?:trades|candles))?$/.test(path))){try{return await publicRequest(path);}catch{ /* The server can still serve a cached provider response. */ }}const response=await fetch('/api/'+path,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},signal:AbortSignal.timeout(45000)});let data;try{data=await response.json();}catch{throw new Error('The service is temporarily unavailable. Please retry.');}if(!response.ok){const error=new Error(data.error||'Request failed. Please retry.');error.status=response.status;throw error;}return data;}
function addBuilding(data,animate=false){
  const key=data.id?'building-'+data.id:'featured-'+data.mint;
  const existing=tokens.find(t=>t.key===key);if(existing)return existing;
  const i=data.plotIndex;
  const token={...data,key,color:colors[i%colors.length][0],trim:colors[i%colors.length][1],floors:data.plan==='tower'?5:2};
  tokens.push(token);tokens.sort((a,b)=>a.plotIndex-b.plotIndex);town.add(token,tokens.indexOf(token),animate);
  updateCount();
  return token;
}
function updateCount(){
  $('#building-count').innerHTML=count(tokens.length)+'<span> · room to grow</span>';
  const builders=new Set(tokens.filter(t=>t.id&&t.source!=='migration').map(t=>t.builder)).size;
  $('#community-status').textContent=builders?count(builders)+' community '+(builders===1?'builder':'builders')+' · always growing':'Everyone builds. Everyone explores.';
}
function syncTown(){
  if(townSync)return townSync;
  townSync=(async()=>{
    try{
      // Reconcile only after a complete read. A failed page cannot remove a plot.
      let page,cursor=0;
      const rows=new Map(),known=new Set(tokens.map(t=>t.id));
      do{
        page=await api('buildings?cursor='+cursor);
        for(const row of page.buildings)rows.set(row.id,row);
        cursor=page.nextCursor;
      }while(cursor!==null);
      const retired=tokens.filter(t=>known.has(t.id)&&!rows.has(t.id));
      const arrivals=[...rows.values()].filter(r=>!tokens.some(t=>t.id===r.id));
      if(retired.length||arrivals.length||!hasSnapshot){
        for(const token of retired)town.remove(token);
        tokens=tokens.filter(t=>!retired.includes(t));
        for(const row of arrivals)addBuilding(row,hasSnapshot);
        if(retired.includes(selected)){
          notify('$'+selected.symbol+' left the town after falling below $30K.');
          selected=null;
          $('#token-name').textContent='Select a building';
          $('#token-icon').textContent='B';
          $('#token-ticker').textContent='';
          $('#resident-trade').hidden=true;
          const url=new URL(location.href);url.searchParams.delete('plot');history.replaceState(null,'',url);
          town.reset();
        }
        if(!selected && tokens.length && marketsStarted)selectToken(tokens[0]);
        $('.inspector').classList.toggle('vacant',!tokens.length);
        town.layout(tokens,selected);
        updateCount();directory.sync();activity.refresh();
        if(marketsStarted){
          if(!tokens.length)live.update([]);else refreshMarkets();
        }
        hasSnapshot=true;
      }
      $('#save-status').textContent='/ Shared town · synced';
      $('#save-status').title='Community buildings update every 10 seconds. Last synced '+new Date().toLocaleTimeString();
    }catch(e){$('#save-status').textContent='/ Town sync interrupted · retrying';$('#save-status').title=e.message;}
    finally{townSync=null;}
  })();
  return townSync;
}
function errorMarkup(message,retry='details'){return `<div class="data-message source-error">${esc(message)} <button data-retry="${retry}">Retry</button></div>`;}
function metric(label,value,small=''){return `<div class="metric"><span>${label}</span><strong>${value}</strong>${small?`<small>${small}</small>`:''}</div>`;}
function chart(token){const data=token.candles;if(token.candlesError)return errorMarkup(token.candlesError,'candles');if(!data)return '<div class="data-message">Loading hourly prices…</div>';const points=data.points;if(points.length<2)return '<div class="data-message">Not enough hourly price history for this pool.</div>';const min=Math.min(...points.map(p=>p.close)),max=Math.max(...points.map(p=>p.close));const path=points.map((p,i)=>`${i?'L':'M'}${(i/(points.length-1)*280).toFixed(1)},${(68-(p.close-min)/(max-min||1)*60).toFixed(1)}`).join(' ');return `<svg viewBox="0 0 280 78" preserveAspectRatio="none" role="img" aria-label="Hourly token price in US dollars"><path d="${path} L280,78 L0,78 Z" fill="#a3ba7e25"/><path d="${path}" fill="none" stroke="#93aa6c" stroke-width="1.6"/></svg>`;}
function bindChart(token){
  const area=$('.chart-wrap'),svg=area.querySelector('svg'),points=token.candles?.points;
  if(!svg||!points?.length)return;
  const hit=document.createElement('input');
  hit.type='range';hit.min='0';hit.max=points.length-1;hit.value=hit.max;
  hit.setAttribute('aria-label','Hourly closing prices in USD');
  const mark=document.createElement('span'),readout=$('.chart-bottom');
  mark.className='chart-mark';mark.hidden=true;
  const initial=readout.innerHTML;
  function show(index){
    const point=points[index],label=date(point.time)+' · '+money(point.close);
    hit.value=index;hit.setAttribute('aria-valuetext',label);mark.hidden=false;
    mark.style.left=(100*index/(points.length-1))+'%';
    readout.firstElementChild.textContent=date(point.time);
    readout.lastElementChild.textContent=money(point.close);
  }
  function hide(){readout.innerHTML=initial;mark.hidden=true;}
  hit.onfocus=hit.oninput=()=>show(Number(hit.value));
  hit.onblur=hide;
  hit.onpointermove=e=>{if(e.pointerType==='mouse'){
    const rect=hit.getBoundingClientRect();
    show(Math.round(Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width))*(points.length-1)));
  }};
  hit.onpointerleave=()=>{if(document.activeElement!==hit)hide();};
  area.append(mark,hit);
}
function renderInspector(){if(!selected)return;const t=selected,m=t.market,info=t.info;$('#token-freshness').textContent=t.marketError?(m?.fetchedAt?'Last read '+age(m.fetchedAt):'Market data unavailable'):m?.available?'Updated '+age(m.fetchedAt):m?'No indexed pool':'Updating…';
  if(activeTab==='overview'){
    const change=m?.change;const changeText=change==null?'':`<span class="${change<0?'negative':''}">${change>0?'+':''}${change.toFixed(2)}% · 24h</span>`;
    $('#inspector-content').innerHTML=`${t.marketError?errorMarkup(t.marketError,'markets'):''}<div class="metrics">${metric(m?.cap==null&&m?.fdv!=null?'Fully diluted value':'Market cap',money(m?.cap??m?.fdv),changeText)}${metric('24h pool volume',money(m?.volume))}${metric('Holders',count(info?.holders),info?.holdersUpdatedAt?esc(date(info.holdersUpdatedAt)):'')}${metric('Pool trades / 5m',count(m?.trades5m),m?.buys5m!=null&&m?.sells5m!=null?m.buys5m+' buys / '+m.sells5m+' sells':'')}</div><div class="chart-wrap">${chart(t)}</div><div class="chart-bottom"><span>HOURLY USD PRICE</span><span>${t.candles?.points?.length?esc(date(t.candles.points.at(-1).time)):''}</span></div><div class="signal">${icon('activity')}<span>Price ${money(m?.price)} · Liquidity ${money(m?.liquidity)}</span></div><p class="source-note">${m?.pool?link('https://dexscreener.com/solana/'+m.pool,'DEX Screener · '+m.dex):'Market data: DEX Screener'} · ${link('https://www.geckoterminal.com/solana/tokens/'+t.mint,'GeckoTerminal')}<br>Figures and trades cover the selected liquidity pool. ${info?.holders==null?'Holder count is not currently available.':''}</p><button class="copy-mint" id="copy-mint">Copy mint · ${esc(short(t.mint))}</button>`;
    bindChart(t);
  }else if(activeTab==='deployer'){
    if(t.infoError){$('#inspector-content').innerHTML=errorMarkup(t.infoError);return;}
    if(!info){$('#inspector-content').innerHTML='<div class="data-message">Looking up the deployer…</div>';return;}
    const launches=info.launches||[];
    $('#inspector-content').innerHTML=`<span class="detail-label">Indexed deployer</span><div class="detail-value">${info.creator?explorer('account',info.creator,info.creator):'Deployer not indexed'}</div><div class="metrics">${metric('Indexed launches',info.historyAvailable?count(launches.length):'—')}${metric('Creator holding',info.creatorHolding==null?'—':info.creatorHolding.toFixed(2)+'%')}</div><div class="section-title" style="margin-top:22px"><h3>Deployment history</h3><span>RUGCHECK INDEX</span></div>${!info.historyAvailable?'<p class="data-message">Launch history is currently unavailable.</p>':!launches.length?'<p class="data-message">No launches returned by the index.</p>':launches.slice(0,20).map(l=>`<div class="history-item"><span>◇</span><div><strong>${link('https://pump.fun/coin/'+l.mint,l.mint===t.mint?'$'+t.symbol:short(l.mint))}</strong><small>${esc(date(l.createdAt))}</small></div></div>`).join('')}<p class="source-note">${launches.length>20?`Showing 20 of ${launches.length} indexed launches. `:''}History is limited to the provider’s index. ${link('https://rugcheck.xyz/tokens/'+t.mint,'Rugcheck')}<br>Creator and holding: ${esc(info.metadataSource)}, retrieved ${esc(date(info.fetchedAt))}.<br>Mint authority: ${esc(info.mintAuthority??'unknown')} · Freeze authority: ${esc(info.freezeAuthority??'unknown')}</p>`;
  }else{
    const f=t.funding;
    if(t.fundingError){$('#inspector-content').innerHTML=errorMarkup(t.fundingError,'funding');return;}
    if(!f){$('#inspector-content').innerHTML='<div class="data-message">Reading recent deployer transactions…</div>';return;}
    $('#inspector-content').innerHTML=`<span class="detail-label">Recent incoming SOL · deployer wallet</span><div class="detail-value">${explorer('account',f.creator,f.creator)}</div>${f.transfers.length?f.transfers.map(tx=>`<div class="funding-node"><b>↓</b><div><strong>${tx.sol.toLocaleString(undefined,{maximumFractionDigits:9})} SOL from ${explorer('account',tx.source)}</strong><small>${explorer('tx',tx.hash,date(tx.time))}</small></div></div>`).join(''):'<p class="data-message">No incoming SOL transfers found in the transactions scanned.</p>'}<p class="source-note">Scanned ${f.scanned} recent transactions${f.unavailable?`; ${f.unavailable} could not be read`:''}. Oldest signature: ${esc(date(f.oldest))}. Retrieved ${esc(date(f.fetchedAt))}.<br>Native SOL transfers only. This recent window does not establish the original funding source.</p>`;
  }
}
function renderTransactions(){if(!selected)return;const t=selected;$('#trade-freshness').textContent=streamState.pools?.includes(t.market?.pool)?'SOLANA · LIVE':t.tradeData?'UPDATED '+age(t.tradeData.fetchedAt).toUpperCase():'POOL TRADES';$('#tx-list').innerHTML=t.tradesError&&!t.tradeData?errorMarkup(t.tradesError,'trades'):!t.tradeData?'<p class="data-message">Loading pool trades…</p>':!t.tradeData.trades.length?'<p class="data-message">No recent trades returned for this pool.</p>':t.tradeData.trades.slice(0,3).map(tx=>`<div class="tx-row"><span class="tx-symbol ${tx.buy?'':'sell'}">${tx.buy?'↙':'↗'}</span><div><strong>${explorer('tx',tx.hash,tx.buy?'Buy':'Sell')}</strong><small>${explorer('account',tx.wallet)}</small></div><div><span class="tx-amount ${tx.buy?'':'sell'}">${tx.estimatedUsd?'≈ ':''}${money(tx.usd)}</span><small>${age(tx.time)}</small></div></div>`).join('');}
async function loadDetail(token,kind,force=false){const fields={info:['info','infoError',300000],trades:['tradeData','tradesError',25000],candles:['candles','candlesError',120000],funding:['funding','fundingError',180000]};const [field,error,ttl]=fields[kind];if(token[kind+'Pending']||(!force&&token[field]&&Date.now()-token[field].fetchedAt<ttl))return;token[kind+'Pending']=true;token[error]=null;try{const data=await api('token/'+token.mint+(kind==='info'?'':'/'+kind));if(!tokens.includes(token))return;if(kind==='trades'){data.trades=mergeTrades(token.tradeData?.trades||[],data.trades,100);activity.history(data.trades);}token[field]=data;}catch(e){token[error]=e.message;}finally{token[kind+'Pending']=false;if(selected===token){if(kind!=='trades')renderInspector();renderTransactions();}if(view==='activity')activity.refresh();}}
let selectedFromClick=false;
function selectToken(token,focus=false){if(focus)selectedFromClick=true;if(!token||!tokens.includes(token))return;
  $('.inspector').classList.remove('vacant');$('#resident-trade').hidden=true;
  selected=token;$('#token-name').textContent=token.name;$('#token-ticker').textContent='$'+token.symbol;$('#token-icon').innerHTML='<img src="/architecture/'+styleOf(token)+'.png" alt="">';directory.sync();$('#plot-id').textContent='PLOT '+String(token.plot).padStart(3,'0');document.querySelectorAll('.building-label[data-token]').forEach(el=>{const active=el.dataset.token===token.key;el.classList.toggle('selected',active);el.setAttribute('aria-pressed',String(active));});$('#building-contributor').textContent=token.source==='migration'?'Auto-added at '+money(token.admissionCap)+' MC · migrated '+date(token.migratedAt):token.id?'Built by '+token.builder+' · '+date(token.createdAt):'Founders’ building · BLOCKYARD';if(focus){const url=new URL(location.href);url.searchParams.set('plot',token.plot);history.replaceState(null,'',url);$('.inspector').scrollTop=0;}
  town.focus(token,focus);renderInspector();renderTransactions();loadDetail(token,'info');loadDetail(token,'trades');loadDetail(token,'candles');if(activeTab==='funding')loadDetail(token,'funding');if(focus&&innerWidth<761&&view==='town')$('.inspector').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});}
async function refreshMarkets(){
  if(refreshing||!tokens.length)return;refreshing=true;
  const mints=[...new Set(tokens.map(t=>t.mint))];
  for(let i=0;i<mints.length;i+=30){
    const batch=mints.slice(i,i+30),batchTokens=tokens.filter(t=>batch.includes(t.mint));
    try{const data=await api('markets?mints='+batch.join(','));for(const m of data.markets)for(const token of batchTokens.filter(t=>t.mint===m.mint)){token.market=m;token.marketError=null;}}
    catch(e){batchTokens.forEach(t=>t.marketError=e.message);}
  }
  refreshing=false;
  const pools=[...new Map(tokens.map(t=>[t.mint,t])).values()];
  live.update(pools.map(t=>t.market).filter(Boolean));updateLiveStatus();town.refresh();directory.render();renderInspector();if(view==='activity')loadBusyPools();
}
let marketsStarted=false;
async function initialize(){
  try{
    const data=await api('town');applySession(data);
    await syncTown();
    const requested=Number(new URL(location.href).searchParams.get('plot'));
    const destination=tokens.find(t=>t.plot===requested);
    if(destination)selectToken(destination,true);else{
      if(requested)notify('This plot is no longer active. Showing the shared town.');
      if(!selected)selectToken(tokens[0]);
    }
    if(!destination&&!selectedFromClick)town.reset();
    live.start();refreshDiscovery();marketsStarted=true;refreshMarkets();
  }catch(e){
    $('#save-status').textContent='/ Could not load the town';notify(e.message);
    const retry=document.createElement('button');retry.className='text-button';retry.textContent='Retry loading the town';retry.onclick=()=>{retry.remove();initialize();};$('.inspector').appendChild(retry);
  }
}
$('#build-token').addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();$('#build-dialog').close();}
});
function openBuild(){buildChoice=null;buildSearchVersion++;$('#build-token').value='';$('#build-search-results').replaceChildren();$('#build-token-preview').hidden=true;$('#build-error').textContent='';if(!$('#build-dialog').open)$('#build-dialog').showModal();$('#build-token').focus();}
function choosePlan(value){plan=value;document.querySelectorAll('[data-plan]').forEach(b=>{b.classList.toggle('selected',b.dataset.plan===plan);b.setAttribute('aria-pressed',String(b.dataset.plan===plan));});$('.blueprint-label').textContent=plan==='studio'?'FIG. 01 / THE STUDIO':'FIG. 02 / THE WATCHTOWER';$('.plan-render').src='/architecture/'+plan+'.png';}
async function checkMint(mint,version=++buildSearchVersion){$('#build-error').textContent='';$('#build-token-preview').hidden=false;$('#build-token-preview').textContent='Checking token and launchpad…';buildChoice=null;try{const known=tokens.find(t=>t.mint===mint);
const [info,quotes]=await Promise.all([known?{...known,pump:true}:api('token/'+mint),api('markets?mints='+mint)]);
const market=quotes.markets[0];
if(market?.dex!=='pumpswap'||!(market.cap>30000))throw new Error('Choose an indexed PumpSwap market above $30,000.');if(version!==buildSearchVersion)return;if(!info.pump)throw new Error('This token is not currently indexed as a Pump.fun launch.');buildChoice=info;$('#build-token-preview').innerHTML=`<strong>${esc(info.name)} · $${esc(info.symbol)} · ${money(market.cap)} MC</strong><small>${esc(mint)}</small><small>${link('https://pump.fun/coin/'+mint,'View on pump.fun')}</small>`;$('#build-search-results').replaceChildren();}catch(e){if(version!==buildSearchVersion)return;$('#build-token-preview').hidden=true;$('#build-error').textContent=e.message;}}
$('#build-token').oninput=()=>{clearTimeout(buildTimer);buildChoice=null;$('#build-token-preview').hidden=true;$('#build-error').textContent='';const query=$('#build-token').value.trim(),version=++buildSearchVersion;$('#build-search-results').replaceChildren();if(query.length<2)return;buildTimer=setTimeout(async()=>{if(address(query)){checkMint(query,version);return;}$('#build-search-results').textContent='Searching Pump.fun markets…';try{const data=await api('search?q='+encodeURIComponent(query));if(version!==buildSearchVersion)return;$('#build-search-results').replaceChildren();if(!data.tokens.length)$('#build-search-results').textContent='No indexed matches. Try pasting the exact mint.';for(const token of data.tokens){const button=document.createElement('button');button.type='button';button.innerHTML=`${esc(token.name)} · $${esc(token.symbol)}<small>${esc(short(token.mint))} · ${money(token.volume)} 24h volume</small>`;button.onclick=()=>{$('#build-token').value=token.mint;checkMint(token.mint);};$('#build-search-results').appendChild(button);}}catch(e){if(version===buildSearchVersion)$('#build-search-results').textContent=e.message;}},450);};
$('#build-form').onsubmit=async e=>{e.preventDefault();if(building)return;$('#build-error').textContent='';if(!buildChoice){const mint=$('#build-token').value.trim();if(address(mint))await checkMint(mint);if(!buildChoice){$('#build-error').textContent||='Choose a search result or paste a verified Pump.fun mint.';return;}}building=true;const button=$('.build-submit');button.disabled=true;button.textContent='Adding to the shared town…';try{const data=await api('buildings',{method:'POST',body:JSON.stringify({mint:buildChoice.mint,plan})});const token=addBuilding(data.building,true);town.layout(tokens,selected);$('#build-dialog').close();setView('town');selectToken(token,true);syncTown();refreshMarkets();notify(data.existing?'You already contributed this token. Taking you to your building.':'Building added to the shared town. Everyone can explore it.');}catch(e){if(e.status===401)applySession({signedIn:false});$('#build-error').textContent=e.message;}finally{building=false;button.disabled=false;button.innerHTML='Construct building'+icon('arrow');}};
document.querySelectorAll('[data-build]').forEach(b=>b.onclick=openBuild);document.querySelectorAll('[data-plan]').forEach(b=>b.onclick=()=>choosePlan(b.dataset.plan));choosePlan('studio');
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}));$('#how-it-works').onclick=()=>$('#info-dialog').showModal();
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;document.querySelectorAll('[data-tab]').forEach(el=>el.setAttribute('aria-selected',String(el===b)));renderInspector();if(selected)loadDetail(selected,activeTab==='funding'?'funding':'info');});
$('.tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...document.querySelectorAll('[data-tab]')],index=tabs.indexOf(document.activeElement);const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].focus();tabs[next].click();});
$('#next-token').onclick=()=>selectToken(tokens[(tokens.indexOf(selected)+1)%tokens.length],true);
$('#token-search').oninput=()=>{const raw=$('#token-search').value.trim().replace(/^\$/,'');const q=raw.toLowerCase();$('#search-results').replaceChildren();$('#search-results').hidden=!q;if(!q)return;const found=tokens.filter(t=>(t.name+' '+t.symbol+' '+t.mint+' plot '+t.plot+' '+t.builder).toLowerCase().includes(q));for(const token of found){const b=document.createElement('button');b.textContent=`${token.symbol} · Plot ${token.plot} · ${token.builder}`;b.onclick=()=>{selectToken(token,true);$('#search-results').hidden=true;$('#token-search').value='';$('#watch').focus({preventScroll:true});};$('#search-results').appendChild(b);}if(!found.length){const b=document.createElement('button');b.textContent='Find a new token to build →';b.onclick=()=>{openBuild();$('#build-token').value=raw;$('#build-token').dispatchEvent(new Event('input'));};$('#search-results').appendChild(b);}};
$('.inspector').addEventListener('keydown',e=>{
  const input=$('#token-search'),box=$('#search-results');
  if(box.hidden||!(e.target===input||box.contains(e.target)))return;
  const items=[...box.querySelectorAll('button')],index=items.indexOf(e.target);
  if(e.key==='Escape'){box.hidden=true;input.focus();}
  if(e.key==='Enter'&&e.target===input){e.preventDefault();items[0]?.click();}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[index<0?(e.key==='ArrowDown'?0:items.length-1):(index+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}
});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)&&!document.querySelector('dialog[open]')){e.preventDefault();setView('town');$('#token-search').focus();}});
document.addEventListener('click',async e=>{const retry=e.target.closest('[data-retry]');if(retry&&selected){const kind=retry.dataset.retry;if(kind==='markets')refreshMarkets();else loadDetail(selected,kind==='details'?'info':kind,true);}if(e.target.closest('#copy-mint')&&selected){try{await navigator.clipboard.writeText(selected.mint);notify('Mint address copied.');}catch{notify('Clipboard unavailable. The mint is also on the linked token page.');}}});
function renderActivity(){activity.mount();}
function loadBusyPools(){
  const ranked=[...new Map(tokens.filter(t=>t.market?.available&&!t.marketError).map(t=>[t.mint,t])).values()]
    .sort((a,b)=>(b.market.trades5m??0)-(a.market.trades5m??0)||(b.market.volume??0)-(a.market.volume??0));
  for(const t of ranked.slice(0,3))loadDetail(t,'trades');
}
function renderBlueprints(){$('#workspace-panel').innerHTML=`<div class="panel-heading"><div><span class="eyebrow">THE ARCHITECT’S DESK</span><h1>Great things start small.</h1><p>Choose a home for your token’s story. Every new building makes room for the next.</p></div></div><div class="blueprint-cards">${[['studio','Studio','cube','A modest home for markets, deployer history, recent funding, and trades.'],['tower','Watchtower','layers','A taller landmark with the same token intelligence and a little more skyline.']].map(([id,name,ico,desc])=>`<article class="blueprint-card"><div class="drawing"><img src="/architecture/${id}.png" alt="${name} building"></div><h2>The ${name}</h2><p>${desc}</p><small>FREE TO CONSTRUCT · NO PLOT LIMIT</small><button class="primary" data-blueprint="${id}">Build a ${name.toLowerCase()} ${icon('arrow')}</button></article>`).join('')}</div>`;document.querySelectorAll('[data-blueprint]').forEach(b=>b.onclick=()=>{choosePlan(b.dataset.blueprint);openBuild();});}
function setView(next){view=next;document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-current',b.dataset.view===view?'page':'false');});$('#workspace-panel').hidden=view==='town';town.setVisible(view==='town');$('.town-view').inert=view!=='town';$('.inspector').inert=view!=='town';
  $('#workspace-panel').replaceChildren();$('#workspace-panel').scrollTop=0;
  if(view==='activity'){renderActivity();loadBusyPools();}if(view==='blueprints')renderBlueprints();if(view==='watchlist')directory.mount();}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));$('#all-activity').onclick=()=>setView('activity');
function walletProvider(){return window.phantom?.solana||window.solflare;}
function applySession(data){
  signedIn=!!data.signedIn;sessionAddress=data.walletAddress||null;
  $('#wallet span').textContent=signedIn?short(sessionAddress):'Connect wallet';
  $('#build-account-note').textContent=signedIn?'Visible to everyone. You contribute as '+data.builder+'.':'Sign a wallet message to contribute. No payment or transaction. Every building is visible to everyone.';
  $('#build-sign-in').hidden=signedIn;$('.build-submit').hidden=!signedIn;
  $('#wallet-connect').hidden=signedIn;$('#wallet-disconnect').hidden=!signedIn;
}
async function showWallet(){
  if(!$('#wallet-dialog').open)$('#wallet-dialog').showModal();
  if(!sessionAddress){$('#wallet-details').textContent='Connect Phantom or Solflare and approve a sign-in message. Construction is free; no funds are requested.';return;}
  const address=sessionAddress;
  $('#wallet-details').innerHTML=explorer('account',address,address)+'<p>Signed in. Loading SOL balance…</p>';
  try{const data=await api('wallet?address='+address);if(sessionAddress===address)$('#wallet-details').innerHTML=explorer('account',address,address)+`<p>Signed in · ${(data.lamports/1e9).toLocaleString(undefined,{maximumFractionDigits:5})} SOL</p>`;}
  catch(e){if(sessionAddress===address)$('#wallet-details').textContent='Signed in as '+short(address)+'. '+e.message;}
}
async function signInWallet(){
  if(signingIn)return;const provider=walletProvider();
  if(!provider?.signMessage){await showWallet();$('#wallet-details').innerHTML='Install or open '+link('https://phantom.com/','Phantom')+' or '+link('https://solflare.com/','Solflare')+' to sign in. You can explore the whole town without a wallet.';return;}
  signingIn=true;$('#wallet-connect').disabled=true;$('#build-sign-in').disabled=true;
  try{
    await provider.connect();const address=provider.publicKey?.toString();if(!address)throw new Error('The wallet did not supply an address.');
    const challenge=await api('auth/challenge',{method:'POST',body:JSON.stringify({address})});
    const signed=await provider.signMessage(new TextEncoder().encode(challenge.message));
    if(provider.publicKey?.toString()!==address)throw new Error('The wallet account changed. Please sign in again.');
    const bytes=signed.signature||signed,signature=btoa(String.fromCharCode(...bytes));
    await api('auth/verify',{method:'POST',body:JSON.stringify({signature})});
    applySession(await api('town'));$('#build-error').textContent='';
    if($('#wallet-dialog').open)$('#wallet-dialog').close();notify('Wallet verified. You can now contribute to the shared town.');
  }catch(e){const message=e.code===4001?'Sign-in cancelled.':e.message||'Wallet sign-in failed. Please retry.';$('#wallet-details').textContent=message;$('#build-error').textContent=message;notify(message);}
  finally{signingIn=false;$('#wallet-connect').disabled=false;$('#build-sign-in').disabled=false;}
}
async function signOutWallet(){
  try{await api('auth/logout',{method:'POST'});applySession({signedIn:false});$('#wallet-details').textContent='Signed out. Your buildings remain in the shared town.';}
  catch(e){notify('Could not sign out. '+e.message);return;}
}
$('#wallet').onclick=showWallet;$('#wallet-connect').onclick=signInWallet;$('#build-sign-in').onclick=signInWallet;
$('#wallet-disconnect').onclick=async()=>{await signOutWallet();if(!signedIn)await walletProvider()?.disconnect();};
walletProvider()?.on('accountChanged',key=>{if(!signingIn&&signedIn&&key?.toString()!==sessionAddress)signOutWallet();});
walletProvider()?.on('disconnect',()=>{if(!signingIn&&signedIn)signOutWallet();});
setInterval(()=>{if(!document.hidden)syncTown();},10000);
setInterval(()=>{if(document.hidden)return;refreshMarkets();if(selected)loadDetail(selected,'trades',true);if(selected){loadDetail(selected,'candles');loadDetail(selected,'info');}},30000);
setInterval(()=>{if(!document.hidden)refreshDiscovery();},60000);
setInterval(()=>{if(!document.hidden){activity.tick();updateLiveStatus();}},1000);
document.addEventListener('visibilitychange',()=>{if(document.hidden){live.stop();return;}live.start();syncTown();refreshMarkets();refreshDiscovery();if(selected)loadDetail(selected,'trades',true);});
initialize();
