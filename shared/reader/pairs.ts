// Light and dark pictures (malachite#349): a picture named `…-light.<ext>` with its `…-dark.<ext>` twin beside it (as
// Shots names screenshots) is drawn as the pair, each shown in its own theme, wherever a note embeds either name: the
// reader, the site export, Export note as HTML (embeds.ts, render.ts) and Blocks (Media.tsx). The theme picks with CSS
// alone (app.css, `.pair-light` and `.pair-dark`): `<html data-theme>` where the page sets it (Malachite, the reader,
// `<malachite-reader>`'s host), else the system's, so an exported page read without script shows the system's. GitHub
// shows the one named.

const NAMED = /^(.*)-(light|dark)(\.[^./]+)$/;

/** The other picture of a pair by its name (`shots/run-light.webp` → `shots/run-dark.webp`); null for a name that
 *  ends in neither. */
export function twinOf(p: string): string | null {
  const m = NAMED.exec(p);
  return m ? `${m[1]}-${m[2] === "light" ? "dark" : "light"}${m[3]}` : null;
}

/** Which of a pair `p` is: "light", "dark", or null. */
export function sideOf(p: string): "light" | "dark" | null {
  return (NAMED.exec(p)?.[2] as "light" | "dark" | undefined) ?? null;
}

/** The pair `p` is one of, when the hub has its twin (`has`): the light one and the dark one. */
export function pairOf(p: string, has: (path: string) => boolean): { light: string; dark: string } | null {
  const twin = twinOf(p);
  if (!twin || !has(twin)) return null;
  return sideOf(p) === "light" ? { light: p, dark: twin } : { light: twin, dark: p };
}
