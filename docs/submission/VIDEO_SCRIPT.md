# ExitLens submission video script

Target length: 3 minutes. Screen recording of the live app, phone width (390 px wide) or a real phone, with a voice-over.

## Before recording

- Run the app with live data (`DEMO_MODE` blank or `0`, `COINGECKO_API_KEY` and `SOLANA_RPC_URL` set in `.env.local`). Never show `.env.local`, a terminal with env values, or a browser devtools panel.
- Quotes move. Do not read numbers from this script. Every figure in square brackets is a placeholder: say the number the app shows at capture time, or leave it unspoken and let the screen carry it.
- Keep the defaults unless a scene says otherwise: US$1,000 position size and 1% slippage tolerance.
- For the wallet scan, use a public address you are happy to show on screen. Do not use a personal wallet unless you mean to.
- What viewers will see: a near-black interface, light grey text, lime only on the active navigation item and the main action, amber with a ▲ marker for anything past tolerance, and a grey dot for anything inside it. Nothing is coloured green to mean safe, so do not describe anything as "green" or "safe".

## Scene plan

| Time | Scene | Screen |
| --- | --- | --- |
| 0:00 to 0:15 | The problem | Discover |
| 0:15 to 1:35 | Exit Simulator | Bonk on the Exit Simulator |
| 1:35 to 2:15 | Wallet scan | Wallet |
| 2:15 to 2:45 | Bonk vs ATLAS | Compare |
| 2:45 to 3:00 | Close | Discover, then the repository link |

## 0:00 to 0:15 · The problem

**Screen:** Discover, trending Solana pools loading in with their liquidity and volume.

**Voice-over:**
"On Solana you can buy almost anything in one click, but getting out of your position is a different question. ExitLens now answers that before you buy. What would it cost to sell this token at your desired size right now?"

## 0:15 to 1:35 · Exit Simulator

**Screen:** Search for Bonk, open it, then go to Exit.

**Voice-over, 0:15:**
"This is the Exit Simulator. It asks Jupiter for real, executable sell quotes, Bonk to USDC, at one, two, five and ten times my position size. The quotes are requested without a wallet, so no transaction is ever built. Nothing here can trade."

**Screen:** The Total exit cost panel at 1x. Point at the ring and the number in the middle.

**Voice-over, 0:35:**
"At a thousand dollars, the total exit cost is [N] basis points, against my 1% tolerance. That total is the worse of two readings: slippage against the reference price, and Jupiter's own price impact. The ring splits it so nothing is counted twice: price impact, the quoted fee, then the rest of the gap. The dark part is tolerance I have not used."

**Screen:** Tap 2x, 5x, then 10x in the size picker. Let the ring and the bars redraw each time.

**Voice-over, 0:55:**
"Now watch it as I size up. Two times, five times, ten times. Each size is its own quote, not an extrapolation. Anything that goes past my tolerance turns amber with a marker, and the bar marked 'binding' shows which reading set the total."

**Screen:** Scroll to the stress ladder and the breakdown table, then up to the size and tolerance controls. Type a tighter slippage tolerance, for example 0.5.

**Voice-over, 1:15:**
"The stress ladder puts sell and buy slippage side by side at every size, and the exit liquidity limit tells me the largest size that still clears my tolerance. Tighten the tolerance and the limit moves with it. It is a simulation, timestamped, and never a guarantee of execution."

## 1:35 to 2:15 · Wallet scan

**Screen:** Open Wallet. Connect a wallet, or paste a public address, and let the scan run.

**Voice-over, 1:35:**
"That is one token. The wallet scan does the same thing for everything I already hold. It reads the balances from Solana, prices them with CoinGecko, and quotes a sell of each of my twelve largest bags to USDC, using the same quote route and the same cost maths as the simulator."

**Screen:** The summary row (quoted shortfall, past your tolerance, not priced), then the per-bag list. Point at any amber row.

**Voice-over, 1:55:**
"Up top: the total quoted shortfall, and how many bags are past my tolerance. Here [N] of them would cost more than 1% to get out of today. And it is strictly read-only. It never asks the wallet to sign, send or approve anything."

## 2:15 to 2:45 · Bonk vs ATLAS

**Screen:** Back to Discover, tap "Compare Bonk with a thin token". Let both quotes land.

**Voice-over, 2:15:**
"Here is why it matters. Same size, a thousand dollars, same live Jupiter quote. Bonk on one side, Star Atlas on the other: a real, long-running game token whose DEX liquidity has thinned out."

**Screen:** The result headline and the two bars against the tolerance tick.

**Voice-over, 2:30:**
"Read the headline as it appears. For example: 'Selling US$1,000 of ATLAS costs [X] bps, against [Y] bps for Bonk.' One is inside my tolerance, the other is past it. Same click to buy. A very different exit."

(Example wording only. The live headline names both costs, says which side is past tolerance, and adds a multiple only when the cheaper side is large enough for a ratio to mean something.)

## 2:45 to 3:00 · Close

**Screen:** Discover, then a title card with the repository link.

**Voice-over:**
"ExitLens. Built on CoinGecko's on-chain data and live Jupiter quotes on Solana, during the Long Tail hackathon. It informs; it does not tell you to buy or sell. The code is open at github.com/witelistlabs/exitlens."

**On-screen text:** ExitLens · github.com/witelistlabs/exitlens · Data provided by CoinGecko

## Checks before export

- The total running time is 3:00 or under.
- No env values, keys, terminal output or devtools appear in any frame.
- Every spoken number matches what was on screen at that moment.
- The CoinGecko attribution at the foot of the screen is visible in at least one shot.
- Nothing is described as safe, guaranteed, or a recommendation to trade.
