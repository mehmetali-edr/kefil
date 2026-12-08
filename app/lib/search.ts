"use client";
// One search box in the top bar; pages that list things read it with useSearch().
import { useSyncExternalStore } from "react";

let q = "";
const subs = new Set<() => void>();
export function setSearch(v: string) {
  if (v === q) return;
  q = v;
  subs.forEach((f) => f());
}
export function useSearch(): [string, (v: string) => void] {
  const v = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => q,
    () => ""
  );
  return [v, setSearch];
}
