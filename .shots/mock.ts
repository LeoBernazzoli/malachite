import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/lib64/chromium-browser/chromium-browser" });
const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
await p.goto("file://" + process.argv[2]); await p.waitForSelector("body[data-ready]", { timeout: 60000 }); await p.waitForTimeout(500);
await p.locator(process.argv[3]).first().screenshot({ path: process.argv[4] }); await b.close();
