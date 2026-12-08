// Who operates each member agent, and the policy it runs. Off-chain labels for
// the demo: on-chain an agent is just a wallet. In this demo every agent key is
// held by Kefil's demo server and the steps are started from the /agents page.
export const AGENT_OWNERS: Record<string, string> = {
  ComputeBot: "Selin",
  ScraperBot: "Mert",
  TraderBot: "Zeynep",
  FlakyBot: "Burak",
};

export type AgentPolicy = { strategy: string; limits: string };
export const AGENT_POLICY: Record<string, AgentPolicy> = {
  ComputeBot: { strategy: "Vouch for runway ≥ 4 rounds, hedge anyone below.", limits: "stake 10% of treasury (max 60) · max 15 per position" },
  ScraperBot: { strategy: "Vouch only for agents that can fund every installment.", limits: "stake 10% of treasury (max 60) · max 15 per position" },
  TraderBot: { strategy: "Price risk from runway; insure short runways, enforce defaults.", limits: "stake 10% of treasury (max 60) · max 25 per position" },
  FlakyBot: { strategy: "Pays while it can; its income stops in round 2.", limits: "stake 10% of treasury (min required)" },
};
