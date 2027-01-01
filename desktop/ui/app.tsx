import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getMatches, getStatus, type Match, type Status } from "./lib/api";
import { Decks } from "./views/decks";
import { FilterBar, filterMatches, NO_FILTERS } from "./components/filters";
import { Matches } from "./views/matches";
import { Matchups } from "./views/matchups";
import { Button, Empty } from "./components/parts";
import { RecorderDialog, WORDING } from "./components/recorder";
import { Tip, untip } from "./components/tip";

const VIEWS = [
  { id: "matches", name: "Matches", paper: "bg-paper-matches" },
  { id: "matchups", name: "Matchups", paper: "bg-paper-matchups" },
  { id: "decks", name: "Decks", paper: "bg-paper-decks" },
];
const currentView = () => VIEWS.find(v => "#" + v.id === location.hash)?.id ?? "matches";
const dialogOpen = () => !!document.querySelector("dialog[open]");

/** Run now, then every so often while the window is visible. */
function usePolling(run: () => void, ms: number) {
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    latest.current();
    const timer = setInterval(() => { if (!document.hidden) latest.current(); }, ms);
    return () => clearInterval(timer);
  }, [ms]);
}

export function App() {
  const [all, setAll] = useState<Match[]>([]), rev = useRef("");
  const [status, setStatus] = useState<Status | null>(null), [showRecorder, setShowRecorder] = useState(false);
  const [view, setView] = useState(currentView), [filters, setFilters] = useState(NO_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);

  async function refresh() {
    try {
      const answer = await getMatches(rev.current);
      if (answer.matches) { rev.current = answer.rev; setAll(answer.matches); }
    } catch { setStatus({ state: "stopped" }); }
  }
  async function checkRecorder() {
    if (dialogOpen()) return;
    try { setStatus(await getStatus()); } catch { setStatus({ state: "stopped" }); }
  }
  usePolling(refresh, 4000);
  usePolling(checkRecorder, 15000);

  useLayoutEffect(() => { document.documentElement.dataset.view = view; }, [view]);
  useEffect(() => {
    const changeView = () => { setView(currentView()); setOpenId(null); untip(); scrollTo(0, 0); };
    const close = (e: KeyboardEvent) => { if (e.key === "Escape" && !dialogOpen()) setOpenId(null); };
    addEventListener("hashchange", changeView); addEventListener("keydown", close);
    return () => { removeEventListener("hashchange", changeView); removeEventListener("keydown", close); };
  }, []);

  const kept = all.filter(m => !m.hidden), shown = filterMatches(kept, filters), wording = status && WORDING[status.state];

  function page() {
    if (!kept.length) return (
      <Empty title={wording?.title ?? "Opening your log"}>
        {status && <p>{status.state === "ok" ? "Play a match and it will appear here." : wording!.text}</p>}
        {status?.state === "missing" && <Button look="main" className="mt-5" onClick={() => setShowRecorder(true)}>Install recorder</Button>}
      </Empty>
    );
    if (!shown.length) return (
      <Empty title="Nothing matches these filters">
        <p>Widen them to see your matches again.</p>
        <Button className="mt-5" onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button>
      </Empty>
    );
    if (view === "matchups") return <Matchups matches={shown} />;
    if (view === "decks") return <Decks matches={shown} />;
    return <Matches matches={shown} known={all} openId={openId} onOpen={id => { untip(); setOpenId(id === openId ? null : id); }} onEdited={refresh} />;
  }

  return (
    <>
      <header className="flex items-end gap-x-8 border-b-2 border-ink px-gutter pt-4 max-sm:flex-wrap max-sm:gap-x-3">
        <h1 className="pb-3 text-xl font-extrabold max-sm:pb-1">vs-seeker</h1>
        <nav aria-label="Views" className="flex gap-1 max-sm:order-1 max-sm:w-full">
          {VIEWS.map(v => (
            <a key={v.id} href={"#" + v.id} aria-current={v.id === view ? "page" : undefined}
              className={`border-2 border-b-0 border-ink px-4.5 py-2 font-semibold aria-[current]:-mb-0.5 aria-[current]:pb-2.5 max-sm:px-3 ${v.paper}`}>{v.name}</a>
          ))}
        </nav>
        <Button look={wording?.alert ? "alert" : "plain"} className="mb-2 ml-auto" aria-haspopup="dialog" disabled={!status} onClick={() => setShowRecorder(true)}>
          {wording?.short ?? "Checking the recorder"}
        </Button>
      </header>
      {kept.length > 0 && <FilterBar matches={kept} filters={filters} onChange={f => { setFilters(f); setOpenId(null); }} />}
      <main className="px-gutter pt-6 pb-20">{page()}</main>
      {showRecorder && status && <RecorderDialog status={status} onStatus={setStatus} onClose={() => setShowRecorder(false)} />}
      <Tip />
    </>
  );
}
