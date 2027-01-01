/** The chart across the top of Matches: your rating after each ranked match. */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Match } from "../lib/api";
import { outcome, shortDay, when } from "../lib/stats";
import { tips } from "./tip";

const HEIGHT = 190, LEFT = 34;
interface Props { matches: Match[]; openId?: string; onOpen: (id: string) => void }

/** Shows nothing until there are two ratings to draw a line between. */
export function RatingChart({ matches, openId, onOpen }: Props) {
  // Elo only exists in the top league. Everyone else has ladder points.
  const ranked = matches.filter(m => m.queue === "Ranked"), elo = ranked.some(m => m.elo_after ?? m.elo);
  const points = ranked.flatMap(match => {
    const rating = elo ? match.elo_after ?? match.elo : match.points_after ?? match.points;
    return rating == null ? [] : { match, rating };
  });
  if (points.length < 2) return null;
  return <Chart title={`${elo ? "Elo" : "Ladder points"} after each ranked match`} points={points} openId={openId} onOpen={onOpen} />;
}

interface Point { match: Match; rating: number }
interface ChartProps { title: string; points: Point[]; openId?: string; onOpen: (id: string) => void }

function Chart({ title, points, openId, onOpen }: ChartProps) {
  const section = useRef<HTMLElement>(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const measure = () => setWidth(Math.max(300, section.current!.clientWidth));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(section.current!);
    return () => watch.disconnect();
  }, []);
  const fit = Math.floor((width - LEFT) / 7);
  return (
    <section ref={section} className="mt-6">
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <h2 className="t-label">{title}</h2>
        {width > 0 && points.length > fit && <span className="text-soft">Latest {fit} of {points.length}</span>}
      </div>
      {width > 0 && <svg width={width} height={HEIGHT} role="group" aria-label={title}><Line points={points.slice(-fit)} width={width} openId={openId} onOpen={onOpen} /></svg>}
    </section>
  );
}

function Line({ points, width, openId, onOpen }: Omit<ChartProps, "title"> & { width: number }) {
  const values = points.map(p => p.rating), low = Math.min(...values), high = Math.max(...values), pad = Math.max(5, (high - low) * .08);
  const step = (width - LEFT - 60) / (points.length - 1), x = (i: number) => LEFT + 14 + i * step;
  const y = (n: number) => HEIGHT - 6 - (n - low + pad) / (high - low + 2 * pad) * (HEIGHT - 12);
  const last = values.length - 1;
  return (
    <>
      {[...new Set([low, Math.round((low + high) / 2), high])].map(n => (
        <g key={n}><line x1={LEFT} x2={width - 44} y1={y(n)} y2={y(n)} className="stroke-rule" /><text x={0} y={y(n) + 4}>{n}</text></g>
      ))}
      <path d={values.map((n, i) => `${i ? "L" : "M"}${x(i)} ${y(n)}`).join("")} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-ink" />
      {points.map(({ match: m, rating }, i) => {
        const open = m.id === openId;
        const key = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(m.id); } };
        // The whole column can be clicked, not just the dot in it.
        return (
          <g key={m.id} tabIndex={0} role="button" aria-label={`${rating} after ${outcome(m)} against ${m.opponent_deck}`} onClick={() => onOpen(m.id)} onKeyDown={key}
            {...tips(String(rating), `${outcome(m)} against ${m.opponent_deck}, ${shortDay(when(m))}`)} className="group cursor-pointer outline-none">
            <rect x={x(i) - step / 2} y={0} width={step} height={HEIGHT}
              className={`group-hover:fill-wash group-focus-visible:fill-wash group-focus-visible:stroke-win group-focus-visible:stroke-2 ${open ? "fill-wash" : "fill-transparent"}`} />
            <circle cx={x(i)} cy={y(rating)} r={open || i === last ? 5 : step > 24 ? 4 : 0} strokeWidth={2} className={`stroke-sheet ${open ? "fill-win" : "fill-ink"}`} />
          </g>
        );
      })}
      <text x={x(last) + 10} y={y(values[last]!) + 4} style={{ fontWeight: 700, fill: "var(--ink)" }}>{values[last]}</text>
    </>
  );
}
