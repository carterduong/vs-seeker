import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { onView } from "./lib/api";
import { App } from "./app";
import "./style.css";

onView(view => { location.hash = view; });      // from the View menu
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
