// PB_SHOTS=<dir>: a page test keeps a screenshot of a view, light and dark (the before and after of a change that
// should look the same). Without it, nothing.
import path from "node:path";
import type { Page } from "playwright-core";

export async function shoot(page: Page, name: string) {
  const dir = process.env.PB_SHOTS;
  if (!dir) return;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, `${name}-${scheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: null });
}
