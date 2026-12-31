/**
 * Puts the recorder into Pokemon TCG Live on macOS, takes it out, and says how it is doing.
 *
 * Only our own file and manifest entries are ever touched, so other mods are left as they
 * were. A failed install puts back every byte it changed, signature included.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Problem } from "../problem";
import type { Recorder, Status } from "./index";

export const HOOKS = ["OnMatchCreation", "StartVersusScene", "LoadEndBattleScreen", "UpdateInfoCache"];
const NAME = "VsSeeker", TMP = ".vs-seeker-tmp";
const ENTRY = { assemblyName: NAME, nameSpace: NAME, className: "Bootstrap", methodName: "Init", loadTypes: 1, isUnityClass: false };

interface Assemblies { names: string[]; types: number[] }
interface Startup { root: { assemblyName?: string }[] }
interface Paths { dll: string; assemblies: string; startup: string }

interface Ran { code: number; out: string; err: string }
const run = (cmd: string, args: string[], minutes = 1) => new Promise<Ran>(done =>
  execFile(cmd, args, { timeout: minutes * 60_000, maxBuffer: 1 << 26 }, (e, out, err) =>
    done({ code: e ? (typeof e.code === "number" ? e.code : 1) : 0, out, err: err || (e?.message ?? "") })));

const load = <T>(file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as T;
const swapIn = (file: string, write: (tmp: string) => void) => {
  try { write(file + TMP); fs.renameSync(file + TMP, file); }
  catch (e) { try { fs.rmSync(file + TMP, { force: true }); } catch { /* the first error matters more */ } throw e; }
};
const save = (file: string, value: unknown) => swapIn(file, tmp => fs.writeFileSync(tmp, JSON.stringify(value)));
const same = (a: string, b: string) => fs.existsSync(a) && fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b));
const blocked = (e: unknown) => ["EPERM", "EACCES"].includes((e as NodeJS.ErrnoException)?.code ?? "");

export class Mac implements Recorder {
  private busy = false;
  constructor(private readonly dataDir: string, private readonly dll: string,
    private readonly roots = ["/Applications", path.join(os.homedir(), "Applications")]) {}

  private findGame(): string | null {
    for (const root of this.roots) {
      let names: string[];
      try { names = fs.readdirSync(root); } catch { continue; }
      for (const name of names)
        if (/^Pok.{1,2}mon (TCG|Trading Card Game) Live\.app$/u.test(name)
          && fs.existsSync(path.join(root, name, "Contents/Resources/Data/Managed"))) return path.join(root, name);
    }
    return null;
  }

  private paths(app: string): Paths {
    const data = path.join(app, "Contents/Resources/Data");
    return { dll: path.join(data, `Managed/${NAME}.dll`), assemblies: path.join(data, "ScriptingAssemblies.json"),
      startup: path.join(data, "RuntimeInitializeOnLoads.json") };
  }

  /** Is the game or its updater open? Yes when it cannot be determined. */
  private async running(app: string): Promise<boolean> {
    const ps = await run("ps", ["-axo", "comm="]);
    if (ps.code || !ps.out.trim()) return true;
    const inside = (app + "/Contents/").normalize("NFC");
    return ps.out.split("\n").some(line => line.trim().normalize("NFC").startsWith(inside));
  }

  async status(): Promise<Status> {
    const app = this.findGame();
    if (!app) return { state: "no-game" };
    const p = this.paths(app), running = await this.running(app);
    let registered = false;
    try {
      registered = load<Assemblies>(p.assemblies).names.includes(`${NAME}.dll`)
        && load<Startup>(p.startup).root.some(e => e.assemblyName === NAME);
    } catch { /* unreadable: treat as not installed */ }
    if (!registered || !fs.existsSync(p.dll)) return { state: "missing", running };
    if (!same(p.dll, this.dll)) return { state: "outdated", running };

    const log = path.join(this.dataDir, "recorder.log"), written = fs.statSync(log, { throwIfNoEntry: false });
    // A log older than the installed file describes some earlier launch.
    if (!written || written.mtimeMs < fs.statSync(p.dll).ctimeMs) return { state: "unproven", running };
    const attached = new Set([...fs.readFileSync(log, "utf8").matchAll(/^INFO attached (\S+)/gm)].map(m => m[1]));
    const missing_hooks = HOOKS.filter(h => !attached.has(h));
    return { state: missing_hooks.length ? "broken" : "ok", missing_hooks, running };
  }

