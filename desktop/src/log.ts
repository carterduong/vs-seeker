/** Reads a battle log: turn order, the prize race, and what the opponent showed. */

export interface Card { id: string; name: string; count: number; pokemon: boolean }
export interface Turn { who: "me" | "opp"; me: number; opp: number }
export interface ParsedLog { went_first: boolean | null; race: Turn[]; cards: Card[]; guess: string }

export const UNKNOWN = "Unknown";

const CARD = /\(([\w.-]+_[\w.-]+)\) (.+?)(?= (?:to|used|was|is|on|in|for|from|with|and|at|into|took|evolved)\b|,|\.\s*$|$)/g;
const FIRST = /^(\S+) decided to go (first|second)/;
const PRIZE = /^(\S+) took (\d+|a|an|all of their) Prize card/;

type Ref = { id: string; name: string; owner: string };

/** Each card on a line. "Ash's (x) Card" overrides the actor. */
function owned(line: string, actor: string, me: string, opp: string): Ref[] {
  return [...line.matchAll(CARD)].map(m => {
    const before = line.slice(0, m.index);
    const owner = before.endsWith(`${me}'s `) ? me : before.endsWith(`${opp}'s `) ? opp : actor;
    return { id: m[1]!, name: m[2]!.trim(), owner };
  });
}

export function parseLog(text: string | null, me: string, opp: string): ParsedLog {
  const out: ParsedLog = { went_first: null, race: [], cards: [], guess: UNKNOWN };
  if (!text || !me || !opp) return out;

  const took = new Map([[me, 0], [opp, 0]]);
  const taken = () => ({ me: took.get(me)!, opp: took.get(opp)! });
  const seen = new Map<string, Card>();
  const score = new Map<string, number>(), attacks = new Map<string, number>();
  const evolved = new Set<string>();
  const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  const show = ({ id, name }: Ref, times: number) => {
    const card = seen.get(id) ?? { id, name, count: 0, pokemon: false };
    card.count += times;
    seen.set(id, card);
    return card;
  };
  let revealed = false;       // are the current detail lines certainly about the opponent?

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith("- ")) {
      const body = line.slice(2);
      // "- Misty discarded 2 cards." names its subject. Anything vaguer might be listing
      // the other player's hand, so its cards are not credited to anyone.
      if (!raw.startsWith(" ")) revealed = body.startsWith(opp + " ") && !body.includes(me);
      if (revealed) for (const ref of owned(body, opp, me, opp)) if (ref.owner === opp) show(ref, 1);
      continue;
    }
    revealed = false;

    const turn = /^(\S+)'s Turn$/.exec(line);
    if (turn) { out.race.push({ who: turn[1] === me ? "me" : "opp", ...taken() }); continue; }

    const first = FIRST.exec(line);
    if (first) { out.went_first = (first[1] === me) === (first[2] === "first"); continue; }

    const prize = PRIZE.exec(line);
    if (prize && took.has(prize[1]!)) {
      const who = prize[1]!, n = prize[2]!, left = 6 - took.get(who)!;
      add(took, who, Math.min(left, n === "a" || n === "an" ? 1 : n.startsWith("all") ? left : Number(n)));
      const last = out.race.at(-1);
      if (last) Object.assign(last, taken());
      continue;
    }

    const theirs = line.startsWith(opp + " ") || line.startsWith(opp + "'s ");
    owned(line, theirs ? opp : me, me, opp).forEach((ref, i) => {
      if (ref.owner !== opp) return;
      const tail = line.slice(line.indexOf(`(${ref.id})`));
      const played = line.startsWith(opp + " played");
      const acting = i === 0 && line.startsWith(opp + "'s ") && tail.includes(" used ");
      const entering = i === 0 && line.startsWith(opp + " played ") && / to the (Bench|Active)/.test(line);
      const grew = i === 1 && line.includes(" evolved ");
      const card = show(ref, played || grew ? 1 : 0);
      if (acting || entering || grew || tail.includes("was Knocked Out")) card.pokemon = true;
      if (acting) {
        const hit = tail.includes(" damage");
        add(score, ref.name, hit ? 3 : 1);
        if (hit) add(attacks, ref.name, 1);
      }
      if (entering || grew) add(score, ref.name, 1);
      if (grew) evolved.add(ref.name);
    });
  }

  // A deck is named after the Pokemon that did the most, if anything did enough to say so.
  for (const name of [...score.keys()]) {
    if (/ (ex|V|VMAX|VSTAR)$/.test(name)) add(score, name, 3);
    else if (!evolved.has(name) && (attacks.get(name) ?? 0) < 2) score.delete(name);
  }
  const by = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  out.guess = [...score].sort((a, b) => b[1] - a[1] || by(a[0], b[0]))[0]?.[0] ?? UNKNOWN;
  out.cards = [...seen.values()].sort((a, b) => Number(b.pokemon) - Number(a.pokemon) || by(a.name, b.name));
  for (const card of out.cards) card.count = Math.max(card.count, 1);
  return out;
}
