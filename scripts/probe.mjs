import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('response', async (r) => {
  const url = r.url(), ct = r.headers()['content-type'] || '';
  if (r.status() === 200 && !/html|javascript|css|image|font/i.test(ct) && (ct.includes('json') || ct.includes('component') || /api|_data|__data/i.test(url)) && !/google|ad|analytics|clarity|nitro|playwire|sentry/i.test(url)) {
    const t = await r.text().catch(() => '');
    console.log('[NET]', url, '| len:', t.length, '|', t.slice(0, 320).replace(/\s+/g, ' '));
  }
});
const inspect = async (tag, url) => {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(4000);
  const res = await page.evaluate(() => {
    const re = /TFTSet\d+|augments|flexUnits|flex_units|positioning|altBuilds/i;
    const scripts = [...document.querySelectorAll('script')].map((s) => s.textContent || '');
    const hit = scripts.find((t) => re.test(t) && t.length > 300) || '';
    const i = hit ? Math.max(0, hit.search(re) - 180) : 0;
    const href = [...document.querySelectorAll('a[href*="/tierlist/comps/"]')].map((a) => a.getAttribute('href')).find((h) => h && !/\/comps\/?$/.test(h)) || '';
    return { href, nextData: !!window.__NEXT_DATA__, hitLen: hit.length, sample: hit.slice(i, i + 800).replace(/\s+/g, ' ') };
  });
  console.log(tag, JSON.stringify(res, null, 2));
  return res.href;
};
const href = await inspect('[LIST]', 'https://tftacademy.com/tierlist/comps');
if (href) await inspect('[DETAIL]', new URL(href, 'https://tftacademy.com').href);
await browser.close();
