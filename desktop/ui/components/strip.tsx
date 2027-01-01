/** The chart across the top of Matches: prize margins, or rating after each ranked match. */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Match } from "../lib/api";
import { outcome, shortDay, when } from "../lib/stats";
import { tips } from "./tip";

const HEIGHT = 190, LEFT = 34;
interface ChartProps { matches: Match[]; width: number; openId?: string; onOpen: (id: string) => void }

export function Strip({ matches, openId, onOpen }: { matches: Match[]; openId?: string; onOpen: (id: string) => void }) {
  const section = useRef<HTMLElement>(null), [width, setWidth] = useState(0), [wantsRating, setWantsRating] = useState(false);
  useLayoutEffect(() => {
    const measure = () => setWidth(Math.max(300, section.current!.clientWidth));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(section.current!);
    return () => watch.disconnect();
  }, []);

  const fit = Math.floor((width - LEFT) / 7), shown = width ? matches.slice(-fit) : [];
  // Elo only exists in the top league. Everyone else has ladder points.
  const elo = shown.some(m => m.elo_after ?? m.elo), rating = (m: Match) => (elo ? m.elo_after ?? m.elo : m.points_after ?? m.points);
  const ranked = shown.filter(m => m.queue === "Ranked" && rating(m) != null), showRating = wantsRating && ranked.length > 1;
  const title = showRating ? (elo ? "Elo after each ranked match" : "Ladder points after each ranked match") : "Prizes won or lost by";

  return (
    <section ref={section} className="mt-6 mb-8">
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <h2 className="t-label">{title}</h2>
        {!showRating && <><Key color="bg-win">Win</Key><Key color="bg-loss">Loss</Key></>}
        {matches.length > shown.length && width > 0 && <span className="text-soft">Latest {fit} of {matches.length}</span>}
        {ranked.length > 1 && (
          <div role="group" aria-label="Chart" className="ml-auto flex border-2 border-ink">
            {[["Prizes", false], [elo ? "Elo" : "Points", true]].map(([name, value]) => (
              <button key={String(name)} type="button" aria-pressed={value === wantsRating} onClick={() => setWantsRating(Boolean(value))}
                className="px-3 py-1 font-semibold hover:bg-wash aria-pressed:bg-ink aria-pressed:text-white">{name}</button>
            ))}
          </div>
        )}
      </div>
      {width > 0 && (
        <svg width={width} height={HEIGHT + 22} role="group" aria-label={showRating ? "Rating after each ranked match" : "Prize margin of each match"}>
          {showRating ? <Ratings matches={ranked} rating={m => rating(m)!} width={width} openId={openId} onOpen={onOpen} />
            : <Margins matches={shown} width={width} openId={openId} onOpen={onOpen} />}
        </svg>
      )}
    </section>
  );
}

const Key = ({ color, children }: { color: string; children: ReactNode }) => <span className="flex items-center gap-1.5 text-soft"><i className={`size-3 ${color}`} />{children}</span>;

/** One match in a chart. The whole column can be clicked, not just the mark in it. */
function Column({ match, label, tip, x, width, open, onOpen, children }: {
  match: Match; label: string; tip: [title: string, text: string]; x: number; width: number; open: boolean; onOpen: (id: string) => void; children: ReactNode;
}) {
  const key = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(match.id); } };
  return (
    <g tabIndex={0} role="button" aria-label={label} onClick={() => onOpen(match.id)} onKeyDown={key} {...tips(...tip)} className="group cursor-pointer outline-none">
      <rect x={x} y={0} width={width} height={HEIGHT}
        className={`group-hover:fill-wash group-focus-visible:fill-wash group-focus-visible:stroke-win group-focus-visible:stroke-2 ${open ? "fill-wash" : "fill-transparent"}`} />
      {children}
    </g>
  );
}

