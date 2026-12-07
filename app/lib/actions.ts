// Solana Actions helpers (the spec behind Blinks). Devnet only.
export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": `solana:${DEVNET_GENESIS}`,
  "Content-Type": "application/json",
};
export const actionJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: ACTION_HEADERS });

export function vouchActionUrl(origin: string, circle: number, member: string) {
  return `${origin}/api/actions/vouch?circle=${circle}&member=${member}`;
}
/** dial.to renders any public Action URL as a Blink. */
export function dialUrl(actionUrl: string) {
  return `https://dial.to/?action=${encodeURIComponent("solana-action:" + actionUrl)}&cluster=devnet`;
}
