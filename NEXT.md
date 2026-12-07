# Kefil · where we stopped (2026-12-07, ~15:00 Istanbul)

## Done (all committed locally)
- Mobile polish
- Agent circle: humans + AI agents in one circle (`/agents`, `lib/agentCircle.ts`), auto-pay delegation, decision feed, 🤖/👤 tags. Ran 10/10 on devnet.
- Recovery plan: catch-up payment in the grace period (contribute + 5% late fee to the recipient, one tx), "↺ recovered" badge. Off-chain record in `.data/recoveries.json`. No program change (a post-grace catch-up would need a ~2.6 SOL upgrade). The demo now shows Deniz recovering; demo grace is 30 s. The demo ran 10/10.
- Notifications (first part): in-app feed with a 🔔 bell in the header (`lib/notify.ts`, `/api/notifications`, `components/Bell.tsx`). The collection agent diffs the chain state into reminders, catch-up offers, payouts, defaults, recoveries and completions. The feed has only been tested empty. Telegram is sent when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set; not tested yet.

## Remaining queue
1. Telegram: create a bot with @BotFather, add it to a group, get the chat id, set both env vars, then test.
2. Outside insurer panel: non-members give NO-side insurance across circles, with premiums and exposure shown.
3. Trust passport: `/passport/[wallet]`, a shareable "credit history for the unbanked" page for humans and agents.
4. Vouch network graph: who vouched for or insured whom. Edge color shows YES or NO; defaulted nodes are marked.
5. README: Gurbetçi mode (pitch only), plus the agent circle, recovery and notifications sections.
6. Demo video script (last).

## Deploy state
- GitHub: https://github.com/mehmetali-edr/kefil (public, main, pushed 2026-12-07 with Mali's approval).
- Vercel: LIVE at https://kefil.vercel.app (CLI deploy: `npx vercel deploy --prod` from the repo root; project root dir = app; env vars set via API). No GitHub integration, so pushes do not auto-deploy.
  - `KEFIL_KEYS` = the value in `.keys/vercel-env.txt` (demo keys, local only, never commit)
  - `NEXT_PUBLIC_KEFIL_RPC` = the value from `app/.env.local` (or https://api.devnet.solana.com)
  - `GEMINI_API_KEY` optional, can be added later
- After deploy, check /demo, /agents, /blink and dial.to unfurl of /api/actions/vouch.

## Resume
`cd app && npx next dev -p 3400`, then open `/demo` and `/agents`.
