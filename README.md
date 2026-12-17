<p align="center">
  <a href="https://tryblockyard.fun/"><img src="docs/images/blockyard.png" alt="Blockyard. Buyers walk in. Sellers walk out. A shared 3D town for Pump.fun tokens." width="100%"></a>
</p>

<p align="center">
  <a href="https://tryblockyard.fun/"><strong>Explore the town ↗</strong></a> &nbsp; · &nbsp;
  <a href="#street-flow">Street flow</a> &nbsp; · &nbsp;
  <a href="#construction">Construction</a> &nbsp; · &nbsp;
  <a href="#run-locally">Run locally</a> &nbsp; · &nbsp;
  <a href="docs/architecture.md">Architecture</a>
</p>

# Blockyard

**Blockyard turns PumpSwap trades into street traffic.** Each building follows a Pump.fun token on Solana. A buy sends a green resident toward the door. A sell sends an orange resident back into the street. Pick a resident and you can trace that walk to a confirmed transaction on Solscan.

Everyone explores the same town. You can browse without a wallet, keep a personal watchlist on your device, or sign in to build a plot other people can visit.

[![Blockyard in the browser with live street activity, a selected building, its market cap, liquidity and hourly price chart](docs/images/town.png)](https://tryblockyard.fun/)

## Street flow

Start with **Whole town** to see which streets are busy. Hover over a roof for its ticker, then select the building to zoom in. On a phone, tap a building and pinch to zoom.

| What you see | What you can do |
| --- | --- |
| Green arrivals and orange departures | Select a highlighted resident or trade badge to inspect the swap. Larger trades get larger figures. |
| A building that catches your eye | Inspect price, liquidity, holders, recent trades, indexed deployer history and incoming SOL transfers. |
| A busy block | Open **Activity** and filter by token, watchlist, buy or sell, and minimum USD value. |
| A plot you want to revisit | Star its token or copy a plot link. The link keeps its number as the town rearranges. |

Press <kbd>/</kbd> to search by ticker, mint, plot or builder. Use <kbd>↑</kbd> <kbd>↓</kbd> and <kbd>Enter</kbd> to select a result. With the map focused, use <kbd>+</kbd> and <kbd>−</kbd> to zoom and <kbd>Home</kbd> to reset.

> [!NOTE]
> Street flow counts trades received in the last minute. The map shows a sample of residents during bursts. The Activity feed lists individual events and shows how many pools are connected. Cars and unmarked pedestrians are scenery.

## Construction

A new automatic building starts with a **finalized Pump.fun migration**. Blockyard checks that the same transaction created the matching PumpSwap pool, then checks the token's indexed market cap.

| Market condition | What happens |
| --- | --- |
| Above **$30,000** | An eligible migration from the last 48 hours can enter the town. |
| Exactly **$30,000** | The building keeps its current state. |
| Below **$30,000** | All standing buildings for that mint leave the map. Their records and builder credits are preserved. |
| Missing quote | The scanner waits for another reading. It never substitutes FDV for market cap. |

The 48-hour window applies to automatic admission and rebuilding. Standing buildings can stay longer. The scanner targets one check per minute, so changes can lag the market.

**Build your own plot.** Choose **Construct a building**, enter a qualifying Pump.fun mint, and pick a Studio or Watchtower. Phantom or Solflare signs a login message. Construction is free and requests no payment or token transfer. Each wallet can build once per mint.

![Eleven Blender models, from a storefront Studio to the Lighthouse, Observatory, Windmill and Pagoda](docs/images/catalogue.png)

Automatic plots derive their building style, finish and height from the mint. [Blender generates the models](scripts/architecture.py) and [Three.js renders the town](public/world.js). The meshes and previews ship with the repository, so you can run the app without installing Blender.

## Run locally

Use **Node.js 24** and npm. You can run the tests and static checks without a database or wallet.

```sh
git clone https://github.com/croncowboy/blockyard.git
cd blockyard
npm ci
npm test
npm run build
```

For a working shared town, copy [`.env.example`](.env.example) to `.env.local`. Set `DATABASE_URL` to a dedicated Neon Postgres database and generate a random `SESSION_SECRET` with the command below. Keep the result in your local environment file.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

```sh
npm run db:migrate
npm run dev
```

Open [localhost:5181](http://127.0.0.1:5181). A fresh database starts empty. You can construct a building manually or [run a local discovery pass](docs/architecture.md#local-discovery). The production queue runs separately.

## Inside the repository

| Path | Responsibility |
| --- | --- |
| [`public/`](public/) | Three.js scene, street traffic, inspector, watchlist and live feed |
| [`api/`](api/) | HTTP routes, server-sent events and the migration worker |
| [`lib/`](lib/) | Migration proofs, market checks, Solana relay and wallet sessions |
| [`db/schema.sql`](db/schema.sql) | Shared buildings, scanner state and replay protection |
| [`tests/`](tests/) | Wallet verification, lifecycle boundaries, plot layout and trade-stream handoff |

Read the [architecture guide](docs/architecture.md) for the data sources, queue lifecycle, Blender workflow and limitations. The vendored Three.js files retain their [MIT license](public/vendor/LICENSE.txt).

<p align="center"><a href="https://tryblockyard.fun/">tryblockyard.fun</a> &nbsp; · &nbsp; <a href="https://github.com/croncowboy">@croncowboy</a></p>
