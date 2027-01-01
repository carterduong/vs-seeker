/** Everything the page can ask the app to do. main.ts answers these. */
import type { Card, Turn } from "../../src/log";
import type { Status as RecorderStatus } from "../../src/platform";
import type { Match } from "../../src/store";

export type { Card, Match, Turn };

export interface Status extends Omit<RecorderStatus, "state"> {
  /** The recorder's own states, plus two only the page needs. */
  state: RecorderStatus["state"] | "demo" | "stopped";
}
export interface Detail { race: Turn[]; cards: Card[]; log: string }
export interface Edit { opponent_deck?: string; note?: string; hidden?: boolean }

declare global {
  interface Window {
    /** From preload.ts. */
    vsSeeker: {
      call(name: string, body?: unknown): Promise<{ data?: unknown; error?: string }>;
      onView(show: (view: string) => void): void;
    };
  }
}

async function call<T>(name: string, body?: unknown): Promise<T> {
  const answer = await window.vsSeeker.call(name, body);
  if (answer.error) throw new Error(answer.error);
  return answer.data as T;
}

export const getStatus = () => call<Status>("status");
/** No matches in the answer means nothing has changed since rev. */
export const getMatches = (rev: string) => call<{ rev: string; matches?: Match[] }>("matches", { rev });
export const getDetail = (id: string) => call<Detail>("match", { id });
export const editMatch = (id: string, changes: Edit) => call("edit", { id, ...changes });
export const changeRecorder = (action: "install" | "remove") => call<Status>("recorder", { action });
export const exportCsv = () => call("export");
export const onView = (show: (view: string) => void) => window.vsSeeker.onView(show);
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