function Margins({ matches, width, openId, onOpen }: ChartProps) {
  const slot = Math.min(26, (width - LEFT) / Math.max(matches.length, 1)), zero = HEIGHT / 2, unit = (zero - 6) / 6, bar = Math.min(slot - 2, 20), r = Math.min(3, bar / 2);
  const left = (i: number) => LEFT + i * slot;

  // Name a day where it starts, if there is room since the last name.
  const days: { x: number; day: string }[] = [];
  matches.forEach((m, i) => {
    const day = shortDay(when(m)), x = left(i), isNew = !i || day !== shortDay(when(matches[i - 1]!));
    if (isNew && x - (days.at(-1)?.x ?? -99) > 66 && x < width - 40) days.push({ x, day });
  });

  return (
    <>
      {[6, 3, 0, -3, -6].map(n => (
        <g key={n}>
          <line x1={LEFT} x2={width} y1={zero - n * unit} y2={zero - n * unit} className={n ? "stroke-rule" : "stroke-ink"} />
          <text x={0} y={zero - n * unit + 4}>{Math.abs(n)}</text>
        </g>
      ))}
      {days.map(d => <text key={d.x} x={d.x + 1} y={HEIGHT + 18}>{d.day}</text>)}
      {matches.map((m, i) => {
        const won = m.result === "win", mine = m.prizes ?? 0, theirs = m.opp_prizes ?? 0;
        const size = Math.max(won ? mine - theirs : theirs - mine, .6) * unit, up = won ? -1 : 1;     // never so small it vanishes
        const shape = `M${left(i) + 1} ${zero}v${up * (size - r)}q0 ${up * r} ${r} ${up * r}h${bar - 2 * r}q${r} 0 ${r} ${-up * r}V${zero}z`;
        const prizes = m.prizes == null ? "no battle log" : `prizes ${m.prizes} to ${m.opp_prizes}`;
        return (
          <Column key={m.id} match={m} x={left(i)} width={slot} open={m.id === openId} onOpen={onOpen}
            label={`${outcome(m)} against ${m.opponent_deck}, ${prizes}`} tip={[`${outcome(m)}, ${prizes}`, `Against ${m.opponent_deck}, ${shortDay(when(m))}`]}>
            {m.result && <path d={shape} className={won ? "fill-win" : "fill-loss"} />}
          </Column>
        );
      })}
    </>
  );
}

function Ratings({ matches, rating, width, openId, onOpen }: ChartProps & { rating: (m: Match) => number }) {
  const values = matches.map(rating), low = Math.min(...values), high = Math.max(...values), pad = Math.max(5, (high - low) * .08);
  const step = (width - LEFT - 60) / (matches.length - 1), x = (i: number) => LEFT + 14 + i * step;
  const y = (n: number) => HEIGHT - 6 - (n - low + pad) / (high - low + 2 * pad) * (HEIGHT - 12);
  const last = values.length - 1;
  return (
    <>
      {[...new Set([low, Math.round((low + high) / 2), high])].map(n => (
        <g key={n}><line x1={LEFT} x2={width - 44} y1={y(n)} y2={y(n)} className="stroke-rule" /><text x={0} y={y(n) + 4}>{n}</text></g>
      ))}
      <path d={values.map((n, i) => `${i ? "L" : "M"}${x(i)} ${y(n)}`).join("")} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-ink" />
      {matches.map((m, i) => {
        const open = m.id === openId, n = values[i]!;
        return (
          <Column key={m.id} match={m} x={x(i) - step / 2} width={step} open={open} onOpen={onOpen}
            label={`${n} after ${outcome(m)} against ${m.opponent_deck}`} tip={[String(n), `${outcome(m)} against ${m.opponent_deck}, ${shortDay(when(m))}`]}>
            <circle cx={x(i)} cy={y(n)} r={open || i === last ? 5 : step > 24 ? 4 : 0} strokeWidth={2} className={`stroke-sheet ${open ? "fill-win" : "fill-ink"}`} />
          </Column>
        );
      })}
      <text x={x(last) + 10} y={y(values[last]!) + 4} style={{ fontWeight: 700, fill: "var(--ink)" }}>{values[last]}</text>
    </>
  );
}
