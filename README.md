# ExitLens

ExitLens is a mobile-first pre-trade check for Solana tokens. You search a mint, see how liquidity is split across pools, and compare Jupiter quotes for leaving or entering a position at 1x, 2x, 5x and 10x your size. A position planner then caps that size by the cash you are willing to lose at your stop, including slippage and an execution-cost assumption. The app informs you. It does not tell you to buy or sell, and it never sends a mainnet swap.

This project was built from 1 December 2026 for the Long Tail hackathon (Superteam Earn x CoinGecko API), Trading and Financial Markets track.

## Setup

Requires Node.js 22.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

`.env.example` lists every variable with placeholders. Copy it to `.env.local` and fill in `COINGECKO_API_KEY` for live data. Do not commit `.env.local`.

| Variable | Role |
| --- | --- |
| `COINGECKO_API_KEY` | Server-only CoinGecko key |
| `COINGECKO_API_TIER` | `demo` (default) or `pro`. Demo calls `api.coingecko.com` with `x-cg-demo-api-key`. Pro calls `pro-api.coingecko.com` with `x-cg-pro-api-key`. |
| `SOLANA_RPC_URL` | Server-only mainnet RPC, used to read the mint account |
| `NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL` | Browser devnet RPC for the optional memo. Do not put a secret here. |
| `JUPITER_API_KEY` | Optional. Sent as `x-api-key` when set. |
| `DEMO_MODE` | `1` uses the recorded sample and makes no external calls |

## Demo mode

```bash
DEMO_MODE=1 npm run dev
```

No CoinGecko, Jupiter, or Solana RPC key is required. The app serves one recorded token, symbol `SAMPLE`, mint `945oAWsDy8DV1H9svAvj9f3gUKz6QLr7drZchUDsS7XW`. A persistent **Sample data** badge stays on screen. Sample figures are fixtures. They are not live market data.

CI sets `DEMO_MODE=1`.

```bash
npm run lint
npm test
npm run typecheck
npm run build
```

## How CoinGecko API is used

All CoinGecko calls run in server route handlers. Responses are cached in memory for 30 seconds. A missing field is shown as unavailable. Rate limits and other errors are returned as plain messages.

| Endpoint | What it drives |
| --- | --- |
| `GET /onchain/search/pools?network=solana` | Discover search by name, symbol, or mint |
| `GET /onchain/networks/solana/trending_pools?duration=24h` | Trending Solana pools on Discover |
| `GET /onchain/networks/solana/tokens/{address}` | On-chain price, FDV, 24h volume, token-side reserve |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Pool list: DEX, liquidity, 24h volume, pool age, concentration |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` | Historical daily closes, volume consistency, volatility |
| `GET /onchain/networks/solana/tokens/{address}/info` | Mint and freeze authority text, holder distribution when CoinGecko returns `holders.distribution_percentage.top_10` |
| `GET /coins/solana/contract/{address}` | Coin price, coin FDV, and market cap when the mint is listed |

On-chain FDV and coin FDV are shown separately. Pool liquidity is the sum of listed pools, with each pool's share. Holder concentration is shown only when `top_10` is present. It is never estimated from holder count.

Attribution sits at the bottom of every screen: "Data provided by Coingecko", "On-chain data provided by GeckoTerminal", and "Powered by Coingecko API", with links to CoinGecko and GeckoTerminal.

## How Solana is used

- **Mint account read.** The server calls `getAccountInfo` on `SOLANA_RPC_URL` and decodes the SPL mint so you can see whether mint authority and freeze authority are set. If the RPC read fails, the screen falls back to CoinGecko token info.
- **Jupiter quotes.** `GET https://api.jup.ag/swap/v2/order` is called without a `taker`, so Jupiter returns a quote and no transaction. ExitLens requests token-to-USDC and USDC-to-token at 1x, 2x, 5x and 10x. Quotes are labelled live executable, with a timestamp. The transaction field is discarded. No swap is built or sent.
- **Wallet.** `@solana/wallet-adapter-react` connects Phantom and Solflare. `@solana-mobile/wallet-standard-mobile` registers Mobile Wallet Adapter for Seeker and Android Chrome.
- **Paper record.** A decision record (token, inputs, quotes, risk dimensions, timestamp) is saved in the browser. You can sign its SHA-256 hash with `signMessage`. You can also write that hash as a Memo program transaction on devnet. The memo needs devnet SOL. It does not move mainnet funds.

## Screens

Discover, Risk, Exit Simulator, Position Planner, and Journal. On a phone the navigation sits at the bottom. On a desktop it sits in a left sidebar.

Risk labels are Low, Moderate, Elevated, or High. The overall label is the highest of those categories. The rule is printed on the Risk screen. There is no weighted score. Colour is never the only signal: every category is also written out. Green is not used to mean safe.

## Screenshots

Demo mode, phone width.

![Discover, with search and sample trending pools](docs/screenshots/discover.png)

![Risk, with pool liquidity and separate dimensions](docs/screenshots/risk.png)

![Exit simulator, with the 1x to 10x quote ladder](docs/screenshots/exit.png)

![Position planner, with the maximum defensible size and the working](docs/screenshots/plan.png)

## Licence

MIT. See [LICENSE](LICENSE).
