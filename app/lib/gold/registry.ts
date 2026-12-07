// Which circles are gold-indexed (off-chain metadata, keyed by circle id).
import "server-only";
import fs from "node:fs";
import path from "node:path";
import seed from "../seed-data/gold-circles.json";

export type GoldCircle = { id: number; grams: number; usdPerGramAtCreate: number; createdAt: number };
const FILE = path.join(process.env.VERCEL ? "/tmp/kefil-data" : path.resolve(process.cwd(), ".data"), "gold-circles.json");

export function readGold(): GoldCircle[] {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return seed as GoldCircle[];
  }
}
export function addGold(g: GoldCircle) {
  const list = readGold().filter((x) => x.id !== g.id);
  list.push(g);
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(list, null, 2));
}
