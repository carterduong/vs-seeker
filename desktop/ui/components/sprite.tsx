import { spriteFor } from "../lib/sprites";

/** Every Pokémon fills the same box, whatever size it was drawn at. The box stays when there is no picture, so names line up. */
export function Sprite({ name }: { name: string }) {
  const url = spriteFor(name);
  return <span className="-my-1.5 h-8 w-9 shrink-0">{url && <img src={url} alt="" className="size-full object-contain" />}</span>;
}
