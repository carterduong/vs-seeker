"use strict";
const $ = (s, el = document) => el.querySelector(s);
const NS = "http://www.w3.org/2000/svg";

// Every string from the log goes in as text. Player and deck names are other people's input.
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split(".");
  const svg = SVG.has(name);
  const el = svg ? document.createElementNS(NS, name) : document.createElement(name);
  if (cls.length) el.setAttribute("class", cls.join(" "));
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "c") el.style.setProperty("--c", v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
const SVG = new Set(["svg", "g", "rect", "line", "path", "text", "circle"]);

const WIN = "var(--win)", LOSS = "var(--loss)";
const state = { all: [], rev: "", rec: { state: "" }, open: null, detail: null, chart: "prizes",
                filters: { days: "", queue: "", deck: "", account: "" } };

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const pct = x => Math.round(x * 100) + "%";
const when = m => new Date(m.at);
const dayName = d => d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
const shortDay = d => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
const time = d => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const signed = n => (n > 0 ? "+" : n < 0 ? "\u2212" : "") + Math.abs(n);
const record = ms => { const w = ms.filter(m => m.result === "win").length; return { w, l: ms.length - w, n: ms.length }; };
const groupBy = (ms, f) => { const g = new Map(); for (const m of ms) { const k = f(m); g.has(k) ? g.get(k).push(m) : g.set(k, [m]); } return g; };

// 95% Wilson interval: where the true win rate probably is, given this many games.
function range(w, n) {
  const z = 1.96, p = w / n, d = 1 + z * z / n, mid = (p + z * z / (2 * n)) / d;
  const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

function visible() {
  const f = state.filters, since = f.days ? Date.now() - f.days * 864e5 : 0;
  return state.all.filter(m => !m.hidden && when(m) >= since && (!f.queue || m.queue === f.queue)
    && (!f.deck || m.deck === f.deck) && (!f.account || m.account === f.account));
}

/* ---- the app, or the local server ---- */
// In the desktop app the page talks to it directly. In a browser it asks the Python server.
const APP = window.vsSeeker;
const ROUTES = { status: "/api/status", matches: "/api/matches", match: "/api/match", edit: "/api/match", recorder: "/api/recorder", quit: "/api/quit" };
const READS = new Set(["status", "matches", "match"]);
async function api(name, args = {}) {
  if (APP) {
    const r = await APP.call(name, args);
    if (r.error) throw new Error(r.error);
    return r.data;
  }
  const query = READS.has(name) ? "?" + new URLSearchParams(args) : "", body = READS.has(name) ? undefined : args, path = ROUTES[name] + query;
  const r = await fetch(path, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
async function refresh(force) {
  let data;
  try { data = await api("matches", force ? {} : { rev: state.rev }); }
  catch { return setRecorder({ state: "stopped" }); }
  if (data.matches) {
    state.rev = data.rev; state.all = data.matches;
    state.stale = true;
  }
  // Never redraw under someone who is typing. It catches up on the next pass.
  if (state.stale && (force || !document.activeElement.matches("#main input, #main textarea"))) draw();
}
async function checkRecorder() { try { setRecorder(await api("status")); } catch { setRecorder({ state: "stopped" }); } }

/* ---- recorder ---- */
const REC = {
  demo: ["Sample matches", "You are looking at sample matches", "Everything here is invented. Quit this and open vs-seeker normally to use your own."],
  stopped: ["vs-seeker has stopped", "vs-seeker has stopped", "This page can no longer reach it. Open vs-seeker again, then reload.", true],
  unsupported: ["No recorder here yet", "The recorder is Mac-only for now", "vs-seeker can open on this computer, but it cannot record matches here yet. To see matches from a Mac, copy its .vs-seeker folder into your home folder."],
  "no-game": ["Game not found", "The game was not found", "vs-seeker looks for Pok\u00e9mon TCG Live in Applications. Install it there, then reopen this."],
  missing: ["Recorder not installed", "Install the recorder", "This adds one file to Pok\u00e9mon TCG Live and re-signs the app on this Mac. The recorder saves each match to a folder in your home directory and sends nothing anywhere.", true],
  outdated: ["Recorder needs updating", "Update the recorder", "The copy in the game is from a different version of vs-seeker.", true],
  unproven: ["Waiting for the game", "Installed. Now open the game", "The recorder starts with Pok\u00e9mon TCG Live. This changes to Recording once the game has been opened."],
  broken: ["Recorder partly working", "The recorder could not attach everywhere", "A game update has probably moved something. Reinstalling will not fix it. Matches may be incomplete until VsSeeker.cs is updated.", true],
  ok: ["Recording", "The recorder is working", "It attached the last time the game was opened. New matches appear here when they finish."],
};
function setRecorder(s) {
  const before = state.rec.state; state.rec = s;
  const b = $("#recorder"); b.textContent = REC[s.state][0]; b.classList.toggle("alert", !!REC[s.state][3]);
  if (before !== s.state && !state.all.length) draw();
}
function recorderDialog(error) {
  const s = state.rec, [, title, text] = REC[s.state], d = $("#dialog");
  const act = action => async e => {
    const label = e.target.textContent;
    d.querySelectorAll("button").forEach(b => b.disabled = true);
    e.target.textContent = action === "install" ? "Installing" : "Removing";
    try { setRecorder(await api("recorder", { action })); recorderDialog(); }
    catch (err) { e.target.textContent = label; recorderDialog(err.message); }
  };
  const can = { missing: "Install recorder", outdated: "Update recorder" }[s.state];
  d.replaceChildren(...[
    h("h2", { id: "dialog-title" }, title), h("p", {}, text),
    s.state === "missing" && h("p", {}, "Changing the game breaks its terms of service, so your account could be suspended. macOS may also ask for Keychain access the next time the game opens."),
    s.missing_hooks?.length ? h("p", {}, "Not attached: " + s.missing_hooks.join(", ") + ".") : null,
    s.running && (can || s.state === "ok") && h("p", {}, "The game is open. Quit it before changing anything."),
    error && h("p.error", { role: "alert" }, error),
    h("div.actions", {},
      can && h("button.main", { type: "button", onclick: act("install") }, can),
      ["ok", "unproven", "broken", "outdated"].includes(s.state) && h("button", { type: "button", onclick: act("remove") }, "Remove recorder"),
      h("button", { type: "button", onclick: () => d.close() }, "Close"),
      !APP && s.state !== "stopped" && h("button.plain", { type: "button", onclick: async () => { await api("quit"); d.close(); setRecorder({ state: "stopped" }); } }, "Quit vs-seeker"))].filter(Boolean));
  if (!d.open) d.showModal();
}

/* ---- filters ---- */
function drawFilters() {
  const f = state.filters, box = $("#filters");
  const pick = (key, label, options) => h("label", {}, label, h("select", { onchange: e => { f[key] = e.target.value; state.open = null; draw(); $(`#filters [name=${key}]`)?.focus(); }, name: key },
    options.map(([v, t]) => h("option", { value: v, selected: f[key] === v }, t))));
  const values = key => [...new Set(state.all.filter(m => !m.hidden).map(m => m[key]))].sort().map(v => [v, v]);
  const accounts = values("account");
  box.hidden = !state.all.length;
  box.replaceChildren(
    pick("days", "Played", [["", "Any time"], ["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]]),
    pick("deck", "Deck", [["", "All decks"], ...values("deck")]),
    pick("queue", "Queue", [["", "All queues"], ...values("queue")]),
    ...(accounts.length > 1 ? [pick("account", "Account", [["", "All accounts"], ...accounts])] : []),
    h("a", { href: "/api/export.csv", onclick: APP && (e => { e.preventDefault(); api("export").catch(err => alert("Not exported: " + err.message)); }) }, "Export CSV"));
}

/* ---- tooltip ---- */
function tip(e, strong, rest) {
  const t = $("#tip"); t.replaceChildren(h("b", {}, strong), rest); t.hidden = false;
  const b = e.currentTarget.getBoundingClientRect(), r = t.getBoundingClientRect();
  const x = Math.min(innerWidth - r.width - 8, Math.max(8, b.left + b.width / 2 - r.width / 2));
  t.style.left = x + "px"; t.style.top = (b.top - r.height - 8 < 0 ? b.bottom + 8 : b.top - r.height - 8) + "px";
}
const untip = () => { $("#tip").hidden = true; };
const tips = (strong, rest) => ({ onpointerenter: e => tip(e, strong, rest), onpointerleave: untip, onfocus: e => tip(e, strong, rest), onblur: untip });

/* ---- matches ---- */
const outcome = m => m.result === "win" ? "Win" : m.result === "loss" ? "Loss" : "No result";
const tint = m => m.result === "win" ? WIN : m.result === "loss" ? LOSS : "var(--rule)";
const prizeText = m => m.prizes == null ? "no battle log" : `prizes ${m.prizes} to ${m.opp_prizes}`;

function strip(ms) {
  const W = Math.max(300, $("#main").clientWidth - 2 * parseFloat(getComputedStyle($("#main")).paddingLeft));
  const left = 34, fit = Math.floor((W - left) / 7), shown = ms.slice(-fit);
  const useElo = shown.some(m => m.elo_after ?? m.elo), rating = m => useElo ? m.elo_after ?? m.elo : m.points_after ?? m.points;
  const ranked = shown.filter(m => m.queue === "Ranked" && rating(m) != null);
  const points = state.chart === "points" && ranked.length > 1;
  const H = 190, svg = h("svg", { width: W, height: H + 22, role: "group", "aria-label": points ? "Rating after each ranked match" : "Prize margin of each match" });

  if (points) {
    const v = ranked.map(rating), lo = Math.min(...v), hi = Math.max(...v), pad = Math.max(5, (hi - lo) * .08);
    const x = i => left + 14 + i * (W - left - 60) / (ranked.length - 1), y = n => H - 6 - (n - lo + pad) / (hi - lo + 2 * pad) * (H - 12);
    for (const t of new Set([lo, Math.round((lo + hi) / 2), hi])) svg.append(h("line", { x1: left, x2: W - 44, y1: y(t), y2: y(t), stroke: "var(--rule)" }), h("text", { x: 0, y: y(t) + 4 }, String(t)));
    svg.append(h("path", { d: v.map((n, i) => (i ? "L" : "M") + x(i) + " " + y(n)).join(""), fill: "none", stroke: "var(--ink)", "stroke-width": 2, "stroke-linejoin": "round" }));
    const step = (W - left - 60) / (ranked.length - 1);
    ranked.forEach((m, i) => svg.append(h("g.bar" + (m.id === state.open ? ".on" : ""), { tabindex: 0, role: "button", "aria-label": `${v[i]} after ${outcome(m)} against ${m.opponent_deck}`, ...opener(m), ...tips(String(v[i]), `${outcome(m)} against ${m.opponent_deck}, ${shortDay(when(m))}`) },
      h("rect.hit", { x: x(i) - step / 2, y: 0, width: step, height: H, style: "fill:transparent" }), h("circle", { cx: x(i), cy: y(v[i]), r: m.id === state.open || i === v.length - 1 ? 5 : step > 24 ? 4 : 0, fill: m.id === state.open ? WIN : "var(--ink)", stroke: "var(--sheet)", "stroke-width": 2 }))));
    svg.append(h("text", { x: x(v.length - 1) + 10, y: y(v.at(-1)) + 4, style: "font-weight:700;fill:var(--ink)" }, String(v.at(-1))));
  } else {
    const slot = Math.min(26, (W - left) / Math.max(shown.length, 1)), zero = H / 2, unit = (H / 2 - 6) / 6;
    for (const t of [6, 3, 0, 3, 6].map((n, i) => [n, zero + (i - 2) * 3 * unit])) svg.append(h("line", { x1: left, x2: W, y1: t[1], y2: t[1], stroke: t[0] ? "var(--rule)" : "var(--ink)" }), h("text", { x: 0, y: t[1] + 4 }, String(t[0])));
    let day = "", lastLabel = -99;
    shown.forEach((m, i) => {
      const x = left + i * slot, margin = m.prizes == null ? 0 : m.result === "win" ? m.prizes - m.opp_prizes : m.opp_prizes - m.prizes;
      const size = Math.max(margin, .6) * unit, w = Math.min(slot - 2, 20), up = m.result === "win", r = Math.min(3, w / 2);
      const d = up ? `M${x + 1} ${zero}v${r - size}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${zero}z` : `M${x + 1} ${zero}v${size - r}q0 ${r} ${r} ${r}h${w - 2 * r}q${r} 0 ${r} ${-r}V${zero}z`;
      const k = shortDay(when(m));
      if (k !== day && x - lastLabel > 66 && x < W - 40) { svg.append(h("text", { x: x + 1, y: H + 18 }, k)); lastLabel = x; }
      day = k;
      svg.append(h("g.bar" + (m.id === state.open ? ".on" : ""), { tabindex: 0, role: "button", "aria-label": `${outcome(m)} against ${m.opponent_deck}, ${prizeText(m)}`, ...opener(m), ...tips(`${outcome(m)}, ${prizeText(m)}`, `Against ${m.opponent_deck}, ${k}`) },
        h("rect.hit", { x, y: 0, width: slot, height: H }), m.result && h("path", { d, fill: tint(m) })));
    });
  }
  return h("section.strip", {}, h("div.strip-head", {},
    h("h2", {}, points ? (useElo ? "Elo after each ranked match" : "Ladder points after each ranked match") : "Prizes won or lost by"),
    !points && [h("span.key", { c: WIN }, "Win"), h("span.key", { c: LOSS }, "Loss")],
    ms.length > fit && h("span.quiet", {}, `Latest ${fit} of ${ms.length}`),
    ranked.length > 1 && h("div.toggle", { role: "group", "aria-label": "Chart" }, [["prizes", "Prizes"], ["points", useElo ? "Elo" : "Points"]].map(([k, t]) =>
      h("button", { type: "button", "aria-pressed": String(state.chart === k), onclick: () => { state.chart = k; draw(); } }, t)))), svg);
}
const opener = m => ({ onclick: () => openMatch(m.id), onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openMatch(m.id); } } });
const pips = (n, c, who) => h("span.pips", { c, role: "img", "aria-label": `${who} took ${n} of 6 prizes` }, Array.from({ length: 6 }, (_, i) => h(i < n ? "i.t" : "i")));

function drawMatches(ms) {
  const done = ms.filter(m => m.result), r = record(done), firsts = done.filter(m => m.first === true), seconds = done.filter(m => m.first === false);
  const side = (g, t) => g.length ? `${pct(record(g).w / g.length)} going ${t}` : null;
  const parts = [side(firsts, "first"), side(seconds, "second")].filter(Boolean);
  const rows = [];
  for (const [day, group] of groupBy([...ms].reverse(), m => dayName(when(m)))) {
    const d = record(group.filter(m => m.result));
    rows.push(h("tr.day", {}, h("th", { colspan: 8, scope: "rowgroup" }, `${day}, ${d.w}\u2013${d.l}`)));
    for (const m of group) rows.push(h("tr" + (m.id === state.open ? ".on" : ""), { "data-id": m.id, onclick: () => openMatch(m.id) },
      h("td", {}, h("button.open-match", { type: "button", c: tint(m) }, outcome(m))),
      h("td", {}, m.opponent_deck, m.note && h("span.quiet", {}, " (note)")),
      h("td.quiet.wide", {}, m.opponent),
      h("td.wide", {}, m.deck),
      h("td.wide", {}, m.first == null ? "" : m.first ? "First" : "Second"),
      h("td", {}, m.prizes == null ? h("span.quiet", {}, "No battle log") : [pips(m.prizes, WIN, "You"), pips(m.opp_prizes, LOSS, "Opponent")]),
      h("td.num.wide", {}, m.delta == null ? "" : signed(m.delta)),
      h("td.num.quiet", {}, time(when(m)))));
  }
  return [
    h("p.score", {}, `${plural(r.w, "win")}, ${plural(r.l, "loss", "losses")}`),
    h("p.under", {}, r.n ? `You won ${pct(r.w / r.n)} of ${plural(r.n, "match", "matches")}` + (parts.length ? `: ${parts.join(", ")}.` : ".") : "No finished matches yet."),
    strip(ms),
    h("div.split" + (state.open ? ".open" : ""), {},
      h("div.scroll", {}, h("table", { id: "list" }, h("thead", {}, h("tr", {}, h("th", {}, "Result"), h("th", {}, "Against"), h("th.wide", {}, "Player"), h("th.wide", {}, "Your deck"), h("th.wide", {}, "Went"),
        h("th", {}, "Prizes, you and them"), h("th.num.wide", {}, "Points"), h("th.num", {}, "Time"))), h("tbody", {}, rows))),
      state.open && slip(ms.find(m => m.id === state.open)))];
}

async function openMatch(id) {
  untip();
  state.open = state.open === id ? null : id; state.detail = null;
  const y = scrollY; draw(); scrollTo(0, y);
  if (!state.open) return;
  try { const d = await api("match", { id }); if (state.open !== id) return; state.detail = d; }
  catch (e) { state.detail = { error: e.message }; }
  draw(); scrollTo(0, y);
  $(".slip h2")?.focus({ preventScroll: true });
}

function race(turns) {
  const W = 360, H = 132, L = 16, R = 86, x = i => L + i * (W - L - R) / turns.length, y = n => H - 8 - n * (H - 20) / 6;
  const line = (k, c) => h("path", { d: `M${x(0)} ${y(0)}` + turns.map((t, i) => `H${x(i + 1)}V${y(t[k])}`).join(""), fill: "none", stroke: c, "stroke-width": 2.5, "stroke-linejoin": "round" });
  const end = turns.at(-1), label = (n, t, c, dy) => [h("circle", { cx: x(turns.length), cy: y(n), r: 4.5, fill: c, stroke: "var(--sheet)", "stroke-width": 2 }), h("text", { x: W - R + 9, y: y(n) + 4 + dy, style: "fill:var(--ink);font-weight:600" }, `${t} ${n}`)];
  const near = Math.abs(end.me - end.opp) < 1 ? 7 : 0, up = end.me >= end.opp ? -1 : 1;
  const svg = h("svg", { viewBox: `0 0 ${W} ${H + 16}`, width: "100%", role: "img", "aria-label": `Prize race over ${turns.length} turns, ending ${end.me} to ${end.opp}` },
    [0, 3, 6].map(n => [h("line", { x1: L, x2: W - R, y1: y(n), y2: y(n), stroke: "var(--rule)" }), h("text", { x: 0, y: y(n) + 4 }, String(n))]).flat(),
    line("opp", LOSS), line("me", WIN), label(end.opp, "Them", LOSS, -up * near), label(end.me, "You", WIN, up * near));
  turns.forEach((t, i) => svg.append(h("rect", { x: x(i), y: 0, width: x(1) - x(0), height: H, fill: "transparent", ...tips(`${t.me} to ${t.opp}`, `After turn ${i + 1}, ${t.who === "me" ? "yours" : "theirs"}`) })));
  svg.append(h("text", { x: L, y: H + 14 }, "Turn 1"), h("text", { x: W - R, y: H + 14, "text-anchor": "end" }, "Turn " + turns.length));
  return svg;
}

function slip(m) {
  if (!m) return null;
  const d = state.detail, save = change => async () => {
    try { await api("edit", { id: m.id, ...change() }); saved.textContent = "Saved"; await refresh(false); }
    catch (e) { saved.textContent = "Not saved: " + e.message; }
  };
  const deck = h("input", { list: "known", value: m.labelled ? m.opponent_deck : "", placeholder: m.guess, onchange: save(() => ({ opponent_deck: deck.value })) });
  const note = h("textarea", { value: m.note, onchange: save(() => ({ note: note.value })) });
  const saved = h("p.hint", { role: "status" });
  const known = [...new Set(state.all.map(x => x.opponent_deck))].filter(x => x !== "Unknown").sort();
  const facts = [m.first == null ? null : `You went ${m.first ? "first" : "second"}`, m.turns && plural(m.turns, "turn"), m.ms && plural(Math.round(m.ms / 6e4), "minute")].filter(Boolean).join(", ");
  return h("aside.slip", { "aria-label": "Match" },
    h("div.slip-top", {}, h("h2", { tabindex: -1 }, `${outcome(m)} against ${m.opponent || "an unnamed player"}`), h("button", { type: "button", onclick: () => openMatch(m.id) }, "Close")),
    h("p", {}, `${dayName(when(m))}, ${time(when(m))}. ${facts ? facts + "." : ""}`),
    d?.error && h("p.error", {}, d.error),
    d?.race?.length ? [h("h3", {}, "Prizes taken"), race(d.race)] : null,
    h("label", {}, "Their deck", deck), h("p.hint", {}, m.labelled ? `Clear this to go back to the guess, ${m.guess}.` : m.guess === "Unknown" ? "They showed too little to guess from." : "Guessed from what they played. Type to correct it."),
    h("datalist", { id: "known" }, known.map(k => h("option", { value: k }))),
    h("label", {}, "Note", note), saved,
    d?.cards?.length ? [h("h3", {}, "Cards they showed"), h("ul.cards", {}, d.cards.map(c => h("li", {}, h("b", {}, String(c.count)), h("span", {}, c.name)))), h("p.hint", {}, "Counts are times seen, so a card returned to the deck can count twice.")] : null,
    d?.log ? h("details", {}, h("summary", {}, "Battle log"), h("div.log", {}, d.log.split("\n").filter(Boolean).map(l => {
      const text = l.replace(/\([\w.-]+_[\w.-]+\) /g, "");
      return h(/^\S+'s Turn$|^Setup$/.test(l) ? "p.turn" : /^\s*- /.test(l) ? "p.sub" : / Prize cards?\b/.test(l) ? "p.prize" : "p", {}, text.replace(/^\s*- /, ""));
    }))) : null,
    h("div.slip-foot", {}, h("button.plain", { type: "button", onclick: async () => { if (!confirm("Leave this match out of your log and stats? The recording itself is kept.")) return; await api("edit", { id: m.id, hidden: true }); state.open = null; refresh(true); } }, "Leave this match out")));
}

/* ---- matchups ---- */
function rateBar(r) {
  const [lo, hi] = range(r.w, r.n), p = r.w / r.n, W = 300, x = v => 4 + v * (W - 8);
  return h("svg", { viewBox: `0 0 ${W} 22`, width: "100%", height: 22, preserveAspectRatio: "none", role: "img", tabindex: 0, "aria-label": `${pct(p)}, likely between ${pct(lo)} and ${pct(hi)}`, ...tips(`${pct(p)} won`, `Likely between ${pct(lo)} and ${pct(hi)}`) },
    h("rect", { width: W, height: 22, fill: "transparent" }), h("line", { x1: x(.5), x2: x(.5), y1: 0, y2: 22, stroke: "var(--ink)" }),
    h("rect", { x: x(lo), y: 9, width: x(hi) - x(lo), height: 4, fill: "var(--soft)", opacity: .55 }), h("rect", { x: x(p) - 3, y: 3, width: 6, height: 16, fill: "var(--ink)" }));
}
function drawMatchups(ms) {
  const done = ms.filter(m => m.result), groups = [...groupBy(done, m => m.opponent_deck)].map(([k, g]) => [k, g, record(g)]).sort((a, b) => (a[0] === "Unknown") - (b[0] === "Unknown") || b[2].n - a[2].n);
  const wl = g => g.length ? `${record(g).w}\u2013${record(g).l}` : "";
  const known = groups.filter(g => g[0] !== "Unknown");
  // Only call something a weakness or strength when the whole likely range agrees.
  const worst = known.filter(g => range(g[2].w, g[2].n)[1] < .5).sort((a, b) => a[2].w / a[2].n - b[2].w / b[2].n)[0];
  const best = known.filter(g => range(g[2].w, g[2].n)[0] > .5).sort((a, b) => b[2].w / b[2].n - a[2].w / a[2].n)[0];
  return [
    h("p.score", {}, worst ? `${worst[0]} beats you` : best ? `You beat ${best[0]}` : "No clear matchups yet"),
    h("p.under", {}, (worst || best ? "" : "Every matchup could still go either way with this many games. ") + "The upright mark is your win rate. The bar around it is where your true rate probably lies, and it shrinks as you play more. The line down the middle is 50%."),
    h("div.scroll", { style: "margin-top:28px" }, h("table.matchups", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Their deck"), h("th.num", {}, "Record"), h("th.num", {}, "Won"), h("th", {}, "Likely range, 0 to 100%"), h("th.num", {}, "Going first"), h("th.num", {}, "Going second"))),
      h("tbody", {}, groups.map(([k, g, r]) => h("tr", {}, h("th", { scope: "row" }, k), h("td.num", {}, `${r.w}\u2013${r.l}`), h("td.num", {}, pct(r.w / r.n)), h("td", {}, rateBar(r)),
        h("td.num", {}, wl(g.filter(m => m.first === true))), h("td.num", {}, wl(g.filter(m => m.first === false)))))))),
    groups.some(g => g[0] === "Unknown") && h("p.hint", {}, "Unknown means they showed too little. Open the match to name their deck.")];
}

/* ---- decks ---- */
function diff(from, to) {
  const count = list => list.reduce((c, [, name, n], i) => c.set(name ?? list[i][0], (c.get(name ?? list[i][0]) || 0) + n), new Map());
  const a = count(from), b = count(to);
  return [...new Set([...a.keys(), ...b.keys()])].map(k => [k, (b.get(k) || 0) - (a.get(k) || 0)]).filter(d => d[1]).sort((x, y) => y[1] - x[1]);
}
function drawDecks(ms) {
  const decks = [...groupBy(ms, m => m.deck)].sort((a, b) => when(b[1].at(-1)) - when(a[1].at(-1)));
  return decks.map(([name, g]) => {
    const r = record(g.filter(m => m.result));
    const versions = [...groupBy(g.filter(m => m.version), m => m.version).values()].sort((a, b) => when(a[0]) - when(b[0]));
    const list = versions.at(-1)?.[0].list || [];
    const sections = groupBy(list, c => c[3] || "Other");
    return h("section.deck", {},
      h("div", {}, h("h2", {}, name), h("p.under", {}, r.n ? `${r.w}\u2013${r.l}, ${pct(r.w / r.n)} won.` : "No finished matches."),
        versions.length ? h("ol.versions", {}, versions.map((v, i) => {
          const vr = record(v.filter(m => m.result)), changes = i ? diff(versions[i - 1][0].list, v[0].list) : [];
          return h("li", {}, h("strong", {}, `${vr.w}\u2013${vr.l}`), ` from ${shortDay(when(v[0]))}`, i === versions.length - 1 && versions.length > 1 && ", current list",
            h("div.diff", {}, i ? (changes.length ? changes.map(([c, n]) => h("span", {}, `${signed(n)} ${c}`)) : h("span.quiet", {}, "Same cards, different printings")) : h("span.quiet", {}, "First list recorded")));
        }).reverse()) : h("p.under", {}, "The decklist was not recorded.")),
      h("div", {}, ["Pokemon", "Supporter", "Item", "Tool", "Stadium", "Trainer", "Energy", "Other"].filter(s => sections.has(s)).map(s => {
        const cards = sections.get(s);
        return h("div.section", {}, h("h3", {}, `${s === "Pokemon" ? "Pok\u00e9mon" : s}, ${cards.reduce((n, c) => n + c[2], 0)}`), h("ul.cards", {}, cards.map(c => h("li", {}, h("b", {}, String(c[2])), h("span", {}, c[1] || c[0])))));
      })));
  });
}

/* ---- page ---- */
function draw() {
  state.stale = false;
  const view = ["matches", "matchups", "decks"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "matches";
  document.body.dataset.view = view;
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  drawFilters();
  const main = $("#main"), ms = visible();
  let kids;
  if (!state.all.length) {
    const s = REC[state.rec.state];
    kids = [h("div.empty", {}, h("h2", {}, s ? s[1] : "Opening your log"), s && h("p", {}, state.rec.state === "ok" ? "Play a match and it will appear here." : s[2]),
      s && state.rec.state === "missing" && h("button.main", { type: "button", onclick: () => recorderDialog() }, "Install recorder"))];
  } else if (!ms.length) {
    kids = [h("div.empty", {}, h("h2", {}, "Nothing matches these filters"), h("p", {}, "Widen them to see your matches again."),
      h("button", { type: "button", onclick: () => { state.filters = { days: "", queue: "", deck: "", account: "" }; draw(); } }, "Clear filters"))];
  } else kids = { matches: drawMatches, matchups: drawMatchups, decks: drawDecks }[view](ms);
  main.replaceChildren(...kids.flat().filter(Boolean));
}

$("#recorder").addEventListener("click", () => recorderDialog());
APP?.onView(view => { location.hash = view; });
addEventListener("hashchange", () => { state.open = null; untip(); draw(); scrollTo(0, 0); });
addEventListener("keydown", e => { if (e.key === "Escape" && state.open && !$("#dialog").open) openMatch(state.open); });
let resized; addEventListener("resize", () => { clearTimeout(resized); resized = setTimeout(() => { if (!document.activeElement.matches("input, textarea")) draw(); }, 150); });
checkRecorder(); refresh(true);
setInterval(() => { if (!document.hidden) refresh(false); }, 4000);
setInterval(() => { if (!document.hidden && !$("#dialog").open) checkRecorder(); }, 15000);
