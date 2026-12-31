/** pnpm test - everything runs in temp folders, against a made-up game. Nothing here touches the real one. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, test } from "node:test";
import { writeDemo } from "../demo";
import { parseEvent } from "../events";
import { parseLog } from "../log";
import { HOOKS, Mac } from "../platform/mac";
import { recorderFor } from "../platform";
import { Problem } from "../problem";
import { Store, toCsv } from "../store";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "vs-seeker-test-"));

const LOG = `Setup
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
`;

describe("battle log", () => {
  test("reads the match", () => {
    const r = parseLog(LOG, "Ash", "Misty");
    assert.equal(r.went_first, true);
    assert.deepEqual(r.race, [{ who: "me", me: 0, opp: 0 }, { who: "opp", me: 0, opp: 2 }, { who: "me", me: 6, opp: 2 }]);
    assert.equal(r.guess, "Gardevoir ex");
  });
  test("never credits my cards to the opponent", () =>
    assert.deepEqual(parseLog(LOG, "Ash", "Misty").cards.map(c => c.name), ["Gardevoir ex", "Ralts", "Xerosic's Machinations"]));
  test("thin evidence is unknown", () => {
    assert.equal(parseLog("Misty played (sv8-5_4) Budew to the Active Spot.", "Ash", "Misty").guess, "Unknown");
    assert.deepEqual(parseLog(null, "Ash", "Misty").race, []);
  });
});

describe("events", () => {
  test("match what the recorder writes", () => {
    const repo = path.join(__dirname, "../../.."), source = fs.readFileSync(path.join(repo, "mod/VsSeeker.cs"), "utf8");
    const names = (s: string) => [...s.matchAll(/\{ "(\w+)",/g)].map(m => m[1]!);
    // Each event is a Row of { "name", value } lines, passed to Out.Event there or just after.
    const written: Record<string, string[]> = Object.fromEntries([...source.matchAll(/(?:Out\.Event\("(\w+)", )?new Row \{\n((?:\s*\{ "\w+",.*\n)+)/g)]
      .map(m => [m[1] ?? /Out\.Event\("(\w+)"/.exec(source.slice(m.index))![1], names(m[2]!).sort()]));
    // parseEvent lists every field it knows, even the ones a line lacks. Out.Event adds these three itself.
    const added = ["event_type", "timestamp", "client_version"];
    const known = (type: string) => Object.keys(parseEvent(JSON.stringify({ event_type: type })) ?? {}).filter(f => !added.includes(f)).sort();
    assert.deepEqual(Object.keys(written).sort(), ["match_end", "match_start", "season_rank"]);
    for (const [type, fields] of Object.entries(written)) assert.deepEqual(known(type), fields, type);
    // The built recorder is what runs, so catch a source change that was never compiled. .NET keeps strings as UTF-16.
    const dll = fs.readFileSync(path.join(repo, "desktop/recorder/VsSeeker.dll"));
    for (const name of [...added, ...Object.values(written).flat()]) assert.ok(dll.includes(Buffer.from(name, "utf16le")), `${name} is not in VsSeeker.dll. Run mod/build.sh.`);
  });
  test("a value of the wrong type is left out, and other lines are not events", () => {
    const e = parseEvent('{"event_type":"match_end","match_id":"x:1","duration_ms":"9","result":"win"}');
    assert.ok(e?.event_type === "match_end");
    assert.deepEqual([e.match_id, e.duration_ms, e.result], ["x:1", undefined, "win"]);
    for (const line of ["", "[]", "null", "5", '{"event_type":"toString"}', '{"event_type":"match_st']) assert.equal(parseEvent(line), null);
  });
});

describe("store", () => {
  let dir: string;
  const put = (...events: [string, string, string, object][]) => fs.appendFileSync(path.join(dir, "events.jsonl"),
    events.map(([event_type, match_id, timestamp, more]) => JSON.stringify({ ...more, event_type, match_id, timestamp }) + "\n").join(""));
  beforeEach(() => { dir = temp(); });

  test("an unfinished match has no result", () => {
    put(["match_start", "x:1", "1", {}], ["match_end", "x:1", "2", { result: "win" }], ["match_start", "x:2", "3", {}]);
    assert.deepEqual(new Store(dir).matches().map(m => [m.id, m.result]), [["x:1", "win"], ["x:2", null]]);
  });
  test("a rank read mid-match is ignored, and so is an unplaced rating", () => {
    put(["match_start", "x:1", "1", { my_exp: 5 }], ["season_rank", "x:1", "1.5", { exp: 5 }],
      ["match_end", "x:1", "2", { result: "win" }], ["season_rank", "x:1", "3", { exp: 15, elo: 1500 }]);
    const m = new Store(dir).matches()[0]!;
    assert.deepEqual([m.points_after, m.elo_after], [15, null]);
  });
  test("edits, and half-written lines", () => {
    put(["match_start", "x:1", "1", {}]);
    fs.appendFileSync(path.join(dir, "events.jsonl"), '{"event_type": "match_st');
    const s = new Store(dir);
    s.edit("x:1", { opponent_deck: "Lost Box", note: "misplayed" });
    assert.deepEqual([s.matches()[0]!.opponent_deck, s.matches()[0]!.note], ["Lost Box", "misplayed"]);
    s.edit("x:1", { opponent_deck: "" });
    assert.equal(s.matches()[0]!.opponent_deck, "Unknown");
    assert.throws(() => s.edit("nope", {}), Problem);
  });
  test("damaged notes are never overwritten", () => {
    put(["match_start", "x:1", "1", {}]);
    fs.writeFileSync(path.join(dir, "edits.json"), "{broken");
    assert.throws(() => new Store(dir).edit("x:1", { note: "hi" }));
    assert.equal(fs.readFileSync(path.join(dir, "edits.json"), "utf8"), "{broken");
  });
  test("a log path cannot leave its folder", () => {
    fs.writeFileSync(path.join(dir, "secret.txt"), "secret");
    put(["match_start", "x:1", "1", {}], ["match_end", "x:1", "2", { battle_log: "../secret.txt" }], ["match_start", "x:2", "1", {}], ["match_end", "x:2", "2", { battle_log: ".." }]);
    for (const id of ["x:1", "x:2"]) assert.equal(new Store(dir).detail(id).log, "");
  });
  test("export quotes text and disarms formulas", () => {
    put(["match_start", "x:1", "1", { opponent_display_name: "=HYPERLINK(1)", my_deck: 'a "b", c' }]);
    const row = toCsv(new Store(dir).matches()).split("\r\n")[1]!;
    assert.ok(row.includes(",'=HYPERLINK(1),") && row.includes('"a ""b"", c"'));
  });
  test("sample matches", () => {
    writeDemo(dir);
    const found = new Store(dir).matches();
    assert.ok(found.length > 50 && found.some(m => m.opponent_deck === "Gardevoir ex"));
  });
});

test("Windows is a stub that says so", async () => {
  const r = recorderFor("win32", temp(), "");
  assert.equal((await r.status()).state, "unsupported");
  await assert.rejects(r.install(), Problem);
});

describe("installing on a Mac", { skip: process.platform === "win32" }, () => {
  let root: string, app: string, data: string, recorder: Mac, bin: string;
  const PATH = process.env.PATH;
  const script = (name: string, body: string) => fs.writeFileSync(path.join(bin, name), "#!/bin/bash\n" + body, { mode: 0o755 });
  const snapshot = () => new Map(fs.readdirSync(app, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
    .map(f => path.join(f.parentPath, f.name)).sort().map(f => [path.relative(app, f), fs.readFileSync(f, "utf8")]));
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(data, f), "utf8"));

  beforeEach(() => {
    root = temp(); bin = path.join(root, "bin"); app = path.join(root, "Pok\u00e9mon TCG Live.app"); data = path.join(app, "Contents/Resources/Data");
    for (const d of [bin, path.join(root, "log"), path.join(data, "Managed"), path.join(app, "Contents/MacOS"), path.join(app, "Contents/_CodeSignature")]) fs.mkdirSync(d, { recursive: true });
    const seal = path.join(app, "Contents/_CodeSignature/CodeResources"), dll = path.join(root, "VsSeeker.dll");
    const files: [string, string][] = [[dll, "ours"], [seal, "original"], [path.join(app, "Contents/Info.plist"), "x"], [path.join(app, "Contents/MacOS/Game"), "game"],
      [path.join(data, "Managed/OtherMod.dll"), "other"], [path.join(data, "ScriptingAssemblies.json"), '{"names":["A.dll","OtherMod.dll"],"types":[2,16]}'],
      [path.join(data, "RuntimeInitializeOnLoads.json"), '{"root":[{"assemblyName":"OtherMod"}]}']];
    for (const [f, s] of files) fs.writeFileSync(f, s);
    script("ps", "echo /sbin/launchd\n");
    script("plutil", "echo Game\n");
    script("codesign", `[ "$1" = -d ] && echo "<plist><dict><key>jit</key><true/></dict></plist>"
if [ "$1" = --force ]; then [ -f "${root}/fail" ] && { echo ruined > "${seal}"; echo "no identity" >&2; exit 1; }; echo resigned > "${seal}"; fi
exit 0\n`);
    process.env.PATH = bin + path.delimiter + PATH;
    recorder = new Mac(path.join(root, "log"), dll, [root]);
  });

  test("install twice, then remove, leaves other mods alone", async () => {
    const before = snapshot();
    await recorder.install(); await recorder.install();
    assert.deepEqual(read("ScriptingAssemblies.json"), { names: ["A.dll", "OtherMod.dll", "VsSeeker.dll"], types: [2, 16, 16] });
    assert.equal(read("RuntimeInitializeOnLoads.json").root.length, 2);
    assert.equal((await recorder.status()).state, "unproven");
    await recorder.remove();
    const after = snapshot();
    assert.deepEqual([...after.keys()], [...before.keys()]);
    assert.deepEqual([...after].filter(([f, s]) => before.get(f) !== s).map(([f]) => path.basename(f)), ["CodeResources"]);
    assert.equal((await recorder.status()).state, "missing");
  });
  test("failed signing restores every byte", async () => {
    const before = snapshot();
    fs.writeFileSync(path.join(root, "fail"), "");
    await assert.rejects(recorder.install(), Problem);
    assert.deepEqual(snapshot(), before);
  });
  test("a change macOS blocks is explained, and nothing is left behind", async t => {
    const before = snapshot(), real = fs.writeFileSync;
    t.mock.method(fs, "writeFileSync", (f: string, ...rest: unknown[]) => {
      if (String(f).startsWith(app)) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
      return (real as Function)(f, ...rest);
    });
    t.mock.method(fs, "renameSync", () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); });
    await assert.rejects(recorder.install(), /App Management/);
    assert.deepEqual(snapshot(), before);
  });
  test("refuses while the game is open", async () => {
    const before = snapshot();
    script("ps", `echo '${app}/Contents/MacOS/Game'\n`);
    await assert.rejects(recorder.install(), /Quit/);
    assert.deepEqual(snapshot(), before);
  });
  test("status follows the recorder", async () => {
    await recorder.install();
    fs.writeFileSync(path.join(root, "log/recorder.log"), HOOKS.slice(0, 3).map(h => `INFO attached ${h}\n`).join(""));
    const s = await recorder.status();
    assert.deepEqual([s.state, s.missing_hooks], ["broken", ["UpdateInfoCache"]]);
    fs.writeFileSync(path.join(root, "VsSeeker.dll"), "newer");
    assert.equal((await recorder.status()).state, "outdated");
  });
});
