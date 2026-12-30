"""Matches, read from the recorder's files.

events.jsonl is the record and is never rewritten. Labels and notes live in edits.json.
Nothing here is cached on disk, so there is no database to get out of step.
"""
import collections
import hashlib
import json
import os
import re
import threading

CARD = re.compile(r"\(([\w.-]+_[\w.-]+)\) (.+?)"
                  r"(?= (?:to|used|was|is|on|in|for|from|with|and|at|into|took|evolved)\b|,|\.\s*$|$)")
FIRST = re.compile(r"^(\S+) decided to go (first|second)")
PRIZE = re.compile(r"^(\S+) took (\d+|a|an|all of their) Prize card")
UNKNOWN = "Unknown"


def _owned(line, actor, me, opp):
    """Yield (id, name, owner) for each card on a line. "Ash's (x) Card" overrides the actor."""
    for m in CARD.finditer(line):
        before = line[:m.start()]
        owner = me if before.endswith(me + "'s ") else opp if before.endswith(opp + "'s ") else actor
        yield m.group(1), m.group(2).strip(), owner


def parse_log(text, me, opp):
    """Turn order, the prize race, and what the opponent showed."""
    out = {"went_first": None, "race": [], "cards": [], "guess": UNKNOWN}
    if not text or not me or not opp:
        return out
    took = {me: 0, opp: 0}
    seen = {}
    score = collections.Counter()
    attacks = collections.Counter()
    evolved = set()
    revealed = None          # who the current detail lines are about, if that is certain

    def show(cid, name, times):
        card = seen.setdefault(cid, {"id": cid, "name": name, "count": 0, "pokemon": False})
        card["count"] += times
        return card

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("- "):
            body = line[2:]
            if not raw.startswith(" "):
                # "- Misty discarded 2 cards." names its subject. Anything vaguer might be
                # listing the other player's hand, so its cards are not credited to anyone.
                revealed = opp if body.startswith(opp + " ") and me not in body else None
            if revealed == opp:
                for cid, name, owner in _owned(body, opp, me, opp):
                    if owner == opp:
                        show(cid, name, 1)
            continue
        revealed = None
        m = re.match(r"^(\S+)'s Turn$", line)
        if m:
            out["race"].append({"who": "me" if m.group(1) == me else "opp", "me": took[me], "opp": took[opp]})
            continue
        m = FIRST.match(line)
        if m:
            out["went_first"] = (m.group(1) == me) == (m.group(2) == "first")
            continue
        m = PRIZE.match(line)
        if m and m.group(1) in took:
            n = m.group(2)
            left = 6 - took[m.group(1)]
            took[m.group(1)] += min(left, 1 if n in ("a", "an") else left if n.startswith("all") else int(n))
            if out["race"]:
                out["race"][-1].update(me=took[me], opp=took[opp])
            continue

        actor = opp if re.match(re.escape(opp) + r"('s)? ", line) else me
        refs = list(_owned(line, actor, me, opp))
        for i, (cid, name, owner) in enumerate(refs):
            if owner != opp:
                continue
            tail = line[line.index("(" + cid + ")"):]
            acting = i == 0 and line.startswith(opp + "'s ") and " used " in tail
            entering = i == 0 and re.match(re.escape(opp) + r" played .* to the (Bench|Active)", line)
            grew = i == 1 and " evolved " in line
            card = show(cid, name, 1 if line.startswith(opp + " played") or grew else 0)
            if acting or entering or grew or "was Knocked Out" in tail:
                card["pokemon"] = True
            if acting:
                hit = " damage" in tail
                score[name] += 3 if hit else 1
                attacks[name] += hit
            if entering or grew:
                score[name] += 1
            if grew:
                evolved.add(name)

    # A deck is named after the Pokemon that did the most, if anything did enough to say so.
    for name in list(score):
        if re.search(r" (ex|V|VMAX|VSTAR)$", name):
            score[name] += 3
        elif name not in evolved and attacks[name] < 2:
            del score[name]
    if score:
        out["guess"] = min(score, key=lambda n: (-score[n], n))
    out["cards"] = sorted(seen.values(), key=lambda c: (not c["pokemon"], c["name"]))
    for card in out["cards"]:
        card["count"] = max(card["count"], 1)
    return out


def _whole(v):
    return v if isinstance(v, int) and not isinstance(v, bool) else None


