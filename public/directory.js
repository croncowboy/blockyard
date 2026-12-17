import {styleOf} from './architecture.js';
const storageKey='blockyard:watchlist:v1';
const $=s=>document.querySelector(s);
export function createDirectory({getTokens,getSelected,inspect,notify,esc,money,icon,refreshLabels}){
  let saved=new Set(),sort='trades5m',onlySaved=true;
  function restore(){
    try{
      const list=JSON.parse(localStorage.getItem(storageKey)||'[]');
      if(Array.isArray(list))saved=new Set(list.filter(v=>typeof v==='string'));
    }catch{/* Use memory when site storage is disabled. */}
  }
  restore();
  function sync(){
    const t=getSelected();
    if(t){
      const on=saved.has(t.mint);
      $('#watch').setAttribute('aria-pressed',String(on));
      $('#watch').innerHTML=icon('star')+(on?'Watching':'Watch');
    }
    $('#watch-count').textContent=saved.size||'';
    for(const t of getTokens()){
      const label=document.querySelector('[data-token="'+t.key+'"]');
      label?.classList.toggle('watched',saved.has(t.mint));
    }
    refreshLabels();
    render();
  }
  window.addEventListener('storage',e=>{if(e.key===storageKey||!e.key){restore();sync();}});
  function toggle(t){
    if(!t)return;
    if(saved.has(t.mint))saved.delete(t.mint);else saved.add(t.mint);
    try{localStorage.setItem(storageKey,JSON.stringify([...saved]));}
    catch{notify('Site storage is disabled. Watchlist changes will last until you reload.');}
    sync();
  }
  $('#watch').onclick=()=>toggle(getSelected());
  $('#share-plot').onclick=async()=>{
    const token=getSelected();if(!token)return;
    const url=new URL('/',location.origin);url.searchParams.set('plot',token.plot);
    try{await navigator.clipboard.writeText(url.href);notify('Link copied for plot '+token.plot+'.');}
    catch{window.prompt('Copy this building link',url.href);}
  };
  function render(){
    const body=$('#directory-body');
    if(!body)return;
    const q=$('#directory-search').value.trim().toLowerCase().replace(/^\$/,'');
    const list=getTokens().filter(t=>(!onlySaved||saved.has(t.mint))&&[t.name,t.symbol,t.mint,'plot '+t.plot,t.builder].join(' ').toLowerCase().includes(q));
    body.closest('table').dataset.sort=sort;
    const value=t=>t.marketError?-Infinity:t.market?.[sort]??-Infinity;
    list.sort((a,b)=>sort==='plot'?a.plot-b.plot:value(b)-value(a)||a.plot-b.plot);
    $('#directory-summary').textContent=list.length+' '+(list.length===1?'building':'buildings');
    const focused=body.contains(document.activeElement)?document.activeElement.dataset.focus:null;
    body.innerHTML=list.map(t=>{
      const m=t.marketError?null:t.market,on=saved.has(t.mint);
      const change=m?.change, flow=m?.buys5m!=null&&m?.sells5m!=null;
      return `<tr><td><button data-open="${t.plot}" data-focus="open-${t.plot}"><img src="/architecture/${styleOf(t)}.png" alt=""><span><b>$${esc(t.symbol)}</b><small>Plot ${t.plot} · ${esc(t.name)}</small></span></button></td>
        <td>${money(m?.cap)}</td><td class="${change<0?'negative':''}">${change==null?'—':(change>0?'+':'')+change.toFixed(2)+'%'}</td>
        <td>${money(m?.volume)}</td><td>${money(m?.liquidity)}</td>
        <td>${flow?`<span class="buy">${m.buys5m} buys</span> / <span class="sell">${m.sells5m} sells</span>`:'—'}</td>
        <td><button data-save="${t.plot}" data-focus="save-${t.plot}" aria-label="Watch ${esc(t.symbol)}" aria-pressed="${on}">${icon('star')}</button></td></tr>`;
    }).join('');
    if(focused)(body.querySelector('[data-focus="'+focused+'"]')||body.querySelector('[data-save]')||$('#dir-all')).focus({preventScroll:true});
    $('#directory-empty').hidden=!!list.length;
    $('#directory-empty').textContent=onlySaved&&!saved.size?'Choose All buildings and star a token to follow it here.':'No buildings match your search.';
  }
  function mount(){
    onlySaved=saved.size>0;
    $('#workspace-panel').innerHTML=`<div class="panel-heading"><div><h1>Watchlist</h1><p>Compare the town’s markets. Stars are saved in this browser.</p></div></div>
      <div class="directory-controls"><div><button id="dir-all">All buildings</button><button id="dir-saved">Watching</button></div>
      <input id="directory-search" type="search" placeholder="Token, mint, plot or builder" aria-label="Filter buildings">
      <label>Sort by <select id="directory-sort"><option value="trades5m">Trades in 5m</option><option value="volume">24h volume</option><option value="cap">Market cap</option><option value="change">24h change</option><option value="liquidity">Liquidity</option><option value="plot">Plot number</option></select></label></div>
      <div class="directory-scroll"><table class="directory"><thead><tr><th>Building</th><th>Market cap</th><th>24h change</th><th>24h volume</th><th>Liquidity</th><th>Last 5 min</th><th>Watch</th></tr></thead><tbody id="directory-body"></tbody></table></div>
      <p id="directory-empty" role="status"></p><p class="source-note"><span id="directory-summary"></span>. Each row represents a plot. Buildings for the same mint share a market and watch status. DEX Screener updates every 30 seconds while visible.</p>`;
    function filter(savedOnly){
      onlySaved=savedOnly;
      $('#dir-saved').setAttribute('aria-pressed',String(onlySaved));
      $('#dir-all').setAttribute('aria-pressed',String(!onlySaved));render();
    }
    $('#dir-all').onclick=()=>filter(false);
    $('#dir-saved').onclick=()=>filter(true);
    $('#directory-sort').value=sort;
    $('#directory-sort').onchange=e=>{sort=e.target.value;render();};
    $('#directory-search').oninput=render;
    $('#directory-body').onclick=e=>{
      const button=e.target.closest('button');if(!button)return;
      const t=getTokens().find(t=>t.plot===Number(button.dataset.open||button.dataset.save));
      if(button.dataset.save)toggle(t);else inspect(t);
    };
    filter(onlySaved);
  }
  return {mount,sync,render,has:mint=>saved.has(mint)};
}
