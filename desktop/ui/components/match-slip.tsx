/** The panel for one match: what happened, and your own notes on it. */
import { useEffect, useRef, useState } from "react";
import { editMatch, getDetail, message, type Detail, type Edit, type Match, type Turn } from "../lib/api";
import { Button, CardList, ErrorText, Hint } from "./parts";
import { dayName, outcome, plural, time, when } from "../lib/stats";
import { tips } from "./tip";

interface Props { match: Match; known: Match[]; onClose: () => void; onEdited: () => Promise<void> }

export function MatchSlip({ match: m, known, onClose, onEdited }: Props) {
  const [detail, setDetail] = useState<Detail | null>(null), [error, setError] = useState(""), [saved, setSaved] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current!.focus({ preventScroll: true }); }, []);
  useEffect(() => { getDetail(m.id).then(setDetail, e => setError(message(e))); }, [m.id]);

  async function save(changes: Edit) {
    try { await editMatch(m.id, changes); setSaved("Saved"); await onEdited(); }
    catch (e) { setSaved("Not saved: " + message(e)); }
  }
  async function leaveOut() {
    if (!confirm("Leave this match out of your log and stats? The recording itself is kept.")) return;
    try { await editMatch(m.id, { hidden: true }); await onEdited(); }
    catch (e) { setSaved("Not saved: " + message(e)); }
  }
  const deck = useDraft(m.labelled ? m.opponent_deck : "", opponent_deck => save({ opponent_deck }));
  const note = useDraft(m.note, text => save({ note: text }));

  const decks = [...new Set(known.map(k => k.opponent_deck))].filter(d => d !== "Unknown").sort();
  const facts = [m.first != null && `You went ${m.first ? "first" : "second"}`, m.turns && plural(m.turns, "turn"), m.ms && plural(Math.round(m.ms / 6e4), "minute")].filter(Boolean).join(", ");
  const field = "mt-1.5 block w-full border border-ink bg-white px-2.5 py-2 font-normal";

  return (
    <aside aria-label="Match" className="sticky top-4 max-h-[calc(100vh-32px)] overflow-auto border-2 border-ink bg-sheet p-5 max-[960px]:fixed max-[960px]:inset-0 max-[960px]:z-5 max-[960px]:max-h-none max-[960px]:border-0">
      <div className="flex items-start justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} className="t-heading outline-none">{outcome(m)} against {m.opponent || "an unnamed player"}</h2>
        <Button onClick={onClose}>Close</Button>
      </div>
      <p className="mt-1.5 text-soft">{dayName(when(m))}, {time(when(m))}. {facts && facts + "."}</p>
      {error && <ErrorText>{error}</ErrorText>}
      {!!detail?.race.length && <><Heading>Prizes taken</Heading><Race turns={detail.race} /></>}

      <label className="mt-4.5 block font-bold">Their deck
        <input list="known-decks" placeholder={m.guess} className={`${field} placeholder:text-soft/80`} {...deck}
          onKeyDown={e => { if (e.key === "Enter") deck.onBlur(); }} />
      </label>
      <datalist id="known-decks">{decks.map(d => <option key={d} value={d} />)}</datalist>
      <Hint>{m.labelled ? `Clear this to go back to the guess, ${m.guess}.` : m.guess === "Unknown" ? "They showed too little to guess from." : "Guessed from what they played. Type to correct it."}</Hint>
      <label className="mt-4.5 block font-bold">Note<textarea className={`${field} min-h-18 resize-y`} {...note} /></label>
      <Hint role="status">{saved}</Hint>

      {!!detail?.cards.length && (
        <>
          <Heading>Cards they showed</Heading>
          <CardList cards={detail.cards.map(c => [c.name, c.count])} />
          <Hint>Counts are times seen, so a card returned to the deck can count twice.</Hint>
        </>
      )}
      {detail?.log && <BattleLog text={detail.log} />}
      <div className="mt-5 border-t border-rule pt-2.5"><Button look="plain" onClick={leaveOut}>Leave this match out</Button></div>
    </aside>
  );
}

