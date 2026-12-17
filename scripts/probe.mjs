import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });

await page.goto('https://tftacademy.com/tierlist/comps', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(3500);
const listInfo = await page.evaluate(() => {
  const rawH = [...document.querySelectorAll('div,h1,h2,h3,h4,span,section,p')]
    .filter((el) => !el.closest('nav,header,footer') && !el.querySelector('a[href*="/tierlist/comps/"]') && el.children.length <= 2)
    .map((el) => ({ t: (el.innerText || '').trim().replace(/\s+/g, ' '), y: Math.round(el.getBoundingClientRect().top + scrollY) }))
    .filter((x) => /^(?:[SABCDX](?:\s*TIER)?|TIER\s*[SABCDX]|SITUATIONAL)/i.test(x.t) && x.t.length <= 24 && x.y > 0);
  const hSeen = new Set();
  const headers = rawH.filter((h) => { const k = `${h.t}@${Math.round(h.y / 20)}`; return !hSeen.has(k) && hSeen.add(k); }).slice(0, 20);
  const lSeen = new Set();
  const links = [...document.querySelectorAll('a[href*="/tierlist/comps/"]')]
    .map((a) => ({ href: a.getAttribute('href') || '', y: Math.round(a.getBoundingClientRect().top + scrollY), txt: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 35) }))
    .filter((l) => l.href && !/\/comps\/?$/.test(l.href) && !lSeen.has(l.href) && lSeen.add(l.href));
  return { headers, count: links.length, links: links.slice(0, 25) };
});
console.log('[LIST]', JSON.stringify(listInfo, null, 2));

const targetHref = listInfo.links.find((l) => /kayle/i.test(l.href))?.href || listInfo.links[0]?.href;
if (targetHref) {
  await page.goto(new URL(targetHref, 'https://tftacademy.com').href, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(3500);
  const detailInfo = await page.evaluate(() => {
    const surfaces = [...document.querySelectorAll('.bg-surface')].map((el, i) => ({
      i,
      imgs: el.querySelectorAll('img[src*="/champions/"]').length,
      nested: !!el.parentElement?.closest('.bg-surface'),
      head: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    }));
    const posTitle = [...document.querySelectorAll('div,h2,h3,h4,span,p')].find((e) => !e.closest('nav,header') && (e.innerText || '').trim().toLowerCase() === 'positioning example');
    const posCard = posTitle?.closest('.bg-surface');
    const posStruct = posCard ? [...posCard.querySelectorAll('div')]
      .filter((d) => d.children.length === 4 || (d.children.length >= 6 && d.children.length <= 9))
      .slice(0, 12)
      .map((d) => ({ cls: String(d.className).slice(0, 45), kids: d.children.length, childKids: [...d.children].map((c) => c.children.length), ch: d.querySelectorAll('img[src*="/champions/"]').length, hex: d.querySelectorAll('.hexagon').length })) : [];
    const topBtns = [...document.querySelectorAll('button, a')].filter((el) => {
      if (el.closest('nav')) return false;
      const r = el.getBoundingClientRect();
      return r.top >= 40 && r.top <= 420 && r.left > 750 && r.width >= 16 && r.width <= 64 && r.height >= 16 && r.height <= 64;
    }).map((el) => ({ tag: el.tagName, aria: el.getAttribute('aria-label'), title: el.getAttribute('title'), html: el.innerHTML.replace(/\s+/g, ' ').slice(0, 60) })).slice(0, 10);
    return { targetHref: location.pathname, surfaces, posStruct, topBtns, augCount: document.querySelectorAll('img[src*="/augments/"]').length, codeFound: /02[0-9A-Fa-f]{16,}TFTSet\d+/.test(document.documentElement.innerHTML) };
  });
  console.log('[DETAIL]', JSON.stringify(detailInfo, null, 2));
}
await browser.close();