class Store:
    def __init__(self, own, others=()):
        self.own = own
        self.dirs = [d for d in others] + [own]      # own last, so it wins on the same match
        self.edits_path = os.path.join(own, "edits.json")
        self.lock = threading.RLock()
        self._logs = {}
        self._rev = None
        self._matches = []

    def revision(self):
        parts = []
        for path in [os.path.join(d, "events.jsonl") for d in self.dirs] + [self.edits_path]:
            try:
                s = os.stat(path)
                parts.append("%d-%d" % (s.st_mtime_ns, s.st_size))
            except OSError:
                parts.append("0")
        return hashlib.sha1("|".join(parts).encode()).hexdigest()[:12]

    def _edits(self):
        try:
            with open(self.edits_path, encoding="utf-8") as fh:
                return json.load(fh)
        except FileNotFoundError:
            return {}

    def edit(self, match_id, changes):
        with self.lock:
            if not any(m["id"] == match_id for m in self.matches()):
                raise KeyError(match_id)
            edits = self._edits()
            entry = edits.setdefault(match_id, {})
            for key in ("opponent_deck", "note", "hidden"):
                if key in changes:
                    value = changes[key]
                    value = bool(value) if key == "hidden" else str(value or "").strip()[:4000]
                    if value:
                        entry[key] = value
                    else:
                        entry.pop(key, None)
            if not entry:
                edits.pop(match_id)
            os.makedirs(self.own, exist_ok=True)
            tmp = self.edits_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(edits, fh, indent=1, ensure_ascii=False)
            os.replace(tmp, self.edits_path)

    def _events(self, folder):
        try:
            with open(os.path.join(folder, "events.jsonl"), encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    try:
                        event = json.loads(line)
                    except ValueError:
                        continue             # a line still being written
                    if isinstance(event, dict):
                        yield event
        except OSError:
            return

    def _log_text(self, folder, path):
        if not isinstance(path, str):
            return None
        # Only the file name is trusted, and only inside this source's own folder.
        try:
            with open(os.path.join(folder, "battlelogs", os.path.basename(path)),
                      encoding="utf-8", errors="replace") as fh:
                return fh.read()
        except OSError:
            return None

    def matches(self):
        with self.lock:
            rev = self.revision()
            if rev != self._rev:
                self._matches, self._rev = self._build(), rev
            return self._matches

    def _build(self):
        rows = {}
        for folder in self.dirs:
            starts, ends, ranks = {}, {}, {}
            for e in self._events(folder):
                mid, kind = e.get("match_id"), e.get("event_type")
                if not isinstance(mid, str):
                    continue
                if kind == "match_start":
                    starts[mid] = e
                elif kind == "match_end":
                    ends[mid] = e
                elif (kind == "season_rank" and mid in ends and mid not in ranks
                        and str(e.get("timestamp")) > str(ends[mid].get("timestamp"))):
                    # Only a reading taken after the match ended describes it.
                    ranks[mid] = e
            for mid, s in starts.items():
                e = ends.get(mid, {})
                old = rows.get(mid)
                if old and old["result"] and not e:
                    continue                 # the other source saw this match finish; ours did not
                rows[mid] = self._row(folder, mid, s, e, ranks.get(mid, {}))
        edits = self._edits()
        for mid, r in rows.items():
            mine = edits.get(mid, {})
            r["opponent_deck"] = mine.get("opponent_deck") or r["guess"]
            r["labelled"] = bool(mine.get("opponent_deck"))
            r["note"] = mine.get("note", "")
            r["hidden"] = bool(mine.get("hidden"))
        return sorted(rows.values(), key=lambda r: r["at"])

    def _row(self, folder, mid, s, e, rank):
        me, opp = s.get("my_display_name") or "", s.get("opponent_display_name") or ""
        key = (folder, mid, e.get("battle_log"))
        if key not in self._logs:
            self._logs[key] = parse_log(self._log_text(folder, e.get("battle_log")), me, opp)
        log = self._logs[key]
        try:
            deck = [c[:4] for c in json.loads(s.get("my_decklist") or "[]")]
        except (ValueError, TypeError):
            deck = []
        last = log["race"][-1] if log["race"] else {"me": None, "opp": None}
        return {
            "id": mid, "at": str(s.get("timestamp") or ""), "account": me, "opponent": opp,
            "queue": s.get("gameplay_type") or "Unknown", "mode": s.get("game_mode"),
            "deck": s.get("my_deck") or "Unnamed deck", "list": deck,
            "version": hashlib.sha1(json.dumps(sorted(c[::2] for c in deck)).encode()).hexdigest()[:8] if deck else None,
            "result": e.get("result") if e.get("result") in ("win", "loss") else None,
            "reason": e.get("end_reason"), "ms": _whole(e.get("duration_ms")),
            "first": log["went_first"], "prizes": last["me"], "opp_prizes": last["opp"],
            "turns": len(log["race"]) or None, "guess": log["guess"],
            "points": _whole(s.get("my_exp")), "points_after": _whole(rank.get("exp")),
            "delta": _whole(rank.get("previous_match_exp_delta")),
            "elo": _whole(s.get("my_elo")),
            # An unplaced player reads as 1500, so a rating only counts if there was one before.
            "elo_after": (_whole(rank.get("elo")) or None) if s.get("my_elo") else None,
            "opp_points": _whole(s.get("opponent_exp")), "opp_elo": _whole(s.get("opponent_elo")),
            "_log": key,
        }

    def detail(self, match_id):
        with self.lock:
            for r in self.matches():
                if r["id"] == match_id:
                    folder, _, path = r["_log"]
                    log = self._logs[r["_log"]]
                    return {"race": log["race"], "cards": log["cards"], "log": self._log_text(folder, path) or ""}
        raise KeyError(match_id)
