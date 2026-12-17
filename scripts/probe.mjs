import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.goto('https://tftacademy.com/tierlist/comps/set-19-jaxdd', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(3000);

const out = await page.evaluate(async () => {
  const getNodes = async (u) => {
    const r = await fetch(u);
    if (!r.ok) return { status: r.status };
    const j = await r.json().catch(() => null);
    if (!j?.nodes) return { status: r.status, raw: JSON.stringify(j).slice(0, 600) };
    return {
      status: r.status,
      nodes: j.nodes.map((n, i) => ({ i, type: n?.type, len: JSON.stringify(n?.data || '').length, head: JSON.stringify(n?.data || '').slice(0, 1800) })),
    };
  };
  const getHead = async (u, n = 500) => {
    const r = await fetch(u);
    return { status: r.status, head: (await r.text()).slice(0, n) };
  };
  const augEl = [...document.querySelectorAll('div,h2,h3,h4,span,p')].find((e) => !e.closest('nav,header') && (e.innerText || '').trim().toLowerCase() === 'augments' && e.children.length <= 2);
  return {
    listData: await getNodes('/tierlist/comps/__data.json'),
    detailData: await getNodes('/tierlist/comps/set-19-jaxdd/__data.json'),
    augAsset: await getHead('/api/assets/augments?set=19', 500),
    champAsset: await getHead('/api/assets/champions?set=19', 500),
    augHTML: (augEl?.parentElement?.outerHTML || 'NOT_FOUND').replace(/\s+/g, ' ').slice(0, 1200),
  };
});
console.log(JSON.stringify(out, null, 2));
await browser.close();
