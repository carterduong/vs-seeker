/** The only thing the page can reach outside itself. */
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("vsSeeker", {
  call: (path: string, body?: unknown) => ipcRenderer.invoke("call", path, body),
  onView: (show: (view: string) => void) => { ipcRenderer.on("view", (_e, view: string) => show(view)); },
});
