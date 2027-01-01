import { useEffect, useRef, useState } from "react";
import { changeRecorder, message, type Status } from "../lib/api";
import { Button, ErrorText } from "./parts";

interface Wording { short: string; title: string; text: string; alert?: boolean }
export const WORDING: { [state in Status["state"]]: Wording } = {
  demo: { short: "Sample matches", title: "You are looking at sample matches", text: "Everything here is invented. Quit this and open vs-seeker normally to use your own." },
  stopped: { short: "vs-seeker has stopped", title: "vs-seeker has stopped", text: "This page can no longer reach it. Quit vs-seeker and open it again.", alert: true },
  unsupported: { short: "No recorder here yet", title: "The recorder is Mac-only for now", text: "vs-seeker can open on this computer, but it cannot record matches here yet. To see matches from a Mac, copy its .vs-seeker folder into your home folder." },
  "no-game": { short: "Game not found", title: "The game was not found", text: "vs-seeker looks for Pokémon TCG Live in Applications. Install it there, then reopen this." },
  missing: { short: "Recorder not installed", title: "Install the recorder", text: "This adds one file to Pokémon TCG Live and re-signs the app on this Mac. The recorder saves each match to a folder in your home directory and sends nothing anywhere.", alert: true },
  outdated: { short: "Recorder needs updating", title: "Update the recorder", text: "The copy in the game is from a different version of vs-seeker.", alert: true },
  unproven: { short: "Waiting for the game", title: "Installed. Now open the game", text: "The recorder starts with Pokémon TCG Live. This changes to Recording once the game has been opened." },
  broken: { short: "Recorder partly working", title: "The recorder could not attach everywhere", text: "A game update has probably moved something. Reinstalling will not fix it. Matches may be incomplete until VsSeeker.cs is updated.", alert: true },
  ok: { short: "Recording", title: "The recorder is working", text: "It attached the last time the game was opened. New matches appear here when they finish." },
};

export function RecorderDialog({ status, onStatus, onClose }: { status: Status; onStatus: (s: Status) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<"install" | "remove" | null>(null), [error, setError] = useState("");
  useEffect(() => { if (!dialog.current!.open) dialog.current!.showModal(); }, []);

  async function change(action: "install" | "remove") {
    setBusy(action); setError("");
    try { onStatus(await changeRecorder(action)); } catch (e) { setError(message(e)); }
    setBusy(null);
  }

  const { state, missing_hooks = [], running } = status, { title, text } = WORDING[state];
  const canInstall = state === "missing" || state === "outdated";
  const canRemove = state === "ok" || state === "unproven" || state === "broken" || state === "outdated";
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="dialog-title"
      className="m-auto w-[calc(100%-32px)] max-w-135 space-y-3 border-2 border-ink bg-white p-6 text-ink [--sheet:#fff] backdrop:bg-ink/45">
      <h2 id="dialog-title" className="t-heading">{title}</h2>
      <p>{text}</p>
      {state === "missing" && <p>Changing the game breaks its terms of service, so your account could be suspended. macOS may also ask for Keychain access the next time the game opens.</p>}
      {missing_hooks.length > 0 && <p>Not attached: {missing_hooks.join(", ")}.</p>}
      {running && (canInstall || state === "ok") && <p>The game is open. Quit it before changing anything.</p>}
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex flex-wrap gap-2.5 pt-2">
        {canInstall && <Button look="main" disabled={!!busy} onClick={() => change("install")}>{busy === "install" ? "Installing" : state === "missing" ? "Install recorder" : "Update recorder"}</Button>}
        {canRemove && <Button disabled={!!busy} onClick={() => change("remove")}>{busy === "remove" ? "Removing" : "Remove recorder"}</Button>}
        <Button disabled={!!busy} onClick={onClose}>Close</Button>
      </div>
    </dialog>
  );
}
