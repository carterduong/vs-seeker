// The page and the recorder are shared with the Python version, so copy them in at build time.
import { cpSync, copyFileSync } from "node:fs";
cpSync("../app/static", "dist/ui", { recursive: true });
copyFileSync("../app/VsSeeker.dll", "dist/VsSeeker.dll");
