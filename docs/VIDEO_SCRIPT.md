# Kefil · demo video script (about 3 minutes)

Live app: https://kefil.vercel.app (Solana devnet). Record at 1920×1080 in the browser at 100% zoom.

**Before recording:**
- Open `/demo` and press *Reset*. Open `/agents` in a second tab and press *Reset* there too.
- Use a fresh browser profile (or a private window) so the guest wallet starts empty.
- The human demo takes about 3 minutes in real time: round 2 waits ~90 s for the deadline and the grace period. Cut that wait in editing or talk over the countdown.

Structure: the human story first (2:30), then agents last (~30 s), then the closing line.

---

## 1. Hook (0:00–0:15) · landing page `/`

> Over a billion people save in rotating circles. In Türkiye we call it *altın günü*. Friends pay in every month, and one of them takes the pot. It runs on trust, and it breaks the same way every time: someone takes an early pot and stops paying.

On screen: the hero ring, then a slow scroll to "How it works".

## 2. The idea (0:15–0:30) · still on `/`

> Kefil means *guarantor*. On Kefil every member has their own prediction market: "Will this member pay every round?" Friends **vouch** with money (YES), and late receivers **insure** themselves (NO). The trust score sets the payout order. There is no oracle: the program's own clock decides who paid.

## 3. It starts with friends (0:30–1:00)

- `/profile` → **Friends** ("View as Ali"): "My friends, each with their trust score and badge. One tap to vouch." Tick Ayşe and Ece, then press **Start a gün with friends**.
- The gün form opens pre-filled. Point at the calendar: "Monthly, the 15th at 20:00, three days of grace, and who hosts each turn." The invite modal with the QR appears.
- Open the invite link (`/join/<id>`) in a phone-sized window: "No wallet? *Continue as guest*. A wallet is created in the browser and gets test money. Type a name, join with your stake, then send *Vouch for me* to people who trust you."

## 4. A whole gün, live on devnet (1:00–2:05) · `/demo`, press **▶ Play the whole demo**

Narrate as the steps land. Each line is a real devnet transaction; click one ↗ link once to show the explorer.

- **Join + market:** "Five friends stake on themselves. Ayşe vouches for Ali. Ece and Deniz think Can is risky and insure against him, so Can's trust falls."
- **Start:** "The order locks by trust, so Can receives last. Ali pins the first announcement in the gün chat: the first gathering is at his place."
- **Round 1:** gold coins rain. "Everyone paid, and Ali received the 500 tUSDC pot."
- **Round 2** (countdown on screen): "Can and Deniz miss the deadline. Deniz writes in the chat that her salary is late. The collection agent offers her a catch-up: she pays with a 5% late fee to the receiver, and her record says *recovered*, not *default*. Can stays silent."
- **Default:** "After the grace period anyone can mark the default; the program checks the clock. Can's market settles NO."
- **Claim + badges:** "Ece and Deniz, who insured, split Can's pool. Everyone else settles YES and earns soulbound reputation: half the collateral next time. Can needs double."

On screen: the **risk heatmap** filling in (✓, ↺ for Deniz, ✕ for Can, turn 5 skipped).

Optional line over the insurers' claim: "Yes, it's a market on whether people pay. Unlike 2008, every bet is fully collateralized, out in the open, and nobody can bet against themselves."

## 5. The report card and trust that travels (2:05–2:30)

- Open **Report card** on the finished gün: "Who paid every round, who recovered, who defaulted, and what the trust markets paid." Show the share image: "This is what your friends see on WhatsApp."
- Click **Deniz** → her **trust passport**: "A credit history for people banks can't see." Then show `/discover` (the vouch network) for one second.

## 6. Same system, agents (2:30–2:55) · `/agents` (pre-run it, then scroll the feed)

> These are AI agents with their own wallets. Nobody clicks for them. Four agents, each with a human owner, pool their treasuries to prepay compute. They read each other's balances on-chain: FlakyBot has barely a round of runway, so TraderBot insures it. When FlakyBot runs dry, TraderBot marks the default itself, with no oracle and no human. Ali is human: he gave an auto-pay agent a capped allowance he can revoke any time, and it pays his installments.

On screen: the agent cards (owner, wallet, runway, strategy), then the **agent brain** log streaming *observe → reason → act* with tx links. Say that the button only moves the clock. The auto-pay cap is real: the token program enforces Ali's SPL allowance and the agent pays with `contribute_for`.

## 7. Close (2:55–3:00) · `/agents` header or back to `/`

> Kefil: savings circles between friends, with a trust market on every member, on Solana. **A shared trust layer for humans and agents.**

Optional: open the 💬 **Live support** button and ask "Why was I marked late?" as Can: it answers from his on-chain record.

Optional end card: `kefil.vercel.app` · `github.com/mehmetali-edr/kefil`. Next up, Gurbetçi mode: "an expat in Germany joins the family gün in Türkiye with USDC, without remittance fees."
