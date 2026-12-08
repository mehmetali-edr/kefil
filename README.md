# Kefil — savings circles with a trust market on every member

> *Kefil* is Turkish for **guarantor**: the friend who signs for you.

Kefil is a rotating savings circle (Turkish *altın günü*, ROSCA, tontine, susu, chit fund, tanda) on Solana where **every member has a binary prediction market**: *"Will this member pay every installment?"* Friends vouch for each other with money, members who receive the pot late insure themselves, and the program's own clock decides who paid. No oracle, no bank.

Built for the Solana **Perps & Prediction Markets** hackathon. Runs on **devnet** with a mock USDC token (`tUSDC`). No real money.

**Live app:** https://kefil.vercel.app · **Watch a gün play out:** https://kefil.vercel.app/demo · **Agents:** https://kefil.vercel.app/agents
**Program (devnet):** [`BStTEAUCZJ165vRZ7GNCMUq3GxwyDLrjwnCMVyDozyD2`](https://explorer.solana.com/address/BStTEAUCZJ165vRZ7GNCMUq3GxwyDLrjwnCMVyDozyD2?cluster=devnet) · **Code:** https://github.com/mehmetali-edr/kefil

No wallet needed to try it: every page that asks you to act offers **Continue as guest** (a devnet wallet made in your browser and funded with test money).

![Kefil home](docs/screenshots/home.jpg)

---

## The problem

Over a billion people save in rotating circles. A group of friends pays a fixed amount every week or month; each round one of them takes the whole pot. It works because people trust each other, and it breaks in one predictable way: **someone takes an early pot and stops paying**. The people at the end of the line carry all the risk, and the only enforcement is social pressure.

Existing on-chain circles move the money onto a blockchain but keep the same trust problem. Trust is still invisible, unpriced and unhedgeable.

## The idea

Make trust a market.

1. **Join with skin in the game.** Every member puts a *self-stake* on themselves. It opens the YES side of their own market.
2. **Friends vouch, late receivers insure.** Vouching = buying YES on a member. Insurance = buying NO. Each member's **trust score = YES pool ÷ (YES + NO)**, live and public.
3. **Trust sets the payout order.** When the circle starts, the order is locked: highest trust receives first, lowest receives last. A weak score means you wait longest, so the least trusted member receives last.
4. **The clock settles it, no oracle.** If a member hasn't paid a round after *deadline + grace period*, **anyone** can call `mark_default`; the program checks the cluster clock. The member's market settles **NO** and insurers split the whole pool (self-stake + vouches). If the circle completes, every remaining market settles **YES** and backers split the pool.
5. **Reputation travels.** Every wallet has a soulbound Reputation account. Completing a circle halves your next required self-stake (down to a quarter); a default doubles it.

Parimutuel pools: the winning side splits the total pool pro rata. If nobody took the winning side, everyone is refunded.

> **Known limits (v1)**
> - If nobody hedged (bought NO), a defaulting member gets their own stake back.
> - A NO position can still be opened after deadline + grace, in the same transaction as `mark_default`. There is no trading cutoff yet.
> - The self-stake (20–40 tUSDC) is small compared to an early pot (500), so running off with an early pot can still pay.
> - Trust is a ratio, so tiny NO positions can move the payout order.
> - Reputation is per wallet; a new wallet starts from zero.
>
> Planned v2: trading cutoff, stake to short members, exposure-based stake, World ID–bound reputation.

## Worked example (this is the demo)

Five friends: Ali, Ayşe, Can, Deniz, Ece. **100 tUSDC** per round, 5 rounds, pot = **500 tUSDC**.

| Member | Self-stake | Vouched by | Insured against by | Trust |
|---|---|---|---|---|
| Ali | 40 | Ayşe 30 | | 100% |
| Ayşe | 30 | Ali 20 | | 100% |
| Can | 20 | | Ece 30, Deniz 10 | **33%** |
| Deniz | 25 | Ece 15 | | 100% |
| Ece | 20 | Deniz 10 | | 100% |

Order locks as **Ali → Ayşe → Deniz → Ece → Can**.

- Round 1: everyone pays, Ali receives 500.
- Round 2: Can and Deniz both miss the 60 s deadline. During the 30 s grace period the collection agent offers a catch-up. Deniz pays 100 plus a 5 tUSDC late fee to Ayşe and is marked **↺ recovered**. Can stays silent. After the grace period `mark_default(Can)` succeeds and his market settles **NO**: the pool is 60 (20 YES + 40 NO). **Ece receives 45, Deniz 15.** Ayşe receives a 400 pot.

(On devnet the demo has run many times, so Can already has a default on record. His required self-stake is now doubled to 40, which makes the live pool 80: Ece +60, Deniz +20.)
- Rounds 3–4: Deniz and Ece receive 400 each. Round 5 (Can's) is skipped: nobody pays into a pot with no one to receive it. Circle completes.
- Ali, Ayşe, Deniz and Ece settle **YES**, get their stakes and vouches back, and their Reputation shows +1 completed circle. Can's shows +1 default: next time his self-stake is doubled.

## Outside insurers: the Risk Desk

You do not have to be in a gün to price it. On the Risk Desk (`/insure`) anyone outside the circle can **Insure** a member, buying NO and getting paid if that member defaults, or **Underwrite** them, buying YES and earning the hedgers’ stakes when the member pays. This brings extra liquidity and a price from people with no stake in the friendship. The desk shows your open exposure, premium earned and cover paid out.

![Risk desk](docs/screenshots/risk-desk.jpg)

## Made for friends: the social layer

Altın günü happens between friends, so the whole loop, from inviting people to settling the last turn, lives in the app. Every piece of it is on-chain: signed memos and 0-lamport transfers keep friendships, invites, chat and names in the wallets' and circles' own transaction history. There is no database, and nothing is lost between serverless instances.

- **A real calendar.** Weekly, every two weeks or monthly. You pick the first payment day and time, the time zone, the grace period, where you meet and who hosts each turn. The calendar shows each turn's receiver, host, status and countdown. (Demo circles fast-forward: 1 minute on-chain = 1 month.)
- **Invite link + QR** (`/join/<id>`). Friends see the calendar, the members, the open seats and their own required stake, then join in one tap. The WhatsApp/X preview is a generated card.
- **Guest wallet.** No Phantom? *Continue as guest* creates a devnet keypair in the browser, funds it from the faucet and signs locally. Your name travels with your join as a memo.
- **Friends** (on *Reputation*). Your personal friend link and QR (`/friend/<wallet>`), add people by name or wallet address, and requests the other side accepts (two signed memos = friends). Each friend shows their Kefil score, badge and passport, with a one-tap **Vouch**. Tick friends and **Start a gün with friends**: the form opens pre-filled and they get the invite on their own Friends page.
- **Vouch for me.** After joining you get a link + QR to send to people who trust you. It opens the vouch Blink, which works with a guest wallet too.
- **Gün chat and host announcements.** Members talk on the gün page. The organizer and the current turn's host can pin an announcement ("first gathering at Ali's, Ayşe brings börek"). Messages are memos signed by members; anyone else's are ignored.
- **Pot payout.** When a turn pays out, gold coins rain and the app names who received the pot. (Add `?celebrate=1` to a circle link to replay it.)
- **Risk heatmap.** Members × turns. Past turns show paid / paid late / missed / skipped. Open turns are shaded by the market-implied default risk, and the pot receiver is ringed in gold.
- **Report card** (`/circle/<id>/report`). At the end: who paid every round, who recovered, who defaulted, what the trust markets paid and who earned a badge. Its share image is generated on the fly.

| | |
|---|---|
| ![Friends](docs/screenshots/friends.jpg) | ![Invite page](docs/screenshots/join.jpg) |
| ![Gün calendar](docs/screenshots/calendar.jpg) | ![Gün chat](docs/screenshots/chat.jpg) |
| ![Risk heatmap](docs/screenshots/heatmap.jpg) | ![Pot payout](docs/screenshots/payout.jpg) |

![Report card share image](docs/screenshots/report-card-og.png)

## Risk and collection agents

Two agents read **only on-chain state**. A deterministic rule engine computes every number and status; Google Gemini (free tier, optional via `GEMINI_API_KEY`) only rewrites the wording. If Gemini is unavailable, the rules still answer.

- **Risk agent** – per member: trust score, YES vs NO, self-stake vs minimum, reputation (completed / defaults), whether they already received the pot, late payment. Raises an **early warning** when a trust score drops fast (sudden insurance buying) and suggests actions: add collateral, move later in the order, vouch or insure.
- **Collection agent** – tracks who has paid the current round, drafts friendly reminders before the deadline, switches tone in the grace period, and explains exactly what happens on default.

## More features

- **Trusted members & recommendations** (`/discover`): every wallet is ranked off-chain from its on-chain Reputation account and markets (completed circles, defaults, average trust, vouches received). Circles that are still filling get a "Recommended for this circle" panel with a Risk-agent reason, a **▲ rising** badge for wallets that just completed a circle, and the reduced self-stake they would need ("only 5 tUSDC instead of 20 thanks to reputation"). Demo personas accept an invite with a real `join` transaction.
- **Vouch Blink** (Solana Actions): `GET/POST /api/actions/vouch?circle=…&member=…` returns Blink metadata and a ready-to-sign vouch transaction (first-time vouchers get a small tUSDC gift co-signed by the server). `/actions.json` is served at the root. Each member card has *Share Blink* (WhatsApp, X, dial.to). On localhost the in-app `/blink` page renders the same Action; dial.to and X unfurl it once the app is publicly hosted.
- **Live trust chart**: each circle's transactions are read from the chain, the Kefil instructions are decoded and replayed, and every member's YES price is plotted after each event (vouches lift it, insurance lowers it, a default drops it to 0%). Hover for a crosshair readout; a table view is one click away.
- **Gold-indexed installments** (`app/lib/gold/`, standalone module): open a circle whose installment is fixed in grams of gold. The tUSDC amount is computed from the live CoinGecko PAX Gold price (cached 5 min, falls back to the last good price). The circle page shows grams, the locked tUSDC amount and today's value. *Data by CoinGecko.* Per-round repricing would need one small admin instruction in the program; today the price is locked when the circle opens.

- **Recovery plan**: miss the deadline and the collection agent offers a catch-up. You pay the installment plus a 5% late fee to that round's recipient, in one transaction, during the grace period. Your market stays on track to settle YES and your record shows **↺ recovered** instead of a default. The demo shows it: Deniz forgets round 2 and catches up, Can does not. A catch-up after the grace period would need one more program instruction.
- **Notifications**: the collection agent watches every circle and writes reminders, catch-up offers, payouts and defaults into the in-app feed (🔔). If `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set, the same messages also go to a Telegram group.
- **Trust passport** (`/passport/<wallet>`): one shareable link per wallet. It shows every circle the wallet was in, who vouched for it, whom it vouched for, a trust-per-circle chart, defaults and recoveries. A **credit history for the unbanked**, read only from public accounts. It works the same for humans and agents.
- **Vouch network** (on *Trusted members*): a graph of who put money behind whom across all circles. Vouches are solid green, insurance is dashed coral, and defaulted wallets are ringed.
- **Risk desk** (`/insure`): wallets outside a circle can still price its members. *Insure* (NO) pays out on a default. *Underwrite* (YES) earns the insurers' stakes as a premium when the member pays. The desk shows open exposure, premiums earned and cover paid out.

- **Live support** (💬 on every page): an assistant that knows Kefil and reads the asker's own circles on-chain, so it can answer "why was I marked late?" with the actual round, deadline and grace period. Gemini words the answer when available; a rule engine answers otherwise. **Talk to a human** opens a ticket with the wallet, the on-chain status and the chat attached.

## More screens

| | |
|---|---|
| ![A completed gün](docs/screenshots/circle.jpg) | ![Report card](docs/screenshots/report.jpg) |
| ![Trust passport](docs/screenshots/passport.jpg) | ![Trusted members and the vouch network](docs/screenshots/discover.jpg) |
| ![Risk desk](docs/screenshots/risk-desk.jpg) | ![Agents](docs/screenshots/agents.jpg) |
| ![Agent brain: observe, reason, act](docs/screenshots/agent-brain.jpg) | ![Live support](docs/screenshots/support.jpg) |

## Humans and agents on one trust layer

On Kefil a member is just a wallet, and the program doesn't know or care who holds the key. The `/agents` showcase runs a real circle on devnet with four agents (ComputeBot, ScraperBot, TraderBot, FlakyBot) and one human, Ali, whose installments are paid by an auto-pay agent. The agents are rule-based bots with their own keypairs and real devnet transactions. No LLM makes their decisions; Gemini only writes explanations and support answers.

- Each agent sizes its stake from its own treasury. It reads the other agents' on-chain balances ("runway") and decides whether to vouch or insure.
- Ayşe, a human, vouches for an agent.
- When FlakyBot's income dries up, TraderBot sees it on-chain, raises its hedge, and after the grace period calls `mark_default` itself.

The `/agents` page shows each agent as a terminal card with its owner, wallet, budget and runway, its one-line strategy and its limits. A live **agent brain** log streams every decision as *observe* (the on-chain data it read) → *reason* → *act* (the transaction it signed, with an explorer link). The page's button only advances the simulation clock; the agents decide what happens in each week.

**Real auto-pay with a spending cap.** A member signs an SPL `approve` that lets the Kefil auto-pay agent spend up to a cap from the member's own token account. The agent pays due installments with `contribute_for`, signing with its own key. The token program enforces the cap, the money never leaves the member's wallet until a payment, and `revoke` ends it at any time. Anyone can turn it on from **Profile → Auto-pay**; in the agent circle Ali uses it. Kefil holds no custody.

What is real and what is a demo shortcut: every agent has its own devnet wallet, decides from on-chain data with a fixed rule-based policy (no LLM), and every action is a real transaction. Each owner (ComputeBot → Selin, ScraperBot → Mert, TraderBot → Zeynep, FlakyBot → Burak) grants their bot a revocable on-chain SPL `approve` of 100 tUSDC. The bots' keys and the owners' demo keys are held by the Kefil demo server.

Honest agents earn the same soulbound reputation as people. **A shared trust layer for humans and agents.**

## Business model

**The gün itself is free.** Joining, paying and receiving the pot cost nothing but Solana fees. Kefil takes **1% of trust-market winnings** (profit only, never the stake you put in) when a winner claims. The fee is enforced by the program (`FEE_BPS = 100` in `claim`) and goes to the on-chain Kefil treasury. It is the same whichever side wins, so Kefil has no stake in anyone defaulting.

## Why this isn't 2008

A market on whether someone will pay their debts sounds like 2008. In 2008, loans were bundled and sold as safe, bets on them were made with borrowed money, and no one could see who held the risk. Kefil is built the other way round:

- **Fully collateralized.** Every YES and NO is real tUSDC in the circle's vault. No leverage, no synthetic exposure.
- **Unbundled and transparent.** One market per person, in one circle, readable by anyone on-chain. Nothing is repackaged.
- **No self-insurance.** The program rejects a member who tries to buy NO on their own market from their own wallet (`SelfInsurance`).
- **Settled by the clock, not by a rating agency.** Payment records and `Clock::unix_timestamp` decide the outcome.

## Roadmap: Gurbetçi mode

Millions of Turkish families have someone working abroad (*gurbetçi*). Today, joining the family's gold day from Germany means bank transfers, fees and delays. With Kefil the expat joins the family circle in Türkiye with USDC from anywhere. The installment arrives in seconds for a fraction of a cent, the trust market works across borders, and the gold-indexed mode keeps the circle in grams. It needs no new mechanism, only real USDC on mainnet and a local off-ramp.

## Prior art and what is new

- On-chain ROSCAs exist: **WeTrust** (Ethereum, 2017), **Koopaa** and other savings-circle dApps. They put contributions on-chain, but trust stays social and unpriced.
- Prediction markets exist (Polymarket, Drift BET, Hedgehog…), but they need oracles and are about public events.

**Kefil's novelty:** a **per-member trust market inside the circle** whose result is settled **without an oracle** (the program checks the clock against each member's own payment record), and whose prices **drive the payout order**. Insurance for late receivers and a portable, soulbound reputation that changes your collateral fall out of the same mechanism.

## Why Solana

- Weekly 100-dollar contributions only make sense when a transaction costs a fraction of a cent.
- One market account per member is cheap.
- The cluster clock (`Clock::unix_timestamp`) is the oracle for deadlines.
- A soulbound PDA per wallet is composable reputation any app can read.

## Architecture

```
programs/kefil/src/lib.rs     Anchor program (one file)
app/                          Next.js 16 app (UI, API routes, agents, demo runner)
  lib/chain.ts                PDAs, types, shared helpers
  lib/server.ts               server-side reads (cached) and instruction builders
  lib/agents.ts               risk + collection agents (rules, optional Gemini)
  lib/demo.ts                 10-step scripted demo with 5 server-held devnet wallets
  lib/agentCircle.ts          the agents' circle (/agents)
  lib/autopay.ts              auto-pay agent: SPL allowance + contribute_for
  lib/support.ts              live support assistant (on-chain context, optional Gemini) and tickets
  lib/schedule.ts             gün calendar (schedule memo in the create transaction)
  lib/memos.ts                schedules, recoveries and names read back from memos
  lib/friends.ts, chat.ts     friend graph, invites and gün chat from signed memos
  lib/actor.ts                connected wallet or browser guest wallet
  lib/report.ts               end-of-gün report card (+ /api/og/* share images)
scripts/                      build, test, deploy, seed (devnet)
tests/kefil.ts                end-to-end test of the whole demo story
```

**Accounts**

| Account | Seeds | Holds |
|---|---|---|
| `Circle` | `["circle", id]` | contribution, round length, grace, min stake, members, locked order, current round, pot |
| vault (token) | `["vault", circle]` | contributions and both sides of every market |
| `Market` | `["market", circle, member]` | self-stake, YES/NO pools, paid-rounds bitmask, defaulted, outcome |
| `Position` | `["position", market, owner]` | one trader's YES/NO on one member |
| `Reputation` | `["reputation", wallet]` | circles joined/completed, defaults, total contributed (soulbound) |

**Instructions:** `create_circle`, `join`, `vouch`, `insure`, `start_circle`, `contribute`, `contribute_for` (a delegate pays for a member within the member's SPL allowance), `mark_default`, `payout`, `resolve_market`, `claim` (1% fee on winnings to the treasury). `insure` rejects a member insuring against themselves.

Design notes: the payout round is cancelled (contributions refunded via `claim`) if its recipient defaults during it; rounds whose recipient already defaulted are skipped. Trading closes when a member defaults or the circle completes. Everything social (calendar, names, friends, invites, chat, recoveries) is a Memo-program note in a transaction that touches the circle or the wallets involved. It is read back with `getSignaturesForAddress`, and the sender is checked against the transaction's signers.

## Run it

Requirements: Rust 1.89, Solana CLI, Anchor 1.2.2 (in WSL on Windows), Node 22+.

```bash
# program
bash scripts/build.sh                 # anchor build (creates the program keypair on first run)
bash scripts/test.sh                  # full demo story on a local validator
bash scripts/deploy.sh                # deploy to devnet

# seed devnet: tUSDC mint, 5 demo wallets, a showcase circle
node scripts/seed-devnet.mjs          # writes app/lib/chain-config.json

# app
cd app
cp ../target/idl/kefil.json lib/idl/kefil.json
echo "GEMINI_API_KEY=..." >> .env.local   # optional
npm install && npx next dev -p 3400
```

Live: **https://kefil.vercel.app** (devnet). Locally open `http://localhost:3400/demo` and press **Play**. Connect Phantom (devnet) to vouch or insure with your own wallet; the Reputation page has a tUSDC faucet.

## Disclaimer

Hackathon prototype on devnet. Not audited. Not financial advice.
