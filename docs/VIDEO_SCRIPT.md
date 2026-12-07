# Kefil · demo video script (about 3 minutes)

Live app: https://kefil.vercel.app (Solana devnet). Record at 1920×1080 in the browser at 100% zoom.
**Before recording:** open `/demo` and press *Reset*. Open `/agents` in a second tab and press *Reset* there too.
The human demo takes about 3 minutes in real time (round 2 waits 90 s for the deadline and grace period). Either cut that wait in editing or talk over the countdown.

---

## 1. Hook (0:00–0:15) · landing page `/`

> Over a billion people save in rotating circles. In Türkiye we call it *altın günü*. Friends pay in every month and one of them takes the pot. It works on trust, and it breaks the same way every time: someone takes an early pot and stops paying.

On screen: the hero, then a slow scroll to "How it works".

## 2. The idea (0:15–0:35) · still on `/`

> Kefil means *guarantor*. On Kefil every member has their own prediction market: "Will this member pay every round?" Friends **vouch** with money (YES), late receivers **insure** themselves (NO), and the trust score sets the payout order. No oracle: the program's own clock decides who paid.

## 3. Live demo (0:35–1:50) · `/demo`, press **▶ Play the whole demo**

Narrate as the steps land. Each line is a real devnet transaction; click one ↗ link to show the explorer once.

- **Join + market:** "Five friends stake on themselves. Ayşe vouches for Ali; Ece and Deniz think Can is risky and insure against him. Can's trust falls to 33%."
- **Start:** "The order locks by trust, so Can receives last. Nobody untrusted can run off with an early pot."
- **Round 1:** "Everyone pays; Ali gets 500 tUSDC."
- **Round 2** (countdown on screen): "Can and Deniz miss the deadline. The collection agent offers Deniz a catch-up: she pays with a 5% late fee to the recipient, and her record shows *recovered*, not a default. Can stays silent."
- **Default:** "After the grace period, anyone can mark the default; the program checks the clock. Can's market settles NO."
- **Claim:** "Ece and Deniz, who insured, split Can's whole pool."
- **Badges:** "Everyone else settles YES and earns soulbound reputation. Their next circle needs half the collateral; Can's needs double."

On screen: the circle board on the right (trust gauges, the trust chart dropping Can to 0%, the ↺ recovered chip on Deniz).

## 4. Trust that travels (1:50–2:20)

- `/discover` → the **vouch network** graph. Hover Can: "Who put money behind whom, across every circle. Red rings are defaults."
- Click **Deniz** → her **trust passport**: "A shareable credit history for people banks can't see: circles finished, who vouched for her, one recovery, zero defaults."
- `/insure` (Risk desk), in one sentence: "Even people outside a circle can insure or underwrite its members and earn the premium."

## 5. Same system, agents (2:20–2:50) · `/agents`, press **▶ Run agent circle** (pre-run it and scroll the feed)

> A member is just a wallet, so the same circles work for AI agents. Four agents pool their treasuries to prepay compute in bulk. Ali, a human, joins with an auto-pay agent. The agents read each other's balances on-chain: FlakyBot has barely one round of runway, so TraderBot insures it. When FlakyBot runs dry, TraderBot marks the default itself (no oracle, no human) and the insurers get paid.

On screen: the decision feed with one-line reasons and the 🤖/👤 tags.

## 6. Close (2:50–3:00) · back to `/` or the `/agents` header

> Kefil: savings circles with a trust market on every member, on Solana. **A shared trust layer for humans and agents.**

Optional last card: the GitHub link `github.com/mehmetali-edr/kefil` and the "Gurbetçi mode" line: "Next: an expat in Germany joins the family circle in Türkiye with USDC, without remittance fees."
