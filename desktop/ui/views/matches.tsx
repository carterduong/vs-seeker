import { Fragment } from "react";
import type { Match } from "../lib/api";
import { MatchSlip } from "../components/match-slip";
import { Cell, HeadCell, Lede, Table } from "../components/parts";
import { dayName, outcome, pct, plural, ratingChange, ratingName, record, score, signed, time, when } from "../lib/stats";
import { RatingChart } from "../components/rating-chart";
import { Sprite } from "../components/sprite";

interface Props {
  matches: Match[];
  /** Every match, to suggest deck names from. */
  known: Match[];
  openId: string | null;
  onOpen: (id: string) => void;
  onEdited: () => Promise<void>;
}

export function Matches({ matches, known, openId, onOpen, onEdited }: Props) {
  const open = matches.find(m => m.id === openId), total = record(matches);
  return (
    <>
      <p className="t-display">{plural(total.wins, "win")}, {plural(total.losses, "loss", "losses")}</p>
      <Lede>{summary(matches)}</Lede>
      <RatingChart matches={matches} openId={open?.id} onOpen={onOpen} />
      <div className={`mt-8 grid items-start gap-10 ${open ? "min-[960px]:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]" : ""}`}>
        <MatchTable matches={matches} openId={open?.id} onOpen={onOpen} />
        {open && <MatchSlip key={open.id} match={open} known={known} onClose={() => onOpen(open.id)} onEdited={onEdited} />}
      </div>
    </>
  );
}

function summary(matches: Match[]) {
  const total = record(matches);
  if (!total.total) return "No finished matches yet.";
  const sides = ([[true, "first"], [false, "second"]] as const)
    .map(([first, word]) => ({ word, r: record(matches.filter(m => m.first === first)) }))
    .filter(s => s.r.total).map(s => `${pct(s.r.rate)} going ${s.word}`);
  return `You won ${pct(total.rate)} of ${plural(total.total, "match", "matches")}${sides.length ? ": " + sides.join(", ") : ""}.`;
}

function MatchTable({ matches, openId, onOpen }: { matches: Match[]; openId?: string; onOpen: (id: string) => void }) {
  const days = Map.groupBy(matches.toReversed(), m => dayName(when(m)));
  const head = (
    <>
      <HeadCell>Result</HeadCell><HeadCell>Against</HeadCell><HeadCell wide>Player</HeadCell><HeadCell wide>Your deck</HeadCell><HeadCell wide>Went</HeadCell>
      <HeadCell>Prizes, you and them</HeadCell><HeadCell right wide>{ratingName(matches)}</HeadCell><HeadCell right>Time</HeadCell>
    </>
  );
  return (
    <Table head={head}>
      {[...days].map(([day, played]) => (
        <Fragment key={day}>
          <tr><th colSpan={8} scope="rowgroup" className="border-b border-ink pt-5.5 pb-2 text-left t-label">{day}, {score(record(played))}</th></tr>
          {played.map(m => (
            <tr key={m.id} onClick={() => onOpen(m.id)} className={`cursor-pointer hover:bg-wash ${m.id === openId ? "bg-wash shadow-[inset_0_-2px_var(--ink)]" : ""}`}>
              <Cell>
                <button type="button" className="flex items-center gap-2 font-bold">
                  <span className={`size-2.5 ${m.result === "win" ? "bg-win" : m.result === "loss" ? "bg-loss" : "bg-rule"}`} />{outcome(m)}
                </button>
              </Cell>
              <Cell><span className="flex items-center gap-1.5"><Sprite name={m.opponent_deck} />{m.opponent_deck}{m.note && <span className="text-soft">(note)</span>}</span></Cell>
              <Cell quiet wide>{m.opponent}</Cell>
              <Cell wide>{m.deck}</Cell>
              <Cell wide>{m.first == null ? "" : m.first ? "First" : "Second"}</Cell>
              <Cell>
                {m.prizes == null || m.opp_prizes == null ? <span className="text-soft">No battle log</span>
                  : <span className="flex gap-2.5"><Prizes who="You" taken={m.prizes} color="border-win" fill="bg-win" /><Prizes who="Opponent" taken={m.opp_prizes} color="border-loss" fill="bg-loss" /></span>}
              </Cell>
              <Cell right wide><RatingChange match={m} /></Cell>
              <Cell right quiet>{time(when(m))}</Cell>
            </tr>
          ))}
        </Fragment>
      ))}
    </Table>
  );
}

function RatingChange({ match }: { match: Match }) {
  const change = ratingChange(match);
  if (change == null) return null;
  return <span className={change > 0 ? "text-win" : change < 0 ? "text-loss" : "text-soft"}>{signed(change)}</span>;
}

function Prizes({ who, taken, color, fill }: { who: string; taken: number; color: string; fill: string }) {
  return (
    <span role="img" aria-label={`${who} took ${taken} of 6 prizes`} className="flex gap-0.5">
      {Array.from({ length: 6 }, (_, i) => <i key={i} className={`h-3 w-2 border-[1.5px] ${color} ${i < taken ? fill : ""}`} />)}
    </span>
  );
}
