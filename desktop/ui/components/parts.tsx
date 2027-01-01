/** Small pieces used on more than one page. */
import type { ComponentProps, ReactNode } from "react";

const BUTTON = {
  normal: "border-2 border-ink bg-sheet px-3.5 py-1.5 font-semibold enabled:hover:bg-ink enabled:hover:text-white disabled:opacity-50",
  main: "border-2 border-ink bg-ink px-3.5 py-1.5 font-semibold text-white enabled:hover:bg-win disabled:opacity-50",
  plain: "px-2 py-1.5 font-semibold underline underline-offset-3 hover:bg-ink hover:text-white",
  alert: "bg-alert px-2 py-1.5 font-semibold text-white underline underline-offset-3",
};
export function Button({ look = "normal", className = "", ...props }: ComponentProps<"button"> & { look?: keyof typeof BUTTON }) {
  return <button type="button" className={`${BUTTON[look]} ${className}`} {...props} />;
}

interface CellProps { children?: ReactNode; right?: boolean; quiet?: boolean; /** Hidden in a narrow window. */ wide?: boolean }
const cell = ({ right, wide }: CellProps) => `pr-4 whitespace-nowrap last:pr-0 ${right ? "text-right" : "text-left"} ${wide ? "max-sm:hidden" : ""}`;
export const HeadCell = (p: CellProps) => <th className={`border-b-2 border-ink pb-2 font-medium text-soft ${cell(p)}`}>{p.children}</th>;
export const Cell = (p: CellProps) => <td className={`border-b border-rule py-2 ${p.quiet ? "text-soft" : ""} ${cell(p)}`}>{p.children}</td>;
export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full tabular-nums"><thead><tr>{head}</tr></thead><tbody>{children}</tbody></table>
    </div>
  );
}

export const Lede = ({ children }: { children: ReactNode }) => <p className="mt-2.5 max-w-[68ch] text-soft">{children}</p>;
export const Hint = (props: ComponentProps<"p">) => <p className="mt-1.5 t-small text-soft" {...props} />;
export const ErrorText = ({ children }: { children: ReactNode }) => <p role="alert" className="mt-3 border-l-6 border-loss bg-error px-3 py-2.5">{children}</p>;

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="max-w-[60ch] py-8"><h2 className="mb-3.5 t-title">{title}</h2>{children}</div>;
}

export function CardList({ cards }: { cards: [name: string, count: number][] }) {
  return (
    <ul className="columns-2 gap-x-5 max-sm:columns-1">
      {cards.map(([name, count], i) => (
        <li key={i} className="flex break-inside-avoid gap-2 py-0.5"><b className="min-w-[1.1em] text-right font-semibold">{count}</b>{name}</li>
      ))}
    </ul>
  );
}
