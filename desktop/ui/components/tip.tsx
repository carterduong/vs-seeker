/** One tooltip, shared by every chart. Spread tips(...) onto an element to give it one. */
import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from "react";

interface Shown { title: string; text: string; target: DOMRect }
let show: (tip: Shown | null) => void = () => {};

export const untip = () => show(null);
export function tips(title: string, text: string) {
  const open = (e: SyntheticEvent<Element>) => show({ title, text, target: e.currentTarget.getBoundingClientRect() });
  return { onPointerEnter: open, onPointerLeave: untip, onFocus: open, onBlur: untip };
}

export function Tip() {
  const [tip, setTip] = useState<Shown | null>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { show = setTip; return () => { show = () => {}; }; }, []);
  // Above the target and centered on it, unless that would leave the window.
  useLayoutEffect(() => {
    if (!tip || !box.current) return;
    const { width, height } = box.current.getBoundingClientRect(), { left, top, bottom, width: wide } = tip.target;
    box.current.style.left = Math.min(innerWidth - width - 8, Math.max(8, left + wide / 2 - width / 2)) + "px";
    box.current.style.top = (top - height - 8 < 0 ? bottom + 8 : top - height - 8) + "px";
  }, [tip]);
  return tip && (
    <div ref={box} role="status" className="pointer-events-none fixed z-10 max-w-70 bg-ink px-3 py-2 t-small text-white">
      <b className="block t-label">{tip.title}</b>{tip.text}
    </div>
  );
}
