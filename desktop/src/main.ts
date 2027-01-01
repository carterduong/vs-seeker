/** The window. The page is in ui/, built into dist/ui; this answers its calls. */
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, type MenuItemConstructorOptions } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { writeDemo } from "./demo";
import { recorderFor } from "./platform";
import { Problem } from "./problem";
import { Store, toCsv } from "./store";

const demo = process.argv.includes("--demo");
const UI = path.join(__dirname, "ui");
// Only set by dev.mjs: the address of the live page. A packaged app ignores it, so it stays offline.
const DEV = app.isPackaged ? undefined : process.env.VS_SEEKER_DEV;
const HOME = DEV ?? "app://vs-seeker/";
const REACHABLE = ["app:", "devtools:", "file:", ...(DEV ? [DEV, DEV.replace("http", "ws")] : [])];
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";

let win: BrowserWindow | null = null;
let store: Store;

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Chromium has network habits of its own: component updates, and fetching spelling dictionaries.
app.commandLine.appendSwitch("disable-component-update");
app.commandLine.appendSwitch("disable-background-networking");

// One copy at a time, so two never change the game at once. Sample matches can run beside it.
if (demo) app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "vs-seeker-demo-app-")));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(start);
}

function start(): void {
  // ~/.vs-seeker on every system: the recorder writes there.
  let folder = path.join(os.homedir(), ".vs-seeker");
  if (demo) writeDemo(folder = fs.mkdtempSync(path.join(os.tmpdir(), "vs-seeker-demo-")));
  store = new Store(folder);
  const recorder = recorderFor(process.platform, folder, path.join(__dirname, "../recorder/VsSeeker.dll"));

  const calls: Record<string, (body: Record<string, unknown>) => unknown> = {
    status: () => (demo ? { state: "demo" } : recorder.status()),
    matches: ({ rev }) => { const now = store.revision(); return rev === now ? { rev } : { rev: now, matches: store.matches() }; },
    match: ({ id }) => store.detail(id),
    edit: body => { store.edit(body.id, body); return { ok: true }; },
    recorder: async ({ action }) => {
      if (demo) throw new Problem("These are sample matches. Open vs-seeker normally to install the recorder.");
      if (action === "install") await recorder.install();
      else if (action === "remove") await recorder.remove();
      else throw new Error("Unknown action");
      return recorder.status();
    },
    export: () => exportCsv(),
  };
  ipcMain.handle("call", async (e, name: string, body: unknown) => {
    if (e.senderFrame?.parent || !e.senderFrame?.url.startsWith(HOME) || !Object.hasOwn(calls, name)) return { error: "Not allowed." };
    try { return { data: await calls[name]!((body ?? {}) as Record<string, unknown>) }; }
    catch (why) {
      if (!(why instanceof Problem)) console.error(why);
      return { error: why instanceof Error ? why.message : String(why) };
    }
  });

  // Nothing leaves this machine: the page can load its own files and nothing else.
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !REACHABLE.some(start => d.url.startsWith(start)) }));
  session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
  protocol.handle("app", async req => {
    const name = path.basename(decodeURIComponent(new URL(req.url).pathname)) || "index.html";
    const file = path.join(UI, name);
    if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
    const res = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(res.headers);
    headers.set("Content-Security-Policy", CSP);
    return new Response(res.body, { headers });
  });

  Menu.setApplicationMenu(Menu.buildFromTemplate(menu()));
  win = new BrowserWindow({
    width: 1280, height: 880, minWidth: 420, minHeight: 480, backgroundColor: "#ffffff", title: "vs-seeker", show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", e => { if (!e.url.startsWith(HOME)) e.preventDefault(); });
  win.once("ready-to-show", () => win?.show());
  win.on("closed", () => { win = null; });
  void win.loadURL(HOME);
}

async function exportCsv() {
  const options = { defaultPath: "vs-seeker.csv", filters: [{ name: "CSV", extensions: ["csv"] }] };
  const { filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (filePath) fs.writeFileSync(filePath, toCsv(store.matches()));
  return { saved: !!filePath };
}

function menu(): MenuItemConstructorOptions[] {
  const view = (label: string, i: number): MenuItemConstructorOptions =>
    ({ label, accelerator: `CmdOrCtrl+${i + 1}`, click: () => win?.webContents.send("view", label.toLowerCase()) });
  const mac = process.platform === "darwin";
  return [
    ...(mac ? [{ role: "appMenu" } as const] : []),
    { label: "File", submenu: [
      { label: "Export CSV\u2026", accelerator: "CmdOrCtrl+E", click: () => { exportCsv().catch(e => dialog.showErrorBox("Not exported", String(e?.message ?? e))); } },
      { type: "separator" }, { role: mac ? "close" : "quit" }] },
    { role: "editMenu" },
    { label: "View", submenu: [...["Matches", "Matchups", "Decks"].map(view), { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" },
      { role: "togglefullscreen" }, ...(app.isPackaged ? [] : [{ type: "separator" } as const, { role: "reload" } as const, { role: "toggleDevTools" } as const])] },
    { role: "windowMenu" },
  ];
}
