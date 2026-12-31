"""python3 tests/test_app.py - everything runs in temp folders, against a made-up game."""
import json
import os
import plistlib
import stat
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))
import demo                                                      # noqa: E402
import game                                                      # noqa: E402
import store                                                     # noqa: E402

LOG = """Setup
Misty won the coin toss.
Misty decided to go second.
Ash played (sv6_128) Dreepy to the Active Spot.
Misty played (sv1_84) Ralts to the Bench.

Ash's Turn
Ash played (sv2_185) Iono.
- Ash shuffled their hand.
   - (me1_114) Boss's Orders, (sv1_196) Ultra Ball

Misty's Turn
Misty evolved (sv1_84) Ralts to (sv1_86) Gardevoir ex on the Bench.
Misty played (sv9_1) Xerosic's Machinations.
- Ash discarded 1 card.
   - (sv6_130) Dragapult ex
Misty's (sv1_86) Gardevoir ex used Miracle Force on Ash's (sv6_128) Dreepy for 190 damage.
Ash's (sv6_128) Dreepy was Knocked Out!
Misty took 2 Prize cards.

Ash's Turn
Ash took a Prize card.
Ash took all of their Prize cards.
"""

CODESIGN = """#!/bin/bash
[ -n "$FAIL_SIGN" ] && [ "$1" = --force ] && { echo ruined > "%(seal)s"; echo "no identity" >&2; exit 1; }
[ "$1" = -d ] && cat "%(ents)s"
[ "$1" = --force ] && echo resigned > "%(seal)s"
exit 0
"""


class Logs(unittest.TestCase):
    def test_reads_the_match(self):
        r = store.parse_log(LOG, "Ash", "Misty")
        self.assertTrue(r["went_first"])
        self.assertEqual([(t["who"], t["me"], t["opp"]) for t in r["race"]], [("me", 0, 0), ("opp", 0, 2), ("me", 6, 2)])
        self.assertEqual(r["guess"], "Gardevoir ex")

    def test_never_credits_my_cards_to_the_opponent(self):
        names = {c["name"] for c in store.parse_log(LOG, "Ash", "Misty")["cards"]}
        self.assertEqual(names, {"Ralts", "Gardevoir ex", "Xerosic's Machinations"})

    def test_thin_evidence_is_unknown(self):
        self.assertEqual(store.parse_log("Misty played (sv8-5_4) Budew to the Active Spot.", "Ash", "Misty")["guess"], "Unknown")
        self.assertEqual(store.parse_log(None, "Ash", "Misty")["race"], [])


class Stores(unittest.TestCase):
    def setUp(self):
        self.a = tempfile.mkdtemp()

    def put(self, folder, *events):
        with open(os.path.join(folder, "events.jsonl"), "a") as fh:
            for kind, mid, when, more in events:
                fh.write(json.dumps(dict(more, event_type=kind, match_id=mid, timestamp=when)) + "\n")

    def test_unfinished_match_has_no_result(self):
        self.put(self.a, ("match_start", "x:1", "1", {}), ("match_end", "x:1", "2", {"result": "win"}), ("match_start", "x:2", "3", {}))
        self.assertEqual([(m["id"], m["result"]) for m in store.Store(self.a).matches()], [("x:1", "win"), ("x:2", None)])

    def test_rank_read_mid_match_is_ignored(self):
        self.put(self.a, ("match_start", "x:1", "1", {"my_exp": 5}), ("season_rank", "x:1", "1.5", {"exp": 5}),
                 ("match_end", "x:1", "2", {"result": "win"}), ("season_rank", "x:1", "3", {"exp": 15, "elo": 1500}))
        m = store.Store(self.a).matches()[0]
        self.assertEqual((m["points_after"], m["elo_after"]), (15, None))

    def test_edits_and_half_written_lines(self):
        self.put(self.a, ("match_start", "x:1", "1", {}))
        with open(os.path.join(self.a, "events.jsonl"), "a") as fh:
            fh.write('{"event_type": "match_st')
        s = store.Store(self.a)
        s.edit("x:1", {"opponent_deck": "Lost Box", "note": "misplayed"})
        self.assertEqual((s.matches()[0]["opponent_deck"], s.matches()[0]["note"]), ("Lost Box", "misplayed"))
        s.edit("x:1", {"opponent_deck": ""})
        self.assertEqual(s.matches()[0]["opponent_deck"], "Unknown")
        self.assertRaises(KeyError, s.edit, "nope", {})

    def test_log_path_cannot_leave_its_folder(self):
        self.assertIsNone(store.Store(self.a)._log_text("/etc/passwd"))

    def test_demo(self):
        demo.write(self.a)
        found = store.Store(self.a).matches()
        self.assertGreater(len(found), 50)
        self.assertIn("Gardevoir ex", {m["opponent_deck"] for m in found})


