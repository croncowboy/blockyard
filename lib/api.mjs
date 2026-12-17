import { MIN_CAP } from './discovery.mjs';
import { featured } from './featured.mjs';
import { isAddress, markets, tokenInfo, trades, candles, funding, search, walletBalance } from './market.mjs';

const reply = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function builderAlias(owner) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('blockyard-builder:'+owner));
  return 'Builder '+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('').slice(0,12).toUpperCase();
}
async function publicBuilding({owner,legacy_builder,...building}) {
  return {...building,builder:building.source==='migration'?'BLOCKYARD':legacy_builder||await builderAlias(owner),plotIndex:featured.length+building.id-1};
}
const buildingFields = 'id, owner, mint, name, symbol, plan, created_at AS "createdAt", legacy_builder, source, migrated_at AS "migratedAt", admission_cap AS "admissionCap", migration_pool AS "migrationPool"';
export async function api(request, env, owner=null) {
  const url = new URL(request.url), path = url.pathname.replace(/^\/api\/?/,'');
  try {
    if (request.method === 'GET' && path === 'town') return reply({featured:[],threshold:MIN_CAP,signedIn:!!owner,walletAddress:owner?.startsWith('wallet:')?owner.slice(7):null,builder:owner?await builderAlias(owner):null});
    if (path === 'buildings') {
      if (!env.DB) return reply({error:'Building storage is temporarily unavailable.'},503);
      if (request.method === 'GET') {
        const cursor = Number(url.searchParams.get('cursor') || 0);
        if (!Number.isSafeInteger(cursor) || cursor < 0) return reply({error:'Invalid page.'},400);
        const {results} = await env.DB.prepare(`SELECT ${buildingFields} FROM buildings WHERE id > ? AND demolished_at IS NULL ORDER BY id LIMIT 100`).bind(cursor).all();
        return reply({buildings:await Promise.all(results.map(publicBuilding)),nextCursor:results.length === 100 ? results.at(-1).id : null});
      }
      if (request.method === 'POST') {
        if (!owner) return reply({error:'Sign in to contribute a building to the shared town.'},401);
        if (request.headers.get('origin') !== url.origin) return reply({error:'Invalid request origin.'},403);
        if (!request.headers.get('content-type')?.includes('application/json')) return reply({error:'JSON is required.'},415);
        const raw = await request.text();
        if (raw.length > 2048) return reply({error:'Request is too large.'},413);
        let body; try {body=JSON.parse(raw);} catch {return reply({error:'Invalid JSON.'},400);}
        if (!body || !isAddress(body.mint) || !['studio','tower'].includes(body.plan)) return reply({error:'Enter a valid Solana mint and choose a blueprint.'},400);
        const automatic=await env.DB.prepare("SELECT name,symbol FROM buildings WHERE mint=? AND source='migration' AND demolished_at IS NULL").bind(body.mint).first();
        const known = automatic || featured.find(t => t.mint === body.mint);
        const existing = await env.DB.prepare(`SELECT ${buildingFields} FROM buildings WHERE owner = ? AND mint = ? AND demolished_at IS NULL`).bind(owner,body.mint).first();
        if (existing) return reply({building:await publicBuilding(existing),existing:true});
        const [market] = await (env.lookupMarkets||markets)([body.mint]);
        if(!market?.available || !Number.isFinite(market.cap) || market.cap<=MIN_CAP || market.dex!=='pumpswap')
          return reply({error:'Choose a migrated Pump.fun token with an indexed PumpSwap market cap above $30,000.'},422);
        const info = known || await tokenInfo(body.mint);
        if (!known && !info.pump) return reply({error:'This mint is not currently indexed as a Pump.fun launch. Check the mint or try again once it is indexed.'},422);
        const name=String(info.name).slice(0,120), symbol=String(info.symbol).slice(0,32);
        const inserted = await env.DB.prepare('INSERT INTO buildings (owner,mint,name,symbol,plan,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(owner,mint) DO UPDATE SET demolished_at=NULL,demolition_cap=NULL,retirement_reason=NULL,plan=excluded.plan,created_at=excluded.created_at WHERE buildings.demolished_at IS NOT NULL RETURNING id').bind(owner,body.mint,name,symbol,body.plan,Date.now()).first();
        const building = await env.DB.prepare(`SELECT ${buildingFields} FROM buildings WHERE owner = ? AND mint = ? AND demolished_at IS NULL`).bind(owner,body.mint).first();
        return reply({building:await publicBuilding(building),existing:!inserted},inserted?201:200);
      }
      return reply({error:'Method not allowed.'},405);
    }
    if (request.method !== 'GET') return reply({error:'Method not allowed.'},405);
    if (path === 'markets') {
      const mints = (url.searchParams.get('mints') || '').split(',');
      if (!mints.length || mints.length > 30 || !mints.every(isAddress)) return reply({error:'Provide 1–30 valid token mints per request.'},400);
      return reply({markets:await markets(mints)});
    }
    if (path === 'search') {
      const query = (url.searchParams.get('q') || '').trim();
      if (query.length < 2 || query.length > 100) return reply({error:'Enter at least two characters or a token mint.'},400);
      return reply({tokens:await search(query)});
    }
    if (path === 'wallet') {
      const address=url.searchParams.get('address');
      if (!isAddress(address)) return reply({error:'Invalid wallet address.'},400);
      return reply(await walletBalance(address,env));
    }
    const match = path.match(/^token\/([^/]+)(?:\/(trades|candles|funding))?$/);
    if (match && isAddress(match[1])) {
      const mint=match[1];
      return reply(await ({trades, candles, funding, info:tokenInfo}[match[2] || 'info'])(mint,env));
    }
    return reply({error:'Not found.'},404);
  } catch (error) {
    console.error('API provider or storage request failed:',path,error.message);
    return reply({error:path === 'buildings' ? 'Could not '+(request.method==='GET'?'load the shared town':'save your building')+'. Please retry.' : error.message || 'Data is temporarily unavailable.'},502);
  }
}
