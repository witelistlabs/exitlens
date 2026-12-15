# ExitLens submission pack

CoinGecko Long Tail hackathon (Superteam Earn x CoinGecko API), Trading and Financial Markets track.

- **Repository (public):** https://github.com/witelistlabs/exitlens
- **Live app:** [https://exitlens-witelistlabs.vercel.app](https://exitlens-witelistlabs.vercel.app)
- **Demo video:** (link to be added)
- **Licence:** MIT
- **Built:** during the hackathon window, starting on 4 December 2026. The full commit history is public.
- **Video:** script in [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md), about 3 minutes.

## One line

ExitLens shows what it would actually cost to get out of a Solana token at your size, before you get in.

## What it does

ExitLens is a mobile-first pre-trade check for Solana tokens. It informs; it does not tell you to buy or sell, and it never sends a mainnet swap.

- **Exit Simulator, the centrepiece.** Live Jupiter sell quotes, token to USDC, at 1x, 2x, 5x and 10x your position size. The total exit cost is the binding reading, the worse of slippage against your reference price and Jupiter's price impact, checked against your slippage tolerance. A ring splits that total into price impact, the quoted fee and the rest of the gap to the reference, with unused tolerance shown alongside. A stress ladder compares sell and buy slippage at every size, and the exit liquidity limit names the largest quoted size that stays inside your tolerance.
- **Risk.** The exit capacity headline at your size and tolerance, pool liquidity and its split across pools, holder concentration when CoinGecko returns it, mint and freeze authority, and volume and volatility. Each category is labelled Low, Moderate, Elevated or High; the overall label is the highest of them. There is no weighted score.
- **Wallet scan (read-only).** Connect Phantom or Solflare, or paste any public address. The server reads token balances, prices the mints with CoinGecko, and quotes selling each of the 12 largest bags to USDC with the same quote route and cost helpers as the Exit Simulator. It never asks the wallet to sign, send or approve anything.
- **Liquidity contrast.** Bonk against Star Atlas (ATLAS), each sold for the same size through the same live Jupiter quote, so the difference in exit cost is visible at a glance. ATLAS was picked because its DEX liquidity has thinned, not as a view on the project.
- **Position Planner and Journal.** Size a position by the cash you are willing to lose at your stop, including slippage and an execution-cost assumption. Save a decision record in the browser, sign its hash with your wallet, and optionally write it as a Memo on devnet. The memo path checks the RPC is devnet before asking the wallet to sign, so it cannot land on mainnet.

## How CoinGecko API is used

All calls run server-side and are cached for 30 seconds. See the README for the full table.

- On-chain pool search and trending Solana pools (Discover)
- On-chain token data, token pools, daily OHLCV and token info (Risk, Exit Simulator)
- Coin data by contract address (coin price, coin FDV and market cap when listed)
- On-chain multi-token prices (wallet scan)

Attribution appears on every screen.

## How Solana is used

- `getAccountInfo` on the mint to read mint and freeze authority
- Jupiter quotes requested without a taker, so no transaction is returned or built
- `getParsedTokenAccountsByOwner` and `getBalance` for the read-only wallet scan
- Wallet Adapter (Phantom, Solflare) and Mobile Wallet Adapter for Seeker and Android Chrome
- `signMessage` for the decision record, verified with Ed25519 in the Journal
- An optional devnet Memo transaction, guarded by a devnet genesis-hash check

## Running it

See the README for setup. `DEMO_MODE=1 npm run dev` runs with a recorded sample and no keys. CI runs lint, tests, typecheck and a build in demo mode.

## Screenshots

Four live captures for the README, taken on 5 December 2026: Discover, Risk, Exit Simulator and the Bonk vs ATLAS compare. They live at `docs/screenshots/discover.png`, `risk.png`, `exit.png` and `compare.png`. Every figure in them is a point-in-time reading from that moment.

## What it does not do

- It does not give trading advice or a buy or sell signal.
- It does not send or build a mainnet swap, and the wallet scan never asks for a signature.
- A quote is a point-in-time estimate, not a guarantee of execution.
