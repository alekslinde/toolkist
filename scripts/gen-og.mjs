// Renders public/og.png, the 1200x630 preview shown when a page is shared.
// Run after changing the wording or logo: node scripts/gen-og.mjs
// Needs Google Chrome installed, and a connection for the site's fonts.
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer';

const logo = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const html = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500&family=DM+Serif+Display&display=block">
<style>
  * { margin: 0; box-sizing: border-box }
  body { width: 1200px; height: 630px; padding: 76px 84px; background: #fcfcfd; color: #0f172a;
         font-family: 'DM Sans', sans-serif; display: flex; flex-direction: column; justify-content: space-between }
  .brand { display: flex; align-items: center; gap: 22px; font-size: 40px; font-weight: 500 }
  .brand svg { width: 76px; height: 76px }
  h1 { font: 400 92px/1.04 'DM Serif Display', serif; letter-spacing: -.015em; max-width: 980px }
  p { font-size: 32px; color: #475569 }
</style>
<div class="brand">${logo}Toolkist</div>
<h1>Free tools that run entirely in your browser.</h1>
<p>Images, PDFs, colour, code and text &nbsp;·&nbsp; toolkist.app</p>`;

const browser = await puppeteer.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630 });
  await page.setContent(html, { waitUntil: 'networkidle0' });
  const fontsReady = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check("92px 'DM Serif Display'") && document.fonts.check("32px 'DM Sans'");
  });
  if (!fontsReady) throw new Error('Fonts did not load; not writing the image.');
  await page.screenshot({ path: new URL('../public/og.png', import.meta.url).pathname });
} finally {
  await browser.close();
}
