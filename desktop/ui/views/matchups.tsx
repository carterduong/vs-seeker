import type { Match } from "../lib/api";
import { Cell, HeadCell, Hint, Lede, Table } from "../components/parts";
import { finished, likelyRange, pct, record, score, type Record } from "../lib/stats";
import { tips } from "../components/tip";

export function Matchups({ matches }: { matches: Match[] }) {
  const all = [...Map.groupBy(finished(matches), m => m.opponent_deck)].map(([deck, played]) => ({ deck, played, r: record(played) }));
  const known = all.filter(g => g.deck !== "Unknown").sort((a, b) => b.r.total - a.r.total), unknown = all.filter(g => g.deck === "Unknown");
  // Only call something a weakness or strength when the whole likely range agrees.
  const worst = known.filter(g => likelyRange(g.r)[1] < .5).sort((a, b) => a.r.rate - b.r.rate)[0];
  const best = known.filter(g => likelyRange(g.r)[0] > .5).sort((a, b) => b.r.rate - a.r.rate)[0];
  const side = (played: Match[], first: boolean) => { const r = record(played.filter(m => m.first === first)); return r.total ? score(r) : ""; };
  const head = <><HeadCell>Their deck</HeadCell><HeadCell right>Record</HeadCell><HeadCell right>Won</HeadCell><HeadCell>Likely range, 0 to 100%</HeadCell><HeadCell right>Going first</HeadCell><HeadCell right>Going second</HeadCell></>;
  return (
    <>
      <p className="t-display">{worst ? `${worst.deck} beats you` : best ? `You beat ${best.deck}` : "No clear matchups yet"}</p>
      <Lede>
        {!worst && !best && "Every matchup could still go either way with this many games. "}
        The upright mark is your win rate. The bar around it is where your true rate probably lies, and it shrinks as you play more. The line down the middle is 50%.
      </Lede>
      <div className="mt-7">
        <Table head={head}>
          {[...known, ...unknown].map(({ deck, played, r }) => (
            <tr key={deck}>
              <th scope="row" className="border-b border-rule py-2 pr-4 text-left font-semibold whitespace-nowrap">{deck}</th>
              <Cell right>{score(r)}</Cell><Cell right>{pct(r.rate)}</Cell>
              <Cell><RateBar r={r} /></Cell>
              <Cell right>{side(played, true)}</Cell><Cell right>{side(played, false)}</Cell>
            </tr>
          ))}
        </Table>
      </div>
      {unknown.length > 0 && <Hint>Unknown means they showed too little. Open the match to name their deck.</Hint>}
    </>
  );
}

function RateBar({ r }: { r: Record }) {
  const [low, high] = likelyRange(r), W = 300, x = (v: number) => 4 + v * (W - 8), likely = `ikely between ${pct(low)} and ${pct(high)}`;
  return (
    <svg viewBox={`0 0 ${W} 22`} width="100%" height={22} preserveAspectRatio="none" role="img" tabIndex={0} aria-label={`${pct(r.rate)}, l${likely}`} className="min-w-65" {...tips(`${pct(r.rate)} won`, `L${likely}`)}>
      <rect width={W} height={22} fill="transparent" />
      <line x1={x(.5)} x2={x(.5)} y1={0} y2={22} className="stroke-ink" />
      <rect x={x(low)} y={9} width={x(high) - x(low)} height={4} className="fill-soft/55" />
      <rect x={x(r.rate) - 3} y={3} width={6} height={16} className="fill-ink" />
    </svg>
  );
}
