import {mergeTrades} from './live.js';

export function createActivity({isWatched=()=>false,element,getTokens,onSelect,esc,money,age,explorer}) {
  let rows=[], shown=[], filter='', side='', minimum=0, paused=false, state={state:'connecting',connected:0,total:0}, pending=0,drawTimer;
  const schedule=()=>{if(!drawTimer)drawTimer=setTimeout(()=>{drawTimer=null;draw();},100);};
  const mounted=()=>!!element.querySelector('#activity-body');
  const matches=t=>(!filter||(filter==='saved'?isWatched(t.mint):t.mint===filter))
    &&(!side||(side==='buy')===t.buy)&&(!minimum||t.usd!=null&&t.usd>=minimum);
  const filtered=()=>rows.filter(matches).slice(0,150);
  function updateStatus(){
    if(!mounted())return;
    const badge=element.querySelector('#feed-status');
    const labels={live:'Live on Solana',connecting:'Connecting to Solana',reconnecting:'Reconnecting',limited:'Partial coverage',offline:'Stream offline'};
    badge.textContent=paused?'Feed paused':labels[state.state]||'Connecting';
    badge.dataset.state=paused?'paused':state.state;
    element.querySelector('#feed-coverage').textContent=state.connected+' / '+state.total+' PumpSwap pools connected';
    element.querySelector('#pause-activity').textContent=paused?'Resume'+(pending?' · '+pending+' new':''):'Pause feed';
  }
  function options(){
    if(!mounted())return;
    const select=element.querySelector('#activity-token'), tokens=[...new Map(getTokens().map(t=>[t.mint,t])).values()];
    const key=tokens.map(t=>t.mint).join(',');
    if(select.dataset.mints===key)return;
    select.dataset.mints=key;
    if(filter!=='saved'&&!tokens.some(t=>t.mint===filter))filter='';
    select.innerHTML='<option value="">Whole town</option><option value="saved">Watchlist</option>'+tokens.sort((a,b)=>a.symbol.localeCompare(b.symbol)).map(t=>`<option value="${esc(t.mint)}">$${esc(t.symbol)} · ${esc(t.name)}</option>`).join('');
    select.value=filter;
  }
  function draw(){
    if(!mounted())return;
    options();updateStatus();
    const trades=paused?shown:filtered();
    if(!paused)shown=trades;
    const body=element.querySelector('#activity-body'), existing=new Map([...body.children].map(el=>[el.dataset.id,el]));
    const wanted=new Set(trades.map(t=>t.id));
    for(const [id,el] of existing)if(!wanted.has(id))el.remove();
    let previous=null;
    for(const tx of trades){
      let row=existing.get(tx.id);
      if(!row){
        row=document.createElement('tr');row.dataset.id=tx.id;row.className=tx.live?'arriving-trade':'';
        const token=getTokens().find(t=>t.mint===tx.mint);
        row.innerHTML=`<td><button class="activity-token-link" data-mint="${esc(tx.mint)}">$${esc(token?.symbol||tx.mint.slice(0,5))}</button></td><td class="${tx.buy?'buy':'sell'}">${explorer('tx',tx.hash,tx.buy?'↙ Buy':'↗ Sell')}</td><td>${tx.estimatedUsd?'≈ ':''}${money(tx.usd)}${tx.quoteAmount!==null&&tx.quoteAmount!==undefined?`<small>${tx.quoteAmount.toLocaleString(undefined,{maximumFractionDigits:5})} ${esc(tx.quoteSymbol||'')}</small>`:''}</td><td>${explorer('account',tx.wallet)}</td><td data-time="${tx.time}" title="${esc(new Date(tx.time).toLocaleString())}">${age(tx.time)}</td>`;
      }
      const anchor=previous?previous.nextSibling:body.firstChild;
      if(row!==anchor)body.insertBefore(row,anchor);
      previous=row;
    }
    element.querySelector('#activity-empty').hidden=trades.length>0;
    element.querySelector('#activity-empty').textContent=filter||side||minimum?'No matching trades yet. Adjust your filters or wait for the next trade.':state.state==='live'?'Listening for the next confirmed trade…':'Connecting to the trade stream. Recent indexed trades appear as they load.';
  }
  return {
    mount(){
      element.innerHTML=`<div class="panel-heading"><div><h1>Life on the block.</h1><p>Follow buys and sells across the shared town as they confirm on Solana.</p></div><button class="primary" id="pause-activity">Pause feed</button></div><div class="activity-toolbar"><label>Follow <select id="activity-token" aria-label="Filter activity by token"><option value="">Whole town</option><option value="saved">Watchlist</option></select></label><label>Side <select id="activity-side"><option value="">All trades</option><option value="buy">Buys</option><option value="sell">Sells</option></select></label><label>Min. USD <input type="number" id="activity-min" min="0" step="any" placeholder="Any"></label><span class="feed-status" id="feed-status" role="status"></span><span id="feed-coverage"></span></div><div class="activity-scroll"><table class="activity-table"><thead><tr><th>TOKEN</th><th>EVENT</th><th>VALUE (USD)</th><th>WALLET</th><th>WHEN</th></tr></thead><tbody id="activity-body"></tbody></table></div><p class="data-message" id="activity-empty"></p><p class="source-note">Confirmed PumpSwap events stream directly from Solana. Recent trades come from GeckoTerminal for inspected pools and up to three active pools.<br>≈ USD values use the latest available quote price. Click a transaction to verify it onchain. Showing the latest 150 matching trades received in this visit.</p>`;
      const tokenSelect=element.querySelector('#activity-token'),sideSelect=element.querySelector('#activity-side'),amount=element.querySelector('#activity-min');
      sideSelect.value=side;amount.value=minimum||'';
      tokenSelect.onchange=sideSelect.onchange=amount.oninput=()=>{
        filter=tokenSelect.value;side=sideSelect.value;minimum=Math.max(0,Number(amount.value)||0);
        pending=0;shown=filtered();draw();
      };
      element.querySelector('#pause-activity').onclick=()=>{paused=!paused;if(!paused)pending=0;draw();};
      element.querySelector('#activity-body').onclick=e=>{const button=e.target.closest('[data-mint]');if(button)onSelect(button.dataset.mint);};
      draw();
    },
    history(trades){rows=mergeTrades(rows,trades);schedule();},
    trade(trade){const known=rows.some(t=>t.id===trade.id);rows=mergeTrades(rows,[trade]);if(paused&&!known&&matches(trade))pending++;schedule();},
    status(value){state=value;updateStatus();},
    refresh(){
      const active=new Set(getTokens().map(t=>t.mint));
      rows=rows.filter(t=>active.has(t.mint));shown=shown.filter(t=>active.has(t.mint));draw();
    },
    tick(){if(mounted())for(const el of element.querySelectorAll('[data-time]'))el.textContent=age(Number(el.dataset.time));},
    get rows(){return rows;}
  };
}