  install = () => this.change(p => {
    const { assemblies, startup } = this.withoutUs(p);
    assemblies.names.push(`${NAME}.dll`);
    assemblies.types.push(16);                // what the game's own assemblies use
    startup.root.push({ ...ENTRY });
    swapIn(p.dll, tmp => fs.writeFileSync(tmp, fs.readFileSync(this.dll)));
    save(p.assemblies, assemblies);
    save(p.startup, startup);
  });

  remove = () => this.change(p => {
    const { assemblies, startup } = this.withoutUs(p);
    save(p.assemblies, assemblies);
    save(p.startup, startup);
    fs.rmSync(p.dll, { force: true });
  });

  private withoutUs(p: Paths) {
    const assemblies = load<Assemblies>(p.assemblies), startup = load<Startup>(p.startup);
    // names and types are parallel lists and must stay in step.
    const keep = assemblies.names.map(n => n !== `${NAME}.dll`);
    assemblies.names = assemblies.names.filter((_, i) => keep[i]);
    assemblies.types = assemblies.types.filter((_, i) => keep[i]);
    startup.root = startup.root.filter(e => e.assemblyName !== NAME);
    return { assemblies, startup };
  }

  /** Make a change to a closed game, re-sign it, and undo everything on failure. */
  private async change(edit: (p: Paths) => void): Promise<void> {
    if (this.busy) throw new Problem("Still working on the last change. Try again in a moment.");
    this.busy = true;
    const keep = fs.mkdtempSync(path.join(os.tmpdir(), "vs-seeker-"));
    try {
      const app = this.findGame();
      if (!app) throw new Problem("Pok\u00e9mon TCG Live was not found in Applications.");
      if (await this.running(app)) throw new Problem("Quit Pok\u00e9mon TCG Live first, then try again.");
      const exe = await run("plutil", ["-extract", "CFBundleExecutable", "raw", "-o", "-", path.join(app, "Contents/Info.plist")]);
      const binary = path.join(app, "Contents/MacOS", exe.out.trim());
      if (exe.code || !exe.out.trim() || !fs.existsSync(binary)) throw new Problem("The game's app looks damaged. Reinstall it, then try again.");
      const entitlements = await this.entitlements(app, keep);

      const p = this.paths(app);
      const touched = [p.dll, p.assemblies, p.startup, binary, path.join(app, "Contents/_CodeSignature/CodeResources")];
      const saved = (i: number) => path.join(keep, String(i));
      touched.forEach((file, i) => { if (fs.existsSync(file)) fs.copyFileSync(file, saved(i)); });
      try {
        edit(p);
        await this.sign(app, entitlements);
      } catch (why) {
        touched.forEach((file, i) => {
          if (!fs.existsSync(saved(i))) fs.rmSync(file, { force: true });
          // Skip what never changed: if macOS blocked the edit it would block this write too.
          // New file, then swap: never write into a signed binary in place.
          else if (!same(saved(i), file)) swapIn(file, tmp => fs.copyFileSync(saved(i), tmp));
        });
        if (blocked(why)) throw new Problem("macOS blocked the change. In System Settings, open Privacy & Security, then App Management, "
          + "and allow vs-seeker (or Terminal, if you started it there). Then try again.");
        throw why;
      }
    } finally {
      fs.rmSync(keep, { recursive: true, force: true });
      this.busy = false;
    }
  }

  /** The game's permissions. Without them it cannot start on Apple silicon, so failing to read them stops here. */
  private async entitlements(app: string, keep: string): Promise<string> {
    const got = await run("codesign", ["-d", "--entitlements", ":-", app], 2);
    if (got.code || !/<plist[\s\S]*<key>[\s\S]*<\/plist>/.test(got.out))
      throw new Problem("Could not read the game's permissions, and re-signing without them would stop it launching. Nothing was changed.");
    const file = path.join(keep, "entitlements.plist");
    fs.writeFileSync(file, got.out);
    return file;
  }

  private async sign(app: string, entitlements: string): Promise<void> {
    let done = await run("codesign", ["--force", "--sign", "-", "--entitlements", entitlements, app], 10);
    if (!done.code) done = await run("codesign", ["--verify", "--strict", app], 10);
    if (!done.code) return;
    if (/operation not permitted|permission denied/i.test(done.err)) throw Object.assign(new Error(done.err), { code: "EPERM" });
    throw new Problem("macOS could not re-sign the game, so the change was undone. " + done.err.trim());
  }
}