class Installing(unittest.TestCase):
    def setUp(self):
        root = tempfile.mkdtemp()
        self.app = os.path.join(root, "Pok\u00e9mon TCG Live.app")
        self.data = os.path.join(self.app, "Contents/Resources/Data")
        for d in ("Contents/MacOS", "Contents/_CodeSignature", "Contents/Resources/Data/Managed"):
            os.makedirs(os.path.join(self.app, d))
        seal, ents = os.path.join(self.app, "Contents/_CodeSignature/CodeResources"), os.path.join(root, "ents")
        with open(os.path.join(self.app, "Contents/Info.plist"), "wb") as fh:
            plistlib.dump({"CFBundleExecutable": "Game"}, fh)
        with open(ents, "wb") as fh:
            plistlib.dump({"com.apple.security.cs.allow-jit": True}, fh)
        for path, text in ((os.path.join(self.app, "Contents/MacOS/Game"), "game"), (seal, "original"),
                           (os.path.join(self.data, "Managed/CbrewTracker.dll"), "cbrew"), (os.path.join(self.data, "Managed/0Harmony.dll"), "harmony"),
                           (os.path.join(self.data, "ScriptingAssemblies.json"), json.dumps({"names": ["A.dll", "CbrewTracker.dll", "0Harmony.dll"], "types": [2, 16, 16]})),
                           (os.path.join(self.data, "RuntimeInitializeOnLoads.json"), json.dumps({"root": [{"assemblyName": "CbrewTracker"}]}))):
            with open(path, "w") as fh:
                fh.write(text)
        self.ps = os.path.join(root, "ps")
        for name, text in (("codesign", CODESIGN % {"seal": seal, "ents": ents}), ("ps", "#!/bin/bash\necho /sbin/launchd\n")):
            with open(os.path.join(root, name), "w") as fh:
                fh.write(text)
            os.chmod(os.path.join(root, name), stat.S_IRWXU)
        self.addCleanup(mock.patch.stopall)
        mock.patch.dict(os.environ, {"VS_SEEKER_GAME": self.app, "PATH": root + ":" + os.environ["PATH"]}).start()
        mock.patch.object(game, "DATA", os.path.join(root, "data")).start()
        mock.patch.object(game, "CBREW", os.path.join(root, "cbrew")).start()

    def snapshot(self):
        out = {}
        for d, _, files in os.walk(self.app):
            for f in files:
                with open(os.path.join(d, f), "rb") as fh:
                    out[os.path.join(d, f)] = fh.read()
        return out

    def test_install_twice_then_remove_leaves_cbrew_alone(self):
        before = self.snapshot()
        game.install()
        game.install()
        a = game._load(os.path.join(self.data, "ScriptingAssemblies.json"))
        self.assertEqual((a["names"], a["types"]), (["A.dll", "CbrewTracker.dll", "0Harmony.dll", "VsSeeker.dll"], [2, 16, 16, 16]))
        self.assertEqual(game.status()["state"], "unproven")
        game.remove()
        after = self.snapshot()
        changed = {os.path.basename(p) for p in set(before) | set(after) if before.get(p) != after.get(p)}
        self.assertEqual(changed, {"CodeResources"})
        self.assertEqual(game.status()["state"], "missing")

    def test_failed_signing_restores_every_byte(self):
        before = self.snapshot()
        with mock.patch.dict(os.environ, {"FAIL_SIGN": "1"}):
            self.assertRaises(game.Problem, game.install)
        self.assertEqual(self.snapshot(), before)

    def test_a_blocked_change_is_explained(self):
        before = self.snapshot()
        real = game.shutil.copyfile

        def deny(src, dst, **kw):
            if str(dst).startswith(self.app):
                raise PermissionError(1, "Operation not permitted")
            return real(src, dst, **kw)
        with mock.patch.object(game.shutil, "copyfile", deny):
            self.assertRaisesRegex(game.Problem, "App Management", game.install)
        self.assertEqual(self.snapshot(), before)

    def test_refuses_while_the_game_is_open(self):
        with open(self.ps, "w") as fh:
            fh.write("#!/bin/bash\necho '%s/Contents/MacOS/Game'\n" % self.app)
        before = self.snapshot()
        self.assertRaisesRegex(game.Problem, "Quit", game.install)
        self.assertEqual(self.snapshot(), before)

    def test_status_follows_the_recorder(self):
        game.install()
        with open(os.path.join(game.DATA, "recorder.log"), "w") as fh:
            fh.write("".join("INFO attached %s\n" % h for h in game.HOOKS[:3]))
        self.assertEqual((game.status()["state"], game.status()["missing_hooks"]), ("broken", ["UpdateInfoCache"]))


if __name__ == "__main__":
    unittest.main()
