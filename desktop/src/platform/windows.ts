/**
 * STUB. The app opens on Windows, shows sample matches, and reads a ~/.vs-seeker folder
 * copied from a Mac, but it cannot install the recorder.
 *
 * To finish this:
 *  1. Look in the game's folder. The recorder needs a Unity Mono build: a <Game>_Data/Managed
 *     folder full of DLLs. If there is a GameAssembly.dll the game is IL2CPP, this recorder
 *     cannot load, and none of the rest applies.
 *  2. Find the game: the Uninstall registry keys, or ask the person to pick the folder.
 *  3. Move what mac.ts shares (the two startup lists, backup and undo, status) somewhere common.
 *     Windows has no bundle to re-sign, so only the file changes are needed.
 *  4. Handle a folder that needs administrator permission.
 *  5. Replace the `ps` check with one for the game's process.
 */
import { Problem } from "../problem";
import type { Recorder, Status } from "./index";

export class Windows implements Recorder {
  async status(): Promise<Status> { return { state: "unsupported" }; }
  async install(): Promise<void> { throw new Problem("The recorder can only be installed on a Mac so far."); }
  async remove(): Promise<void> { throw new Problem("The recorder can only be installed on a Mac so far."); }
}
