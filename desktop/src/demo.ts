/** Sample matches, for looking around before installing anything. All invented. */
import fs from "node:fs";
import path from "node:path";
import type { GameEvent } from "./events";

const LIST: [string, string, number, string][] = [
  ["sv6_128", "Dreepy", 4, "Pokemon"], ["sv6_129", "Drakloak", 4, "Pokemon"], ["sv6_130", "Dragapult ex", 3, "Pokemon"],
  ["sv8-5_35", "Duskull", 2, "Pokemon"], ["sv8-5_37", "Dusknoir", 1, "Pokemon"], ["sv8-5_4", "Budew", 1, "Pokemon"],
  ["sv5_144", "Buddy-Buddy Poffin", 4, "Item"], ["sv1_196", "Ultra Ball", 3, "Item"], ["sv1_191", "Rare Candy", 2, "Item"],
  ["sv6-5_61", "Night Stretcher", 2, "Item"], ["me1_114", "Boss's Orders", 3, "Supporter"], ["me1_119", "Lillie's Determination", 4, "Supporter"],
  ["sv2_185", "Iono", 2, "Supporter"], ["sv10_178", "Team Rocket's Watchtower", 2, "Stadium"],
  ["sve_5", "Basic Psychic Energy", 4, "Energy"], ["sve_2", "Basic Fire Energy", 3, "Energy"]];

/** Opponents: basic, evolution, attack, your chance of a win, share of the field. */
const FIELD: { basic: string; evo?: string; attack?: string; odds: number; share: number }[] = [
  { basic: "(sv1_84) Ralts", evo: "(sv1_86) Gardevoir ex", attack: "Miracle Force", odds: .42, share: 5 },
  { basic: "(sv4_138) Gimmighoul", evo: "(sv4_139) Gholdengo ex", attack: "Make It Rain", odds: .55, share: 5 },
  { basic: "(sv3-5_4) Charmander", evo: "(sv3_125) Charizard ex", attack: "Burning Darkness", odds: .64, share: 4 },
  { basic: "(sv6_128) Dreepy", evo: "(sv6_130) Dragapult ex", attack: "Phantom Dive", odds: .5, share: 4 },
  { basic: "(sv10_134) Impidimp", evo: "(sv10_136) Grimmsnarl ex", attack: "Shadow Bullet", odds: .38, share: 3 },
  { basic: "(sv7_50) Joltik", evo: "(sv7_51) Galvantula ex", attack: "Fulgurite", odds: .6, share: 1 },
  { basic: "(sv8-5_4) Budew", odds: .8, share: 1 }];
const NAMES = ["Marrow", "tinlid", "Oskar_P", "KitsuneRow", "benched99", "Halcyon", "PaleMoss", "rudderless", "Vesper", "nineof60"];

function seeded(a: number) {        // mulberry32: the same sample every time
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function writeDemo(folder: string, now = Date.now()): void {
  const rnd = seeded(9), int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T>(xs: T[]) => xs[int(0, xs.length - 1)]!;
  const field = FIELD.flatMap(f => Array<typeof f>(f.share).fill(f));
  fs.mkdirSync(path.join(folder, "battlelogs"), { recursive: true });
  const events: GameEvent[] = [];
  let points = 212, at = now - 24 * 864e5;

  for (let n = 0; n < 74; n++) {
    at += (rnd() < .75 ? int(9, 22) : int(700, 2000)) * 60_000;
    if (at > now) break;
    const them = pick(NAMES), foe = pick(field), first = rnd() < .5, short = !foe.evo || rnd() < .16;
    let won = rnd() < foe.odds + (n > 40 ? .05 : 0);
    const cards = LIST.map(c => [...c] as typeof c);
    if (n > 25) { cards[12]![2] = 1; cards[7]![2] = 4; }
    if (n > 48) { cards[5]![2] = 2; cards[13]![2] = 1; }

    const log = ["Setup", "Ash won the coin toss.", `Ash decided to go ${first ? "first" : "second"}.`,
      "Ash played (sv6_128) Dreepy to the Active Spot.", `${them} played ${foe.basic} to the Active Spot.`, ""];
    let a = 0, b = 0;
    for (let t = 0; t < (short ? 3 : 22) && a < 6 && b < 6; t++) {
      const mine = (t % 2 === 0) === first, who = mine ? "Ash" : them;
      log.push(`${who}'s Turn`, `${who} drew a card.`);
      if (!mine && t < 6) log.push(`${who} played (sv5_144) Buddy-Buddy Poffin.`, `- ${who} drew 2 cards and played them to the Bench.`, `   - ${foe.basic}, ${foe.basic}`);
      if (!mine && foe.evo && t >= 2 && t <= 4) log.push(`${who} evolved ${foe.basic} to ${foe.evo} on the Bench.`);
      if (t > 2 && !short && rnd() < (mine === won ? .78 : .42)) {
        const take = pick([1, 1, 2, 2]), got = Math.min(6, (mine ? a : b) + take);
        if (mine) { a = got; log.push(`Ash's (sv6_130) Dragapult ex used Phantom Dive on ${them}'s ${foe.basic} for 200 damage.`, `${them}'s ${foe.basic} was Knocked Out!`); }
        else { b = got; log.push(`${who}'s ${foe.evo} used ${foe.attack} on Ash's (sv6_129) Drakloak for 190 damage.`, "Ash's (sv6_129) Drakloak was Knocked Out!"); }
        log.push(`${who} took ${got === 6 ? "all of their Prize cards" : take === 1 ? "a Prize card" : "2 Prize cards"}.`);
      }
      log.push("");
    }
    if (a === 6 || b === 6) won = a === 6;
    log.push(a === 6 || b === 6 ? "All Prize cards taken." : `${won ? them : "Ash"} conceded.`);

    const id = `demo:${String(n).padStart(3, "0")}`, file = path.join(folder, "battlelogs", id.replace(":", "_") + ".txt");
    fs.writeFileSync(file, log.join("\n"));
    const seconds = int(200, 1100), gain = won ? (rnd() < .3 ? 13 : 10) : -8, queue = rnd() < .9 ? "Ranked" : "Casual";
    events.push({ event_type: "match_start", timestamp: new Date(at).toISOString(), match_id: id, game_mode: "Standard", gameplay_type: queue,
      my_display_name: "Ash", my_exp: points, my_deck: "Dragapult", my_decklist: JSON.stringify(cards), opponent_display_name: them, opponent_exp: points + int(-60, 60) });
    at += seconds * 1000;
    events.push({ event_type: "match_end", timestamp: new Date(at).toISOString(), match_id: id, result: won ? "win" : "loss", duration_ms: seconds * 1000, battle_log: file });
    if (queue === "Ranked") {
      points = Math.max(0, points + gain);
      events.push({ event_type: "season_rank", timestamp: new Date(at + 4000).toISOString(), match_id: id, exp: points, previous_match_exp_delta: gain, season: 54 });
    }
  }
  fs.writeFileSync(path.join(folder, "events.jsonl"), events.map(e => JSON.stringify(e) + "\n").join(""));
}
