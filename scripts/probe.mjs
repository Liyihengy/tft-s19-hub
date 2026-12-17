import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('response', (r) => {
  const u = r.url();
  if (/tftacademy|supabase|sanity|strapi|cms/i.test(u) && !/\.(png|webp|jpg|svg|woff2?|css|js)(\?|$)/i.test(u)) {
    console.log('[REQ]', r.status(), r.headers()['content-type'] || '', u.slice(0, 140));
  }
});
await page.goto('https://tftacademy.com/tierlist/comps/set-19-jaxdd', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const scripts = [...document.querySelectorAll('script')].map((s) => s.textContent || '');
  const sHit = scripts.find((t) => /jaxdd|seraphine|zeri/i.test(t) && t.length > 200) || '';
  const idx = sHit ? Math.max(0, sHit.search(/jaxdd|seraphine|zeri/i) - 200) : 0;
  const grab = (txt, max = 900) => {
    const el = [...document.querySelectorAll('h1,h2,h3,h4,div,span,p')].find((e) => (e.innerText || '').trim().toLowerCase() === txt && e.children.length <= 2);
    if (!el) return 'NOT_FOUND';
    let box = el.parentElement;
    if (box && !box.querySelector('img,svg') && box.parentElement) box = box.parentElement;
    return (box?.outerHTML || '').replace(/\s+/g, ' ').slice(0, max);
  };
  const btns = [...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.getAttribute('title') || b.innerText || '').trim()).filter(Boolean).slice(0, 15);
  return {
    scriptHitLen: sHit.length,
    scriptSample: sHit.slice(idx, idx + 1200).replace(/\s+/g, ' '),
    augmentsHTML: grab('augments', 900),
    flexHTML: grab('flex units', 900),
    posHTML: grab('positioning example', 1200),
    btns,
  };
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
