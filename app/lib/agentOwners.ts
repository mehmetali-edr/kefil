// Who owns each member agent, and the policy it runs. On-chain an agent is just a
// wallet; the owner link is an SPL approve (owner's tUSDC account → bot, capped at
// OWNER_LIMIT, revocable), granted in the agent circle's setup step. In this demo every agent key is
// held by Kefil's demo server and the steps are started from the /agents page.
export const AGENT_OWNERS: Record<string, string> = {
  ComputeBot: "Selin",
  ScraperBot: "Mert",
  TraderBot: "Zeynep",
  FlakyBot: "Burak",
};

/** Spending limit each owner grants its bot with an SPL approve on the owner's own tUSDC account. */
export const OWNER_LIMIT = 100;

export type AgentPolicy = { strategy: string; limits: string; category: string };
export const AGENT_POLICY: Record<string, AgentPolicy> = {
  ComputeBot: { strategy: "Vouch for runway ≥ 4 rounds, hedge anyone below.", limits: "stake 10% of treasury (max 60) · max 15 per position", category: "Compute" },
  ScraperBot: { strategy: "Vouch only for agents that can fund every installment.", limits: "stake 10% of treasury (max 60) · max 15 per position", category: "Data" },
  TraderBot: { strategy: "Price risk from runway; insure short runways, enforce defaults.", limits: "stake 10% of treasury (max 60) · max 25 per position", category: "Trading" },
  FlakyBot: { strategy: "Pays while it can; its income stops in round 2.", limits: "stake 10% of treasury (min required)", category: "Services" },
};