const Heading = ({ children }: { children: string }) => <h3 className="mt-5.5 mb-2 t-label">{children}</h3>;

/** Typing stays here until you leave the field or close the panel, and is then saved if it changed. */
function useDraft(saved: string, save: (value: string) => void) {
  const [value, setValue] = useState(saved);
  const commit = () => { if (value.trim() !== saved) save(value); };
  const latest = useRef(commit);
  useEffect(() => { latest.current = commit; });
  useEffect(() => () => latest.current(), []);
  return { value, onChange: (e: { target: { value: string } }) => setValue(e.target.value), onBlur: commit };
}

function Race({ turns }: { turns: Turn[] }) {
  const W = 360, H = 132, L = 16, R = 86, x = (i: number) => L + i * (W - L - R) / turns.length, y = (n: number) => H - 8 - n * (H - 20) / 6;
  const end = turns.at(-1)!, close = end.me === end.opp ? 7 : 0;         // keep the two labels off each other
  const line = (who: "me" | "opp") => `M${x(0)} ${y(0)}` + turns.map((t, i) => `H${x(i + 1)}V${y(t[who])}`).join("");
  const sides = [
    { name: "Them", who: "opp", nudge: close, stroke: "stroke-loss", fill: "fill-loss" },
    { name: "You", who: "me", nudge: -close, stroke: "stroke-win", fill: "fill-win" },
  ] as const;
  return (
    <svg viewBox={`0 0 ${W} ${H + 16}`} width="100%" role="img" aria-label={`Prize race over ${turns.length} turns, ending ${end.me} to ${end.opp}`}>
      {[0, 3, 6].map(n => <g key={n}><line x1={L} x2={W - R} y1={y(n)} y2={y(n)} className="stroke-rule" /><text x={0} y={y(n) + 4}>{n}</text></g>)}
      {sides.map(s => <path key={s.who} d={line(s.who)} fill="none" strokeWidth={2.5} strokeLinejoin="round" className={s.stroke} />)}
      {sides.map(s => (
        <g key={s.who}>
          <circle cx={x(turns.length)} cy={y(end[s.who])} r={4.5} strokeWidth={2} className={`stroke-sheet ${s.fill}`} />
          <text x={W - R + 9} y={y(end[s.who]) + 4 + s.nudge} style={{ fill: "var(--ink)", fontWeight: 600 }}>{s.name} {end[s.who]}</text>
        </g>
      ))}
      {turns.map((t, i) => <rect key={i} x={x(i)} y={0} width={x(1) - x(0)} height={H} fill="transparent" {...tips(`${t.me} to ${t.opp}`, `After turn ${i + 1}, ${t.who === "me" ? "yours" : "theirs"}`)} />)}
      <text x={L} y={H + 14}>Turn 1</text><text x={W - R} y={H + 14} textAnchor="end">Turn {turns.length}</text>
    </svg>
  );
}

function lineStyle(line: string) {
  if (/^\S+'s Turn$|^Setup$/.test(line)) return "mt-3 border-b border-rule font-bold";
  if (/^\s*- /.test(line)) return "pl-3.5 text-soft";
  if (/ Prize cards?\b/.test(line)) return "bg-wash font-semibold";
  return "";
}
function BattleLog({ text }: { text: string }) {
  const clean = (line: string) => line.replace(/\([\w.-]+_[\w.-]+\) /g, "").replace(/^\s*- /, "");      // drop card ids and bullets
  return (
    <details>
      <summary className="mt-5.5 t-label">Battle log</summary>
      <div className="mt-2 t-small">{text.split("\n").filter(Boolean).map((line, i) => <p key={i} className={`py-px wrap-anywhere ${lineStyle(line)}`}>{clean(line)}</p>)}</div>
    </details>
  );
}
