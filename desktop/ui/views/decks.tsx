import type { Match } from "../lib/api";
import { CardList, Lede } from "../components/parts";
import { deckChanges, pct, record, score, shortDay, signed, when } from "../lib/stats";

const SECTIONS = ["Pokemon", "Supporter", "Item", "Tool", "Stadium", "Trainer", "Energy", "Other"];
const byTime = (a: Match, b: Match) => when(a).getTime() - when(b).getTime();

/** Most recently played first. Matches arrive oldest first. */
export function Decks({ matches }: { matches: Match[] }) {
  const decks = [...Map.groupBy(matches, m => m.deck)].sort((a, b) => byTime(b[1].at(-1)!, a[1].at(-1)!));
  return decks.map(([name, played]) => <Deck key={name} name={name} played={played} />);
}

function Deck({ name, played }: { name: string; played: Match[] }) {
  const total = record(played);
  const versions = [...Map.groupBy(played.filter(m => m.version), m => m.version).values()].sort((a, b) => byTime(a[0]!, b[0]!));
  const sections = Map.groupBy(versions.at(-1)?.[0]?.list ?? [], ([, , , section]) => section ?? "Other");
  return (
    <section className="grid gap-x-12 gap-y-5 border-b-2 border-ink py-6 min-[960px]:grid-cols-[minmax(0,1fr)_minmax(300px,440px)]">
      <div>
        <h2 className="t-heading wrap-anywhere">{name}</h2>
        <Lede>{total.total ? `${score(total)}, ${pct(total.rate)} won.` : "No finished matches."}</Lede>
        {versions.length ? (
          <ol className="mt-4">
            {versions.map((v, i) => <Version key={v[0]!.version} played={v} before={versions[i - 1]} current={versions.length > 1 && i === versions.length - 1} />).reverse()}
          </ol>
        ) : <Lede>The decklist was not recorded.</Lede>}
      </div>
      <div className="space-y-3.5">
        {SECTIONS.filter(s => sections.has(s)).map(s => {
          const cards = sections.get(s)!;
          return (
            <div key={s}>
              <h3 className="mb-1 t-label">{s === "Pokemon" ? "Pokémon" : s}, {cards.reduce((n, [, , count]) => n + count, 0)}</h3>
              <CardList cards={cards.map(([id, card, count]) => [card ?? id, count])} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Version({ played, before, current }: { played: Match[]; before?: Match[]; current: boolean }) {
  const first = played[0]!, changes = before && deckChanges(before[0]!.list, first.list);
  return (
    <li className="border-t border-rule py-3.5">
      <strong>{score(record(played))}</strong> from {shortDay(when(first))}{current && ", current list"}
      <div className="mt-1 flex flex-wrap gap-x-4.5 gap-y-0.5">
        {!changes ? <span className="text-soft">First list recorded</span>
          : changes.length ? changes.map(([card, n]) => <span key={card}>{signed(n)} {card}</span>)
          : <span className="text-soft">Same cards, different printings</span>}
      </div>
    </li>
  );
}
