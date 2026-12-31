// The page and the recorder live in ../app, so copy them in at build time.
import { cpSync, copyFileSync } from "node:fs";
cpSync("../app/static", "dist/ui", { recursive: true });
copyFileSync("../app/VsSeeker.dll", "dist/VsSeeker.dll");
