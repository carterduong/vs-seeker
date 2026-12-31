/**
 * Matches, read from the recorder's files.
 *
 * events.jsonl is the record and is never rewritten. Labels and notes live in edits.json.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseLog, type ParsedLog } from "./log";
import { Problem } from "./problem";

type Json = Record<string, unknown>;
interface Edit { opponent_deck?: string; note?: string; hidden?: boolean }
type DeckCard = [id: string, name: string | null, count: number, section: string | null];

export interface Match {
  id: string; at: string; account: string; opponent: string; queue: string; mode: string | null;
  deck: string; list: DeckCard[]; version: string | null;
  result: "win" | "loss" | null; reason: string | null; ms: number | null;
  first: boolean | null; prizes: number | null; opp_prizes: number | null; turns: number | null; guess: string;
  points: number | null; points_after: number | null; delta: number | null;
  elo: number | null; elo_after: number | null; opp_points: number | null; opp_elo: number | null;
  opponent_deck: string; labelled: boolean; note: string; hidden: boolean;
}

const whole = (v: unknown) => (Number.isInteger(v) ? (v as number) : null);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const hash = (s: string, n: number) => createHash("sha1").update(s).digest("hex").slice(0, n);
const gone = () => new Problem("That match is not in the log.");

export class Store {
  private rev = "";
  private built: Match[] = [];
  private logs = new Map<string, ParsedLog>();
  private logPaths = new Map<string, unknown>();
  private readonly eventsPath: string;
  private readonly editsPath: string;

  constructor(private readonly folder: string) {
    this.eventsPath = path.join(folder, "events.jsonl");
    this.editsPath = path.join(folder, "edits.json");
  }

  revision(): string {
    return hash([this.eventsPath, this.editsPath].map(p => {
      const s = fs.statSync(p, { throwIfNoEntry: false });
      return s ? `${s.mtimeMs}-${s.size}` : "0";
    }).join("|"), 12);
  }

  matches(): Match[] {
    const rev = this.revision();
    if (rev !== this.rev) { this.built = this.build(); this.rev = rev; }
    return this.built;
  }

  detail(id: unknown) {
    const m = this.matches().find(m => m.id === id);
    if (!m) throw gone();
    const log = this.logs.get(m.id)!;
    return { race: log.race, cards: log.cards, log: this.logText(this.logPaths.get(m.id)) ?? "" };
  }

  edit(id: unknown, changes: Json): void {
    if (typeof id !== "string" || !this.matches().some(m => m.id === id)) throw gone();
    const edits = this.edits(), entry: Edit = { ...edits.get(id) };
    for (const key of ["opponent_deck", "note"] as const) {
      if (!(key in changes)) continue;
      const value = String(changes[key] ?? "").trim().slice(0, 4000);
      if (value) entry[key] = value; else delete entry[key];
    }
    if ("hidden" in changes) { if (changes.hidden) entry.hidden = true; else delete entry.hidden; }
    if (Object.keys(entry).length) edits.set(id, entry); else edits.delete(id);
    fs.mkdirSync(this.folder, { recursive: true });
    fs.writeFileSync(this.editsPath + ".tmp", JSON.stringify(Object.fromEntries(edits), null, 1));
    fs.renameSync(this.editsPath + ".tmp", this.editsPath);
  }

  private edits(): Map<string, Edit> {
    let raw: string;
    try { raw = fs.readFileSync(this.editsPath, "utf8"); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return new Map(); throw e; }
    // A damaged file throws here on purpose: carrying on would overwrite the person's notes.
    return new Map(Object.entries(JSON.parse(raw) as Record<string, Edit>));
  }

  private events(): Json[] {
    let raw: string;
    try { raw = fs.readFileSync(this.eventsPath, "utf8"); } catch { return []; }
    return raw.split("\n").flatMap(line => {
      try {
        const e: unknown = JSON.parse(line);
        return e && typeof e === "object" && !Array.isArray(e) ? [e as Json] : [];
      } catch { return []; }            // blank, or a line still being written
    });
  }

  private logText(file: unknown): string | null {
    if (typeof file !== "string") return null;
    // Only the file name is trusted, and only inside our own folder. Either separator, so a
    // folder copied from one system opens on the other.
    const name = file.split(/[\\/]/).pop()!;
    if (!name.endsWith(".txt")) return null;
    try { return fs.readFileSync(path.join(this.folder, "battlelogs", name), "utf8"); } catch { return null; }
  }

  private build(): Match[] {
    const starts = new Map<string, Json>(), ends = new Map<string, Json>(), ranks = new Map<string, Json>();
    for (const e of this.events()) {
      const id = e.match_id;
      if (typeof id !== "string") continue;
      if (e.event_type === "match_start") starts.set(id, e);
      else if (e.event_type === "match_end") ends.set(id, e);
      // Only a reading taken after the match ended describes it.
      else if (e.event_type === "season_rank" && ends.has(id) && !ranks.has(id)
        && String(e.timestamp) > String(ends.get(id)!.timestamp)) ranks.set(id, e);
    }
    const edits = this.edits();
    return [...starts]
      .map(([id, s]) => this.row(id, s, ends.get(id) ?? {}, ranks.get(id) ?? {}, edits.get(id) ?? {}))
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }

  private row(id: string, s: Json, e: Json, rank: Json, edit: Edit): Match {
    const me = text(s.my_display_name), opp = text(s.opponent_display_name);
    if (!this.logs.has(id) || this.logPaths.get(id) !== e.battle_log) {
      this.logs.set(id, parseLog(this.logText(e.battle_log), me, opp));
      this.logPaths.set(id, e.battle_log);
    }
    const log = this.logs.get(id)!, last = log.race.at(-1);
    let list: DeckCard[] = [];
    try {
      const cards: unknown = JSON.parse(text(s.my_decklist) || "[]");
      if (Array.isArray(cards)) list = cards.filter(Array.isArray).map(c => c.slice(0, 4) as DeckCard);
    } catch { /* no list */ }
    return {
      id, at: String(s.timestamp ?? ""), account: me, opponent: opp,
      queue: text(s.gameplay_type) || "Unknown", mode: text(s.game_mode) || null,
      deck: text(s.my_deck) || "Unnamed deck", list,
      version: list.length ? hash(list.map(c => `${c[0]} ${c[2]}`).sort().join(","), 8) : null,
      result: e.result === "win" || e.result === "loss" ? e.result : null,
      reason: text(e.end_reason) || null, ms: whole(e.duration_ms),
      first: log.went_first, prizes: last?.me ?? null, opp_prizes: last?.opp ?? null,
      turns: log.race.length || null, guess: log.guess,
      points: whole(s.my_exp), points_after: whole(rank.exp), delta: whole(rank.previous_match_exp_delta),
      elo: whole(s.my_elo),
      // An unplaced player reads as 1500, so a rating only counts if there was one before.
      elo_after: s.my_elo ? whole(rank.elo) || null : null,
      opp_points: whole(s.opponent_exp), opp_elo: whole(s.opponent_elo),
      opponent_deck: edit.opponent_deck || log.guess, labelled: !!edit.opponent_deck,
      note: edit.note ?? "", hidden: !!edit.hidden,
    };
  }
}

const COLUMNS = ["at", "account", "queue", "deck", "opponent", "opponent_deck", "result", "first", "prizes", "opp_prizes",
  "turns", "ms", "points", "points_after", "elo", "elo_after", "note"] as const;

export function toCsv(matches: Match[]): string {
  const cell = (v: unknown) => {
    let s = v == null ? "" : String(v);
    // Names come from other players. Keep spreadsheets from running one as a formula.
    if (typeof v === "string" && /^[=+\-@\t]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [COLUMNS.join(","), ...matches.filter(m => !m.hidden).map(m => COLUMNS.map(c => cell(m[c])).join(","))].join("\r\n") + "\r\n";
}
