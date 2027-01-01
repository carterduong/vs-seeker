import { exportCsv, message, type Match } from "../lib/api";
import styles from "./filters.module.css";
import { Button } from "./parts";
import { when } from "../lib/stats";

export interface Filters { days: string; deck: string; queue: string; account: string }
export const NO_FILTERS: Filters = { days: "", deck: "", queue: "", account: "" };

/** Matches left out of the log are already gone by this point. */
export function filterMatches(matches: Match[], f: Filters): Match[] {
  const since = f.days ? Date.now() - Number(f.days) * 864e5 : 0;
  return matches.filter(m => when(m).getTime() >= since && (!f.deck || m.deck === f.deck)
    && (!f.queue || m.queue === f.queue) && (!f.account || m.account === f.account));
}

type Option = [value: string, label: string];
const DAYS: Option[] = [["", "Any time"], ["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]];

function Pick({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-soft">
      {label}
      <select value={value} onChange={e => onChange(e.target.value)}
        className={`max-w-58 appearance-none border-b border-ink py-1 pr-4.5 font-semibold ${styles.select}`}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

export function FilterBar({ matches, filters, onChange }: { matches: Match[]; filters: Filters; onChange: (f: Filters) => void }) {
  const values = (key: "deck" | "queue" | "account"): Option[] => [...new Set(matches.map(m => m[key]))].sort().map(v => [v, v]);
  const set = (key: keyof Filters) => (value: string) => onChange({ ...filters, [key]: value });
  const accounts = values("account");
  return (
    <form aria-label="Filters" className="flex flex-wrap gap-x-7 gap-y-2 border-b border-rule px-gutter py-3.5">
      <Pick label="Played" value={filters.days} options={DAYS} onChange={set("days")} />
      <Pick label="Deck" value={filters.deck} options={[["", "All decks"], ...values("deck")]} onChange={set("deck")} />
      <Pick label="Queue" value={filters.queue} options={[["", "All queues"], ...values("queue")]} onChange={set("queue")} />
      {accounts.length > 1 && <Pick label="Account" value={filters.account} options={[["", "All accounts"], ...accounts]} onChange={set("account")} />}
      <Button look="plain" className="ml-auto" onClick={() => exportCsv().catch(e => alert("Not exported: " + message(e)))}>Export CSV</Button>
    </form>
  );
}
