/**
 * What the recorder writes to events.jsonl, one event per line. mod/VsSeeker.cs is the writer,
 * and a test fails if the two disagree.
 *
 * Names are permanent: the file is never rewritten, so renaming one loses it from every match
 * already recorded. To add one, put it in the interface and in parseEvent.
 *
 * Every field is optional because the recorder leaves out anything it could not read.
 */
interface Recorded {
  match_id?: string;
  timestamp?: string;
  client_version?: string;
}

export interface MatchStart extends Recorded {
  event_type: "match_start";
  game_mode?: string;
  gameplay_type?: string;
  i_am_player1?: boolean;
  my_display_name?: string;
  my_elo?: number;
  my_exp?: number;
  my_deck?: string;
  my_decklist?: string;            // JSON: [id, name, count, section] for each card
  my_deck_wins?: number;
  my_deck_losses?: number;
  opponent_display_name?: string;
  opponent_elo?: number;
  opponent_exp?: number;
}

export interface MatchEnd extends Recorded {
  event_type: "match_end";
  result?: string;
  end_reason?: string;
  abbreviated?: boolean;
  duration_ms?: number;
  my_damage_dealt?: number;
  my_mvp_card?: string;
  opponent_damage_dealt?: number;
  opponent_mvp_card?: string;
  battle_log?: string;             // path to the match's text file
}

export interface SeasonRank extends Recorded {
  event_type: "season_rank";
  elo?: number;
  exp?: number;
  wins?: number;
  losses?: number;
  previous_match_exp_delta?: number;
  season?: number;
}

export type GameEvent = MatchStart | MatchEnd | SeasonRank;

// Each gives the value back if it is the right type, and undefined if not.
const asString = (v: unknown) => (typeof v === "string" ? v : undefined);
const asInteger = (v: unknown) => (Number.isInteger(v) ? (v as number) : undefined);
const asBoolean = (v: unknown) => (typeof v === "boolean" ? v : undefined);

/** One line as an event. Null if it is not one: blank, or still being written. */
export function parseEvent(line: string): GameEvent | null {
  let e: Record<string, unknown>;
  try { e = JSON.parse(line) ?? {}; } catch { return null; }
  const recorded = { match_id: asString(e.match_id), timestamp: asString(e.timestamp), client_version: asString(e.client_version) };

  switch (e.event_type) {
    case "match_start": return {
      event_type: "match_start", ...recorded,
      game_mode: asString(e.game_mode),
      gameplay_type: asString(e.gameplay_type),
      i_am_player1: asBoolean(e.i_am_player1),
      my_display_name: asString(e.my_display_name),
      my_elo: asInteger(e.my_elo),
      my_exp: asInteger(e.my_exp),
      my_deck: asString(e.my_deck),
      my_decklist: asString(e.my_decklist),
      my_deck_wins: asInteger(e.my_deck_wins),
      my_deck_losses: asInteger(e.my_deck_losses),
      opponent_display_name: asString(e.opponent_display_name),
      opponent_elo: asInteger(e.opponent_elo),
      opponent_exp: asInteger(e.opponent_exp),
    };
    case "match_end": return {
      event_type: "match_end", ...recorded,
      result: asString(e.result),
      end_reason: asString(e.end_reason),
      abbreviated: asBoolean(e.abbreviated),
      duration_ms: asInteger(e.duration_ms),
      my_damage_dealt: asInteger(e.my_damage_dealt),
      my_mvp_card: asString(e.my_mvp_card),
      opponent_damage_dealt: asInteger(e.opponent_damage_dealt),
      opponent_mvp_card: asString(e.opponent_mvp_card),
      battle_log: asString(e.battle_log),
    };
    case "season_rank": return {
      event_type: "season_rank", ...recorded,
      elo: asInteger(e.elo),
      exp: asInteger(e.exp),
      wins: asInteger(e.wins),
      losses: asInteger(e.losses),
      previous_match_exp_delta: asInteger(e.previous_match_exp_delta),
      season: asInteger(e.season),
    };
    default: return null;
  }
}
