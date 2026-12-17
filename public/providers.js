import { featured } from './featured.js';

export const isAddress = value => typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
export const number = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const cache = new Map();
export async function cached(key, seconds, fn) {
  const entry = cache.get(key);
  if (entry && entry.expires > Date.now()) return entry.promise;
  if (cache.size > 600) cache.delete(cache.keys().next().value);
  const promise = fn().catch(error => { const failed=cache.get(key); if(failed)failed.expires=Date.now()+15000; throw error; });
  cache.set(key, {promise, expires: Date.now() + seconds * 1000});
  return promise;
}
export async function json(url, options = {}) {
  // Public GET responses are shared across Worker instances to conserve provider quotas.
  const shared = !options.method ? globalThis.caches?.default : null;
  const cacheKey = new Request(url);
  let response = shared ? await shared.match(cacheKey).catch(()=>null) : null;
  if (!response) {
    response = await fetch(url, {headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(12000), ...options});
    if (response.ok && shared) {
      const copy = new Response(response.clone().body, response);
      copy.headers.set('Cache-Control','public, max-age=25');
      await shared.put(cacheKey,copy).catch(()=>{});
    }
  }
  if (!response.ok) throw new Error(`Data provider unavailable (${response.status}). Please try again shortly.`);
  return response.json();
}
const gecko = path => json('https://api.geckoterminal.com/api/v2/networks/solana/' + path);
export function normalizeMarket(pairs, mint, fetchedAt = Date.now()) {
  const pair = pairs.filter(p => p.chainId === 'solana' && p.baseToken?.address === mint)
    .sort((a,b) => (number(b.liquidity?.usd) || 0) - (number(a.liquidity?.usd) || 0) || (number(b.volume?.h24) || 0) - (number(a.volume?.h24) || 0))[0];
  if (!pair) return {mint, available: false, fetchedAt};
  const buys = number(pair.txns?.m5?.buys), sells = number(pair.txns?.m5?.sells);
  return {mint, available: true, name: pair.baseToken.name, symbol: pair.baseToken.symbol, pool: pair.pairAddress,
    dex: pair.dexId, cap: number(pair.marketCap), fdv: number(pair.fdv), price: number(pair.priceUsd),
    quoteMint: pair.quoteToken?.address || null, quoteSymbol: pair.quoteToken?.symbol || null,
    quoteUsd: number(pair.priceNative) > 0 && number(pair.priceUsd) !== null ? Number(pair.priceUsd) / Number(pair.priceNative) : null,
    volume: number(pair.volume?.h24), change: number(pair.priceChange?.h24), liquidity: number(pair.liquidity?.usd),
    trades5m: buys === null || sells === null ? null : buys + sells, buys5m: buys, sells5m: sells,
    poolCreatedAt: number(pair.pairCreatedAt), fetchedAt, source: 'DEX Screener'};
}
export async function markets(mints) {
  const unique = [...new Set(mints)].sort();
  return cached('markets:' + unique.join(','), 25, async () => {
    const pairs = await json('https://api.dexscreener.com/tokens/v1/solana/' + unique.join(','));
    if (!Array.isArray(pairs)) throw new Error('Market data is temporarily unavailable.');
    return unique.map(mint => normalizeMarket(pairs, mint));
  });
}
export async function tokenInfo(mint) {
  return cached('info:' + mint, 300, async () => {
    const [g, r] = await Promise.allSettled([gecko(`tokens/${mint}/info`), json(`https://api.rugcheck.xyz/v1/tokens/${mint}/report`)]);
    const info = g.status === 'fulfilled' ? g.value.data?.attributes : null;
    const report = r.status === 'fulfilled' ? r.value : null;
    if (!info && !report) throw new Error('Token details are unavailable. Please try again shortly.');
    const known = featured.find(t => t.mint === mint);
    const pump = !!known || info?.gt_category_ids?.includes('pump-fun') || report?.launchpad?.platform === 'pump_fun';
    const creator = isAddress(info?.developer_address) ? info.developer_address : isAddress(report?.creator) ? report.creator : null;
    return {mint, name: info?.name || report?.tokenMeta?.name || known?.name || mint.slice(0,8),
      symbol: info?.symbol || report?.tokenMeta?.symbol || known?.symbol || mint.slice(0,5), pump,
      creator, holders: number(info?.holders?.count), holdersUpdatedAt: info?.holders?.last_updated || null,
      creatorHolding: number(info?.developer_holding_percentage), fetchedAt: Date.now(),
      mintAuthority: info?.mint_authority ?? (report?.token ? report.token.mintAuthority || 'no' : null),
      freezeAuthority: info?.freeze_authority ?? (report?.token ? report.token.freezeAuthority || 'no' : null),
      launches: report?.creator === creator ? (report.creatorTokens || []).filter(t => isAddress(t.mint)).map(t => ({mint:t.mint, createdAt:t.createdAt})) : null,
      historyAvailable: !!report && report.creator === creator,
      migratedAt: info?.launchpad_details?.completed_at || null,
      migratedPool: info?.launchpad_details?.completed === true ? info.launchpad_details.migrated_destination_pool_address || null : null,
      metadataSource: info ? 'GeckoTerminal' : 'Rugcheck'};
  });
}
export async function resolvePool(mint) {
  const [market] = await markets([mint]);
  if (!market.available || !isAddress(market.pool)) throw new Error('No indexed liquidity pool is available for this token.');
  return market;
}
export function normalizeTrades(rows, mint) {
  return rows.map(({attributes:a}) => {
    if (!a || !isAddress(a.tx_from_address) || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(a.tx_hash)) return null;
    const buy = a.to_token_address === mint ? true : a.from_token_address === mint ? false : null;
    if (buy === null) return null;
    return {id: a.tx_hash + ':' + a.kind + ':' + a.from_token_amount, hash:a.tx_hash, wallet:a.tx_from_address,
      buy, usd:number(a.volume_in_usd), time:Date.parse(a.block_timestamp), mint};
  }).filter(t => t && Number.isFinite(t.time));
}
export async function trades(mint) {
  const market = await resolvePool(mint);
  return cached('trades:' + market.pool, 25, async () => {
    const data = await gecko(`pools/${market.pool}/trades`);
    return {pool:market.pool, fetchedAt:Date.now(), source:'GeckoTerminal', trades:normalizeTrades(data.data || [], mint)};
  });
}
export async function candles(mint) {
  const market = await resolvePool(mint);
  return cached('candles:' + market.pool, 120, async () => {
    const data = await gecko(`pools/${market.pool}/ohlcv/hour?aggregate=1&limit=24&currency=usd&token=${mint}`);
    const rows = data.data?.attributes?.ohlcv_list || [];
    return {pool:market.pool, fetchedAt:Date.now(), points:rows.map(p => ({time:p[0]*1000,close:number(p[4])})).filter(p => p.close !== null).sort((a,b) => a.time-b.time)};
  });
}
export async function search(query) {
  return cached('search:' + query.toLowerCase(), 60, async () => {
    const data = await json('https://api.dexscreener.com/latest/dex/search?q=' + encodeURIComponent(query));
    const pairs = (data.pairs || []).filter(p => p.chainId === 'solana').sort((a,b)=>(number(b.liquidity?.usd)||0)-(number(a.liquidity?.usd)||0));
    const mints = [...new Set(pairs.map(p => p.baseToken?.address).filter(isAddress))].slice(0,8);
    return mints.map(mint => normalizeMarket(pairs,mint));
  });
}

export async function publicRequest(path) {
  const url=new URL(path,'https://blockyard.invalid/');
  if(url.pathname==='/markets')return {markets:await markets(url.searchParams.get('mints').split(','))};
  if(url.pathname==='/search')return {tokens:await search(url.searchParams.get('q'))};
  const match=url.pathname.match(/^\/token\/([^/]+)(?:\/(trades|candles))?$/);
  if(match)return ({trades,candles,info:tokenInfo}[match[2]||'info'])(match[1]);
  throw new Error('Unsupported public data request');
}
