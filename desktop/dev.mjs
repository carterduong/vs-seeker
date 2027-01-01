// pnpm dev: the app, with page edits showing up as you save. Changes in src/ still need a restart.
import { spawn } from "node:child_process";
import electron from "electron";
import { createServer } from "vite";

const server = await createServer();
await server.listen();
const app = spawn(electron, [".", ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, VS_SEEKER_DEV: server.resolvedUrls.local[0] } });
app.on("exit", async code => { await server.close(); process.exit(code ?? 0); });
