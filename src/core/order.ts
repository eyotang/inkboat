import { volumeOrder, type Library } from "./library.ts";
type Book = Library["books"][number];
export function reorder(
  owner: Book,
  kind: "volume" | "chapter",
  from: number,
  to: number,
) {
  const current = owner.chapters[owner.index];
  const volumes = volumeOrder(owner);
  const size = kind === "volume" ? volumes.length : owner.chapters.length;
  if (
    from === to ||
    ![from, to].every((n) => Number.isSafeInteger(n) && n >= 0 && n < size)
  )
    return false;
  if (kind === "volume") {
    volumes.splice(to, 0, ...volumes.splice(from, 1));
    owner.volumeNames = volumes;
    const rank = new Map(volumes.map((v, i) => [v, i]));
    owner.chapters.sort((a, b) => rank.get(a.volume)! - rank.get(b.volume)!);
  } else {
    if (owner.chapters[from].volume !== owner.chapters[to].volume) return false;
    owner.chapters.splice(to, 0, ...owner.chapters.splice(from, 1));
  }
  owner.index = current ? owner.chapters.indexOf(current) : 0;
  return true;
}

export function toVolume(owner: Book, from: number, to: number) {
  const volumes = volumeOrder(owner);
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    !owner.chapters[from] ||
    volumes[to] === undefined
  )
    return false;
  const c = owner.chapters[from],
    current = owner.chapters[owner.index];
  if (c.volume === volumes[to]) return false;
  owner.volumeNames = volumes;
  owner.chapters.splice(from, 1);
  c.volume = volumes[to];
  owner.chapters.push(c);
  const order = new Map(volumes.map((v, i) => [v, i]));
  owner.chapters.sort((a, b) => order.get(a.volume)! - order.get(b.volume)!);
  owner.index = owner.chapters.indexOf(current);
  return true;
}
