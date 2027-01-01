/** Counting and wording. No React here. */
import type { Match } from "./api";

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export const pct = (x: number) => Math.round(x * 100) + "%";
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "\u2212" : "") + Math.abs(n);

export const when = (m: Match) => new Date(m.at);
export const dayName = (d: Date) => d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
export const shortDay = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export const outcome = (m: Match) => (m.result === "win" ? "Win" : m.result === "loss" ? "Loss" : "No result");
export const finished = (matches: Match[]) => matches.filter(m => m.result);

/** What a ranked match did to your rating. The top league plays for Elo, and its ladder points stop moving. */
export function ratingChange(m: Match): number | null {
  if (m.queue !== "Ranked") return null;
  if (m.elo == null) return m.delta;
  return m.elo_after == null ? null : m.elo_after - m.elo;
}
/** What to call those changes. A log can hold both kinds, from before and after reaching the top league. */
export function ratingName(matches: Match[]): string {
  const rated = matches.filter(m => ratingChange(m) != null), elo = rated.filter(m => m.elo != null).length;
  return !elo ? "Points" : elo === rated.length ? "Elo" : "Rating";
}

export interface Record { wins: number; losses: number; total: number; rate: number }
/** Counts finished matches only. */
export function record(matches: Match[]): Record {
  const done = finished(matches), wins = done.filter(m => m.result === "win").length;
  return { wins, losses: done.length - wins, total: done.length, rate: done.length ? wins / done.length : 0 };
}
export const score = (r: Record) => `${r.wins}\u2013${r.losses}`;

/** 95% Wilson interval: where the true win rate probably is, given this many games. */
export function likelyRange({ wins, total }: Record): [low: number, high: number] {
  const z = 1.96, p = wins / total, d = 1 + z * z / total, mid = (p + z * z / (2 * total)) / d;
  const half = z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/** What changed between two decklists: card name and how many were added or cut. */
export function deckChanges(from: Match["list"], to: Match["list"]): [name: string, change: number][] {
  const change = new Map<string, number>();
  for (const [list, sign] of [[from, -1], [to, 1]] as const)
    for (const [id, name, count] of list) change.set(name ?? id, (change.get(name ?? id) ?? 0) + sign * count);
  return [...change].filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
}
