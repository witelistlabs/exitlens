# ExitLens

ExitLens is a mobile-first pre-trade check for Solana tokens. You search a mint, see how liquidity is split across pools, and compare Jupiter quotes for leaving or entering a position at 1x, 2x, 5x and 10x your size. A position planner then caps that size by the cash you are willing to lose at your stop, including slippage and an execution-cost assumption. The app informs you. It does not tell you to buy or sell, and it never sends a mainnet swap.

Live app: [https://exitlens-witelistlabs.vercel.app](https://exitlens-witelistlabs.vercel.app)

Demo video: (link to be added)

Tech stack: Next.js 16.5.0, React 19.3.1, TypeScript 5, Tailwind CSS 4.3.3, Solana Wallet Adapter (`@solana/wallet-adapter-react` 0.15.40, `@solana/wallet-adapter-react-ui` 0.9.40, `@solana/wallet-adapter-phantom` 0.9.30, `@solana/wallet-adapter-solflare` 0.6.34), Mobile Wallet Adapter (`@solana-mobile/wallet-standard-mobile` 0.7.1), CoinGecko Onchain API, Jupiter Swap API.

Repository: https://github.com/witelistlabs/exitlens

## Built in the hackathon window

ExitLens was built during the CoinGecko Long Tail hackathon window (Superteam Earn x CoinGecko API), Trading and Financial Markets track, starting on 4 December 2026. The full commit history is public in this repository. The submission pack, including the video script, is in [docs/submission/](docs/submission/).

## Setup

Requires Node.js 22 and npm.

```bash
git clone https://github.com/witelistlabs/exitlens.git
cd exitlens
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

`.env.example` lists every variable by name, with no values. Fill them in `.env.local`, which git ignores. For live data you need at least `COINGECKO_API_KEY`. Set `SOLANA_RPC_URL` to a mainnet RPC URL for the wallet scan (the public `https://api.mainnet-beta.solana.com` works, with tight rate limits). Do not commit `.env.local`.

| Variable | Role |
| --- | --- |
| `COINGECKO_API_KEY` | Server-only CoinGecko key. Required unless `DEMO_MODE=1`. |
| `COINGECKO_API_TIER` | `demo` (the default when blank) or `pro`. Demo calls `api.coingecko.com` with `x-cg-demo-api-key`. Pro calls `pro-api.coingecko.com` with `x-cg-pro-api-key`. |
| `SOLANA_RPC_URL` | Server-only mainnet RPC, used to read the mint account and for the read-only wallet scan. The mint read falls back to the public mainnet-beta endpoint when blank. The wallet scan reports that it is unset and reads nothing. |
| `NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL` | Browser devnet RPC for the optional memo. Falls back to the public devnet endpoint. It is exposed to the browser, so do not put a secret or a keyed URL here. |
| `JUPITER_API_KEY` | Optional. Sent as `x-api-key` when set. |
| `DEMO_MODE` | `1` uses the recorded sample and makes no external calls. Blank or `0` uses live data. |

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
- **Wallet scan (read-only).** On the Wallet screen the server reads the connected wallet's public address with `getParsedTokenAccountsByOwner` (SPL Token and Token-2022) and `getBalance` on `SOLANA_RPC_URL`, prices the mints with CoinGecko's on-chain multi-token endpoint, and quotes a sell of each of the 12 largest bags to USDC through the same quote route and cost helpers as the Exit Simulator. It never asks the wallet to sign, send or approve anything, and a test checks the scan code contains no signing or sending calls. A pasted public address works the same way. Without `SOLANA_RPC_URL` the scan says so and reads nothing. Demo mode does not read real wallets.
- **Paper record.** A decision record (token, inputs, quotes, risk dimensions, timestamp) is saved in the browser. You can sign its SHA-256 hash with `signMessage`, and the Journal verifies the stored signature against the record with Ed25519. You can also write that hash as a Memo program transaction on devnet. Before the wallet is asked to sign, ExitLens checks that the RPC's genesis hash is devnet's, then signs with `signTransaction` and sends through the devnet connection itself, so the memo cannot land on mainnet whichever network the wallet is set to. The memo needs devnet SOL; the Journal shows the devnet balance and can request a devnet airdrop. It does not move mainnet funds.

## Liquidity contrast

The Compare screen (linked from Discover) sells the same size, US$1,000 by default, of Bonk and of Star Atlas (ATLAS, `ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx`) through live Jupiter quotes and shows the exit cost side by side. ATLAS is a long-running Solana game token, listed on CoinGecko, whose DEX liquidity has thinned to roughly US$120,000 across pools, so a US$1,000 sell quotes several percent of price impact against well under one percent for Bonk. It was picked for that contrast, not as a view on the project. The page always shows the live readings. In demo mode it explains that it needs live data.

## Screens

Discover, Risk, Exit Simulator, Position Planner, Wallet scan, and Journal, plus the Compare screen. On a phone the navigation sits at the bottom. On a desktop it sits in a left sidebar.

Risk labels are Low, Moderate, Elevated, or High. The overall label is the highest of those categories. The rule is printed on the Risk screen. There is no weighted score. Colour is never the only signal: every category is also written out. Green is not used to mean safe.

## Screenshots

Live data, phone width, captured on 5 December 2026. Every figure is a point-in-time quote or reading from that moment, not a current price or a guarantee of execution.

![Discover, with search, trending Solana pools and links to the wallet scan and the liquidity contrast](docs/screenshots/discover.png)

![Risk, with the exit capacity headline at your size and tolerance and the sell stress test](docs/screenshots/risk.png)

![Exit simulator, with the total exit cost ring, the 1x to 10x size picker and the binding reading](docs/screenshots/exit.png)

![Compare, selling the same US$1,000 of Bonk and ATLAS through live Jupiter quotes](docs/screenshots/compare.png)

## Licence

MIT. See [LICENSE](LICENSE).
