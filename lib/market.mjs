export {isAddress,number,normalizeMarket,normalizeTrades,markets,tokenInfo,trades,candles,search,cached} from '../public/providers.js';
import {cached,tokenInfo,json,number} from '../public/providers.js';

async function rpc(method, params, env) {
  const data = await json(env.SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
  if (data.error) throw new Error('Solana RPC is temporarily unavailable. Please try again shortly.');
  return data.result;
}
export function incomingSol(transaction, creator, signature) {
  if (!transaction || transaction.meta?.err) return [];
  const instructions = [...(transaction.transaction?.message?.instructions || []), ...(transaction.meta?.innerInstructions || []).flatMap(v => v.instructions)];
  return instructions.filter(i => i.program === 'system' && ['transfer','transferWithSeed'].includes(i.parsed?.type) && i.parsed.info.destination === creator && i.parsed.info.source !== creator && number(i.parsed.info.lamports) > 0)
    .map((i,index) => ({source:i.parsed.info.source, sol:Number(i.parsed.info.lamports)/1e9, hash:signature, index, time:transaction.blockTime ? transaction.blockTime*1000 : null}));
}
export async function funding(mint, env) {
  const {creator} = await tokenInfo(mint);
  if (!creator) throw new Error('A deployer address has not been indexed for this token.');
  return cached('funding:' + creator, 180, async () => {
    const signatures = await rpc('getSignaturesForAddress',[creator,{limit:8,commitment:'confirmed'}],env);
    const transfers = [];
    let scanned = 0, unavailable = 0;
    for (let i=0;i<signatures.length;i+=2) {
      const batch = await Promise.allSettled(signatures.slice(i,i+2).map(async s => {
        const tx = await rpc('getTransaction',[s.signature,{encoding:'jsonParsed',maxSupportedTransactionVersion:0,commitment:'confirmed'}],env);
        if (!tx) throw new Error('Transaction not indexed');
        return incomingSol(tx,creator,s.signature);
      }));
      for (const result of batch) { if (result.status === 'fulfilled') {scanned++;transfers.push(...result.value);} else unavailable++; }
    }
    if (!scanned && unavailable) throw new Error('Solana RPC could not return the recent transactions. Please retry shortly.');
    return {creator, transfers, scanned, unavailable, fetchedAt:Date.now(), oldest:signatures.at(-1)?.blockTime ? signatures.at(-1).blockTime*1000 : null};
  });
}
export async function walletBalance(address, env) { return {lamports:(await rpc('getBalance',[address,{commitment:'confirmed'}],env)).value, fetchedAt:Date.now()}; }
