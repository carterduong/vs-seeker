/** Finds the PokéSprite picture for a deck name such as "Team Rocket's Honchkrow" or "Mega Lucario ex". */

const files = import.meta.glob<string>("../sprites/*.png", { eager: true, query: "?url", import: "default" });
const sprites = new Map(Object.entries(files).map(([file, url]) => [file.split("/").pop()!.replace(".png", ""), url]));

const REGIONS: { [onCard: string]: string } = { alolan: "alola", galarian: "galar", hisuian: "hisui", paldean: "paldea" };

export function spriteFor(name: string): string | undefined {
  const words = name.normalize("NFD").replace(/[\u0300-\u036f'’.:]/g, "").replace("♀", " f").replace("♂", " m").toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean).map(word => REGIONS[word] ?? word);
  const find = (...parts: (string | undefined)[]) => sprites.get(parts.join("-"));
  // The longest run of words that is a Pokémon, so "Mr. Mime" wins over any part of it.
  for (let length = words.length; length > 0; length--)
    for (let start = 0; start + length <= words.length; start++) {
      const end = start + length, pokemon = words.slice(start, end).join("-"), plain = find(pokemon);
      if (!plain) continue;
      // Cards put the form first, "Teal Mask Ogerpon", and files put it last, "ogerpon-teal-mask".
      for (let from = 0; from < start; from++) {
        const form = words.slice(from, start).join("-"), found = find(pokemon, form, words[end]) ?? find(pokemon, form);     // "mega-x", then "mega"
        if (found) return found;
      }
      return plain;
    }
  return undefined;
}
