/** Everything about the game that differs between systems. The rest of the app never asks which one it is on. */
import { Mac } from "./mac";
import { Windows } from "./windows";

export interface Status {
  state: "unsupported" | "no-game" | "missing" | "outdated" | "unproven" | "broken" | "ok";
  missing_hooks?: string[];
  running?: boolean;
}

export interface Recorder {
  status(): Promise<Status>;
  /** Both throw a Problem when the person needs to do something first. */
  install(): Promise<void>;
  remove(): Promise<void>;
}

/** dataDir: where the recorder writes. dll: the recorder itself. */
export function recorderFor(system: NodeJS.Platform, dataDir: string, dll: string): Recorder {
  return system === "darwin" ? new Mac(dataDir, dll) : new Windows();
}
