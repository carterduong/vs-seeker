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
const text = (v: unknown) => (typeof v === "string" ? v : undefined);
const whole = (v: unknown) => (Number.isInteger(v) ? (v as number) : undefined);
const flag = (v: unknown) => (typeof v === "boolean" ? v : undefined);

/** One line as an event. Null if it is not one: blank, or still being written. */
export function parseEvent(line: string): GameEvent | null {
  let e: Record<string, unknown>;
  try { e = JSON.parse(line) ?? {}; } catch { return null; }
  const recorded = { match_id: text(e.match_id), timestamp: text(e.timestamp), client_version: text(e.client_version) };

  switch (e.event_type) {
    case "match_start": return {
      event_type: "match_start", ...recorded,
      game_mode: text(e.game_mode),
      gameplay_type: text(e.gameplay_type),
      i_am_player1: flag(e.i_am_player1),
      my_display_name: text(e.my_display_name),
      my_elo: whole(e.my_elo),
      my_exp: whole(e.my_exp),
      my_deck: text(e.my_deck),
      my_decklist: text(e.my_decklist),
      my_deck_wins: whole(e.my_deck_wins),
      my_deck_losses: whole(e.my_deck_losses),
      opponent_display_name: text(e.opponent_display_name),
      opponent_elo: whole(e.opponent_elo),
      opponent_exp: whole(e.opponent_exp),
    };
    case "match_end": return {
      event_type: "match_end", ...recorded,
      result: text(e.result),
      end_reason: text(e.end_reason),
      abbreviated: flag(e.abbreviated),
      duration_ms: whole(e.duration_ms),
      my_damage_dealt: whole(e.my_damage_dealt),
      my_mvp_card: text(e.my_mvp_card),
      opponent_damage_dealt: whole(e.opponent_damage_dealt),
      opponent_mvp_card: text(e.opponent_mvp_card),
      battle_log: text(e.battle_log),
    };
    case "season_rank": return {
      event_type: "season_rank", ...recorded,
      elo: whole(e.elo),
      exp: whole(e.exp),
      wins: whole(e.wins),
      losses: whole(e.losses),
      previous_match_exp_delta: whole(e.previous_match_exp_delta),
      season: whole(e.season),
    };
    default: return null;
  }
}
