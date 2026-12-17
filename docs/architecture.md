# Inside Blockyard

[Back to the town guide](../README.md) · [Live town](https://tryblockyard.fun/)

The map answers two questions at different speeds. A background worker decides which buildings belong in town. A live stream shows what is happening outside them.

```mermaid
flowchart LR
  A[Finalized migrations] --> B[Check pool creation]
  B --> C[Check market cap]
  M[DEX Screener] --> C
  C --> D[(Neon Postgres)]
  D --> E[Shared plots]
  E --> F[Three.js town]
  G[Confirmed PumpSwap logs] --> H[Decode swaps]
  H --> I[Server-sent events]
  I --> F
  I --> J[Activity feed]
```

## A plot's lifecycle

1. [Discovery](../lib/discovery.mjs) pages through finalized signatures involving the Pump.fun withdrawal authority. It persists pending work before advancing its cursor. Failed transaction lookups stay queued for retry.
2. A successful migration call can be a retry. The scanner requires a nested PumpSwap pool creation with matching mint and destination. The migration must be no more than 48 hours old for automatic admission.
3. The highest-liquidity indexed base-token market must be the verified PumpSwap pool. DEX Screener must report a finite market cap above $30,000. During each scan, existing plots get priority over candidates.
4. Below the floor, the worker records the retirement time, market cap and reason. The API returns standing plots only. Eligible automatic buildings can return to the same plot number. A community builder can sign in to rebuild.
5. The client reconciles complete snapshots every ten seconds. It packs the visible buildings into square rings around a central park. Public plot numbers are stable, while physical positions can move.

The [queue consumer](../lib/discovery-queue.mjs) runs in production with a target cadence of 60 seconds. A generation ID rejects stale work and a database lease limits overlapping scans. The daily cron checks recovery. `GET /api/discovery` reports the threshold, pause state and last successful scan and can restart a stalled production queue.

## From a swap to a resident

The [server relay](../lib/activity-stream.mjs) subscribes to Solana logs over WebSocket. The [decoder](../public/live.js) checks transaction success, the active program, event discriminator and pool before accepting a trade. It derives a USD estimate only when it has a supported quote token and a recent conversion price.

The [browser relay](../public/stream.js) groups up to 30 mints per connection. It overlaps renewals, suppresses retired mints and closes streams when the tab is hidden. Reconnecting can leave gaps. Indexed history supplements the selected pool and up to three busy markets.

The [street renderer](../public/residents.js) reuses a bounded set of walkers. It reserves space for the inspected plot during bursts. At wide zoom, a second Three.js pass keeps walkers visible above the skyline. A projected canvas traces the route, with dots ahead and a solid trail behind. Reduced motion holds the figures still.

## Data and privacy

| Source | Use | Limits |
| --- | --- | --- |
| Solana RPC | Finalized migration transactions, confirmed swap logs, recent incoming SOL | Public endpoints may throttle requests. The funding tab covers a recent window. |
| DEX Screener | Market cap, price, liquidity and volume | Snapshots refresh about every 30 seconds. Missing caps never cause a retirement. |
| GeckoTerminal | Recent pool trades, hourly candles and holder data | Indexing can lag. Some pools lack candles or holders. |
| Rugcheck | Creator and launch history | Results depend on indexed coverage. |

Wallet sign-in uses a domain-bound challenge with a five-minute expiry. The server checks the Ed25519 signature and consumes the nonce. Sessions expire after seven days. The public building list exposes builder aliases. Watchlists use local browser storage. Public trade records link to the transaction and wallet on Solscan.

## Local discovery

After [setting up the project](../README.md#run-locally), use a separate development database. Run one bounded pass from the project root with the following command. It can insert or retire plots, so keep it separate from any active production worker.

```sh
node --env-file=.env.local --input-type=module -e "
  import {database} from './lib/database.mjs';
  import {runDiscovery} from './lib/discovery.mjs';
  const db = database(process.env.DATABASE_URL);
  await db.prepare('INSERT INTO discovery_state (id,started_at) VALUES (1,?) ON CONFLICT(id) DO NOTHING').bind(Date.now()-172800000).run();
  const state = await db.prepare('SELECT * FROM discovery_state WHERE id=1').bind().first();
  console.log(await runDiscovery(db, process.env, state));
"
```

Repeat the pass to process more pending signatures. A pass may admit zero buildings. The local development server does not start a recurring queue. Optional `SOLANA_RPC_URL` and `SOLANA_WS_URL` variables override the public defaults.

The scripts `scan-chain.mjs` and `repopulate.mjs` support a separate administrative refresh. The latter's `--apply` mode **replaces the active cohort and resumes discovery** on a paused database. It is unnecessary for local startup. Keep all scan artifacts under ignored `.work/`.

## Rebuilding the art

The [model generator](../scripts/architecture.py) uses Blender 5.1. Run this from the repository root with Blender on your path.

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/architecture.py
```

Blender writes the editable scene to `.work/Blockyard-Landmarks.blend` and the geometry and Cycles previews to [`public/architecture/`](../public/architecture/). It reuses existing previews for the first four models. [The geometry loader](../public/architecture.js) caches each model and finish combination across buildings.

## Deployment

[The Vercel configuration](../vercel.json) serves `public/` and routes API traffic to Node functions. Use a dedicated Neon database, apply the schema before deploying and configure the server variables in the hosting environment. The queue consumer needs the configured Vercel Queues topic. Keep production credentials out of preview deployments and source control.

Run `npm test` and `npm run build` before publishing. The tests use isolated storage and recorded transaction data. The optional smoke script writes temporary records to a real database, so use it only with an isolated local setup.
