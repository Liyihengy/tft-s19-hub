/**
 * S19 冲分终端全自动同步引擎 (v2.7.3 - 修复 X 级 A 子梯度漏抓、补单页重试与 X 区检测日志)
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  KNOWN_UNIT_KEYS,
  normKey,
  translateUnit,
  translateItem,
  findKnownProfile,
} from './set19-zh-dict.mjs';

const ROOT = process.cwd();
const DATA_FILE = path.join(ROOT, 'data', 'meta_live.json');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BLOCKED_HOSTS = [
  'googlesyndication', 'doubleclick', 'google-analytics', 'googletagmanager',
  'amazon-adsystem', 'adnxs', 'rubiconproject', 'pubmatic', 'openx', 'criteo',
  'prebid', 'apstag', 'hadron', 'ads-2118', 'taboola', 'outbrain', 'clarity.ms',
  'hotjar', 'facebook.net', 'tiktok.com', 'scorecardresearch', 'quantserve',
  'btloader', 'nitropay', 'playwire',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randDelay = (min = 800, max = 1600) => sleep(min + Math.floor(Math.random() * (max - min)));

async function createFastContext(browser) {
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1440, height: 960 },
    locale: 'en-US',
  });
  await context.route('**/*', (route) => {
    const url = route.request().url().toLowerCase();
    if (BLOCKED_HOSTS.some((h) => url.includes(h))) return route.abort();
    return route.continue();
  });
  return context;
}

async function safeGoto(page, url, waitSelector = null, timeout = 40000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  if (waitSelector) {
    await page.waitForSelector(waitSelector, { timeout: 15000 }).catch(() => {});
  }
  await sleep(2000);
}

// 遇到全新阵容时，将英文攻略短句自动译为中文（免密钥，失败安全回退原文）
async function translateEnToZh(text = '') {
  const clean = String(text || '').trim();
  if (!clean || /[\u4e00-\u9fa5]{4,}/.test(clean)) return clean;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(clean.slice(0, 480))}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const resp = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!resp.ok) return clean;
    const data = await resp.json();
    const out = Array.isArray(data?.[0]) ? data[0].map((seg) => seg?.[0] || '').join('') : '';
    return out.trim() || clean;
  } catch (_) {
    return clean;
  }
}

function readExistingData() {
  try {
    if (fs.existsSync(DATA_FILE)) return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  } catch (e) {
    console.warn('[WARN] 无法读取旧版 data/meta_live.json:', e.message);
  }
  return { meta: {}, comps: [], augments: [] };
}

function formatBeijingTime(date = new Date()) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(/\//g, '-');
}

/**
 * 第一步：抓取 TFTAcademy (S / A / X-A)
 */
async function scrapeTFTAcademy(browser) {
  console.log('[1/3] 正在启动无头浏览器抓取 TFTAcademy (S / A / X-A)...');
  const context = await createFastContext(browser);
  const page = await context.newPage();

  const liveDict = { champions: {}, items: {} };
  page.on('response', async (resp) => {
    try {
      const url = resp.url();
      if (resp.status() !== 200) return;
      if (url.includes('champions?set=')) {
        const j = await resp.json();
        const arr = Array.isArray(j) ? j : Object.values(j || {});
        for (const c of arr) {
          const k = normKey(c.name || c.apiName || c.id || '');
          if (k) liveDict.champions[k] = { name: c.name || c.apiName, cost: Number(c.cost) || null };
        }
      } else if (url.includes('items?set=')) {
        const j = await resp.json();
        const arr = Array.isArray(j) ? j : Object.values(j || {});
        for (const it of arr) {
          const k = normKey(it.apiName || it.id || it.name || '');
          if (k) liveDict.items[k] = it.name || it.apiName;
        }
      }
    } catch (_) {}
  });

  await safeGoto(page, 'https://tftacademy.com/tierlist/comps', 'a[href*="/tierlist/comps/"]', 45000);
  await sleep(1500);

  const listResult = await page.evaluate(() => {
    const bodyText = document.body.innerText || '';
    const patchMatch = bodyText.match(/Patch\s+([0-9]+\.[0-9]+[a-z]?)/i);
    const patch = patchMatch ? patchMatch[1] : '19.2';

    const hasCompLink = (el) =>
      Boolean(el && el.querySelector && el.querySelector('a[href*="/tierlist/comps/"]'));

    // 仅从不含阵容链接的独立标题块判断主梯队（S/A/B/C/D/X），避免把 X 卡里的子徽标当成主梯队
    const detectMajorTierFromHeader = (el) => {
      if (!el || hasCompLink(el)) return '';
      const t = (el.innerText || '').trim();
      if (!t || t.length > 120) return '';
      const firstLine = (t.split(/\r?\n/)[0] || '').trim();
      if (/^S(?:\s+Tier)?(?:\s+[·•(-].*|$)/i.test(firstLine)) return 'S';
      if (/^A(?:\s+Tier)?(?:\s+[·•(-].*|$)/i.test(firstLine)) return 'A';
      if (/^B(?:\s+Tier)?(?:\s+[·•(-].*|$)/i.test(firstLine)) return 'B';
      if (/^C(?:\s+Tier)?(?:\s+[·•(-].*|$)/i.test(firstLine)) return 'C';
      if (/^D(?:\s+Tier)?(?:\s+[·•(-].*|$)/i.test(firstLine)) return 'D';
      if (/^X(?:\s+Tier)?(?:\s+[·•(-].*|$)/i.test(firstLine) || /^SITUATIONAL\b/i.test(firstLine)) {
        return 'X';
      }
      return '';
    };

    const SUB_A_RE = /^(?:A[+-]?|A\s*Tier|Tier\s*A|X\s*[-–\/:]\s*A)$/i;
    const SUB_OTHER_RE = /^(?:[BCD][+-]?|[BCD]\s*Tier|Tier\s*[BCD]|X\s*[-–\/:]\s*[BCD])$/i;
    const ATTR_A_RE = /(?:^|[^a-z])(?:a\s*tier|tier\s*a|x\s*[-–\/:]\s*a)(?:$|[^a-z0-9])/i;
    const SRC_A_RE = /(?:tier[-_]?a(?![a-z])|badge[-_]?a(?![a-z])|\/a\.(?:svg|png|webp|avif))/i;

    // 向上找到仅包含当前这 1 张卡片链接的最高父容器，避免扫到相邻卡片
    const getCardRoot = (a) => {
      let root = a;
      for (let i = 0; i < 4 && root.parentElement; i++) {
        const parent = root.parentElement;
        if (parent.tagName === 'BODY' || parent.tagName === 'MAIN') break;
        const linkCount = parent.querySelectorAll('a[href*="/tierlist/comps/"]').length;
        if (linkCount !== 1) break;
        const pText = (parent.innerText || '').trim();
        if (pText.length > 400) break;
        const pFirst = (pText.split(/\r?\n/)[0] || '').trim();
        if (/^[X](?:\s+Tier)?$/i.test(pFirst) || /^SITUATIONAL\b/i.test(pFirst)) break;
        root = parent;
      }
      return root;
    };

    const checkElementSubTier = (el) => {
      for (const node of el.childNodes || []) {
        if (node.nodeType === 3) {
          const val = (node.nodeValue || '').trim();
          if (val && SUB_A_RE.test(val)) return { tier: 'A', reason: `text:${val}` };
          if (val && SUB_OTHER_RE.test(val)) return { tier: 'OTHER', reason: `text:${val}` };
        }
      }
      const attrs = ['aria-label', 'title', 'alt', 'data-tier', 'data-grade', 'data-subtier', 'data-rank'];
      for (const attr of attrs) {
        const val = ((el.getAttribute && el.getAttribute(attr)) || '').trim();
        if (!val) continue;
        if (SUB_A_RE.test(val) || ATTR_A_RE.test(val)) {
          return { tier: 'A', reason: `${attr}:${val}` };
        }
      }
      if (el.tagName === 'IMG') {
        const src = (el.getAttribute('src') || '').toLowerCase();
        if (SRC_A_RE.test(src)) return { tier: 'A', reason: `img:${src.slice(-24)}` };
      }
      return null;
    };

    const detectXSubTier = (cardRoot, a) => {
      const allEls = [cardRoot, ...Array.from(cardRoot.querySelectorAll('*'))];
      let foundOther = null;
      for (const el of allEls) {
        const res = checkElementSubTier(el);
        if (res?.tier === 'A') return { isSubA: true, reason: res.reason };
        if (res?.tier === 'OTHER' && !foundOther) foundOther = res.reason;
      }

      const lines = (cardRoot.innerText || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const ln of lines) {
        if (SUB_A_RE.test(ln)) return { isSubA: true, reason: `line:${ln}` };
      }

      const sibCandidates = [cardRoot.previousElementSibling, a.previousElementSibling];
      for (const sib of sibCandidates) {
        if (!sib || hasCompLink(sib)) continue;
        const st = (sib.innerText || sib.textContent || '').trim();
        if (st && st.length <= 12 && SUB_A_RE.test(st)) {
          return { isSubA: true, reason: `sib:${st}` };
        }
      }

      const clsStr = allEls
        .slice(0, 40)
        .map((el) => (typeof el.className === 'string' ? el.className : ''))
        .join(' ');
      if (/(?:^|[\s_-])tier[-_]?a(?:$|[\s_-])/i.test(clsStr)) {
        return { isSubA: true, reason: 'class:tier-a' };
      }

      return { isSubA: false, reason: foundOther || 'no-a-badge' };
    };

    const anchors = Array.from(document.querySelectorAll('a[href*="/tierlist/comps/"]'));
    const seen = new Set();
    const collected = [];
    const xDebug = [];

    for (const a of anchors) {
      const href = a.getAttribute('href') || '';
      if (!href || href.endsWith('/tierlist/comps') || href.endsWith('/tierlist/comps/')) continue;
      if (seen.has(href)) continue;

      const cardRoot = getCardRoot(a);

      // 从 cardRoot 外层向上寻找真正的主梯队标题
      let cur = cardRoot.parentElement || a.parentElement;
      let tier = '';
      for (let depth = 0; depth < 9 && cur; depth++) {
        tier = detectMajorTierFromHeader(cur.previousElementSibling);
        if (tier) break;
        tier = detectMajorTierFromHeader(cur.firstElementChild);
        if (tier) break;
        cur = cur.parentElement;
      }

      // 极端单卡回退：若外层仍未定位，检查卡片紧邻标题
      if (!tier) {
        tier =
          detectMajorTierFromHeader(cardRoot.previousElementSibling) ||
          detectMajorTierFromHeader(a.previousElementSibling);
      }

      if (tier === 'S' || tier === 'A') {
        seen.add(href);
        collected.push({ href, tier, subTier: tier });
      } else if (tier === 'X') {
        const sub = detectXSubTier(cardRoot, a);
        const brief = (cardRoot.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const attrsSummary = Array.from(cardRoot.querySelectorAll('img, svg, [aria-label], [title]'))
          .map((el) => el.getAttribute('alt') || el.getAttribute('aria-label') || el.getAttribute('title') || '')
          .filter(Boolean)
          .slice(0, 5)
          .join(',');
        xDebug.push({ href, kept: sub.isSubA, reason: sub.reason, brief, attrsSummary });
        if (sub.isSubA) {
          seen.add(href);
          collected.push({ href, tier: 'X', subTier: 'A' });
        }
      }
    }

    return { patch, collected, totalLinksFound: anchors.length, xDebug };
  });

  console.log(
    `[TFTAcademy] 版本 ${listResult.patch} | 总链接 ${listResult.totalLinksFound} | 筛选 S/A/X-A 共 ${listResult.collected.length} 套`
  );
  if (listResult.xDebug.length > 0) {
    console.log(`[TFTAcademy X区检测] 共发现 ${listResult.xDebug.length} 张 X 级卡片：`);
    for (const xd of listResult.xDebug) {
      console.log(
        `  - ${xd.kept ? '保留' : '跳过'} [${xd.reason}] ${xd.href} | ${xd.brief}${xd.attrsSummary ? ` | attrs:${xd.attrsSummary}` : ''}`
      );
    }
  }

  const academyComps = [];
  for (const item of listResult.collected) {
    const fullUrl = item.href.startsWith('http') ? item.href : `https://tftacademy.com${item.href}`;
    console.log(`  -> 解析 TFTAcademy [${item.tier}] ${fullUrl}`);

    let parsed = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await safeGoto(page, fullUrl, 'h1, h2, img', attempt === 1 ? 35000 : 45000);

        try {
          const showNamesBtn = page.locator('text=/Show names/i').first();
          if (await showNamesBtn.isVisible({ timeout: 2000 })) {
            await showNamesBtn.click();
            await sleep(500);
          }
        } catch (_) {}

        const detail = await page.evaluate((knownKeys) => {
          const knownSet = new Set(knownKeys);
          const norm = (raw = '') =>
            String(raw)
              .replace(/^(?:(?:TFT\d*|DA|Item|Artifact|Set\d*)[_\s-]+)+/gi, '')
              .replace(/^DA(?=[A-Z])/g, '')
              .replace(/\d+$/g, '')
              .toLowerCase()
              .replace(/[^a-z]/g, '');

          const h1 = document.querySelector('h1');
          const h2 = document.querySelector('h2');
          const pageTitle = (document.title || '').replace(/TFT Comp Guide.*$/i, '').replace(/\|.*$/, '').trim();
          const rawH = (h1 ? h1.innerText : h2 ? h2.innerText : '').replace(/^COMPS\s+/i, '').replace(/\s+/g, ' ').trim();
          const name = rawH && rawH.length > 2 && rawH.length < 60 ? rawH : pageTitle;
          const h1Bottom = h1 ? h1.getBoundingClientRect().bottom : 80;

          const fullText = document.body.innerText || '';
          const styleMatch = fullText.match(/(Fast\s*[89]|1-Cost Reroll|2-Cost Reroll|3-Cost Reroll|Slow Roll|Level\s*\d)/i);
          const diffMatch = fullText.match(/\((EASY|MEDIUM|HARD)\)/i);

          const extractSection = (label) => {
            const re = new RegExp(
              `${label}\\s*\\n([\\s\\S]{10,450}?)(?=\\n(?:Stage \\d|General Tips|Flex Units|Alt Builds|Early Units|Item Priority|Augments|Positioning|B Tier|C Tier|X Tier|$))`,
              'i'
            );
            const m = fullText.match(re);
            return m ? m[1].replace(/\s+/g, ' ').trim() : '';
          };

          const allImgs = Array.from(document.querySelectorAll('img')).filter((img) => {
            if (img.closest('header, nav, footer, aside, a[href*="/tierlist/comps/"]')) return false;
            const r = img.getBoundingClientRect();
            return r.width >= 20 && r.y >= Math.max(0, h1Bottom - 30);
          });

          const unitImgs = [];
          const itemImgs = [];
          for (const img of allImgs) {
            const alt = (img.getAttribute('alt') || '').trim();
            const src = (img.getAttribute('src') || '').trim();
            const r = img.getBoundingClientRect();
            const srcLower = src.toLowerCase();

            let rawName = alt;
            if (!rawName) {
              const m = src.match(/([a-z0-9_-]+)\.(?:webp|png|jpg|avif)/i);
              if (m) rawName = m[1];
            }
            const k = norm(rawName);
            if (knownSet.has(k) && r.width >= 28) {
              unitImgs.push({ key: k, rawName, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) });
            } else if (srcLower.includes('item') || (alt && /^DA_|Item/i.test(alt))) {
              if (r.width <= 38) {
                itemImgs.push({ rawItem: rawName, x: Math.round(r.x), y: Math.round(r.y) });
              }
            }
          }

          const unitsFound = [];
          const unitSet = new Set();
          const baseY = unitImgs.length ? unitImgs[0].y : 0;
          for (const u of unitImgs) {
            if (unitsFound.length >= 9) break;
            if (unitsFound.length >= 6 && Math.abs(u.y - baseY) > 480) break;
            if (!unitSet.has(u.key)) {
              unitSet.add(u.key);
              unitsFound.push(u);
            }
          }

          const itemFoundByUnit = {};
          for (const it of itemImgs) {
            let nearest = null;
            let bestDist = 95;
            for (const u of unitsFound) {
              const d = Math.hypot(it.x - u.x, it.y - u.y);
              if (d < bestDist) {
                bestDist = d;
                nearest = u.key;
              }
            }
            if (nearest) {
              if (!itemFoundByUnit[nearest]) itemFoundByUnit[nearest] = [];
              if (!itemFoundByUnit[nearest].includes(it.rawItem) && itemFoundByUnit[nearest].length < 3) {
                itemFoundByUnit[nearest].push(it.rawItem);
              }
            }
          }

          return {
            name,
            playstyleEn: styleMatch ? styleMatch[1] : 'Fast 8',
            difficultyEn: diffMatch ? diffMatch[1] : 'MEDIUM',
            tipsEn: extractSection('General Tips'),
            stage2En: extractSection('Stage 2'),
            stage3En: extractSection('Stage 3'),
            stage4En: extractSection('Stage 4'),
            unitsFound,
            itemFoundByUnit,
          };
        }, KNOWN_UNIT_KEYS);

        const translatedUnits = detail.unitsFound.map((u, idx) => {
          const liveCost = liveDict.champions[u.key]?.cost || null;
          const tu = translateUnit(u.key, liveCost);
          return {
            key: tu.key,
            name: tu.name,
            cost: tu.cost,
            role: idx === 0 ? '主C' : idx === 1 ? '副C/主坦' : '',
          };
        });

        const translatedItems = Object.entries(detail.itemFoundByUnit).map(([uKey, itemsRaw]) => ({
          unit: translateUnit(uKey).name,
          items: itemsRaw.map((it) => translateItem(liveDict.items[normKey(it)] || it)),
        }));

        parsed = {
          slug: item.href.split('/').filter(Boolean).pop(),
          tier: item.tier,
          subTier: item.subTier,
          englishName: detail.name,
          playstyleEn: detail.playstyleEn,
          difficultyEn: detail.difficultyEn,
          units: translatedUnits,
          items: translatedItems,
          tipsEn: detail.tipsEn,
          stage2En: detail.stage2En,
          stage3En: detail.stage3En,
          stage4En: detail.stage4En,
        };
        break;
      } catch (err) {
        console.warn(`  [WARN] 抓取 ${fullUrl} 第 ${attempt} 次失败: ${err.message}`);
        if (attempt === 1) await sleep(1500);
      }
    }

    if (parsed) academyComps.push(parsed);
    await randDelay(700, 1400);
  }

  await context.close();
  return { patch: listResult.patch, comps: academyComps };
}

/**
 * 第二步：抓取 TFTable 钻石+ 全量数据与单阵构筑
 */
async function scrapeTFTable(browser) {
  console.log('[2/3] 正在抓取 TFTable 钻石+ 全量数据与单阵构筑...');
  const context = await createFastContext(browser);
  const page = await context.newPage();

  await safeGoto(page, 'https://tftable.cc/daily-stats', 'table tbody tr', 40000);
  const dailyStats = await page.evaluate(() => {
    const map = {};
    const rows = Array.from(document.querySelectorAll('table tbody tr'));
    for (const tr of rows) {
      const cells = Array.from(tr.querySelectorAll('td')).map((td) => (td.innerText || '').trim());
      if (cells.length < 3) continue;
      const name = cells[0].split('\n')[0].trim();
      const prMatch = cells[1].match(/([0-9.]+)%/);
      const avpMatch = cells[2].match(/([0-9]+\.[0-9]+)/);
      const deltaMatch = (cells[3] || '').match(/([+-][0-9]+\.[0-9]+)/);
      if (name && avpMatch) {
        map[name.toLowerCase()] = {
          name,
          playRate: prMatch ? `${prMatch[1]}%` : '-',
          playRateNum: prMatch ? parseFloat(prMatch[1]) : 0,
          avp: parseFloat(avpMatch[1]),
          patchDelta: deltaMatch ? deltaMatch[1] : '0.00',
        };
      }
    }
    return map;
  });

  await safeGoto(page, 'https://tftable.cc/meta', 'body', 40000);
  const metaShares = await page.evaluate(() => {
    const text = document.body.innerText || '';
    const sampleMatch = text.match(/19\.\d+\s*\/\s*Diamond\+\s*\/\s*([0-9.]+k)/i);
    const sample = sampleMatch ? sampleMatch[1] : '200k+';
    const winShare = {};
    const top4Share = {};

    const parseBlock = (startMarker, endMarker, target) => {
      const sIdx = text.indexOf(startMarker);
      if (sIdx === -1) return;
      const eIdx = endMarker ? text.indexOf(endMarker, sIdx + startMarker.length) : text.length;
      const chunk = text.slice(sIdx, eIdx === -1 ? text.length : eIdx);
      const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^[0-9]+\.[0-9]+%$/.test(lines[i + 1]) && !/Total|Unclassified|COMPS/i.test(lines[i])) {
          target[lines[i].toLowerCase()] = lines[i + 1];
        }
      }
    };

    parseBlock('Win Share', 'Top 4 Share', winShare);
    parseBlock('Top 4 Share', 'Comp performance trends', top4Share);
    return { sample, winShare, top4Share };
  });

  await safeGoto(page, 'https://tftable.cc/comps', 'a[href]', 40000);
  const compLinks = await page.evaluate(() => {
    const out = [];
    const seen = new Set();
    const links = Array.from(document.querySelectorAll('a[href]'));
    const skip = new Set(['/', '/meta', '/comps', '/daily-stats', '/trends', '/items', '/support', '/blog', '/changelog']);
    for (const a of links) {
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('/') || skip.has(href) || href.includes('/set') || href.includes('/items') || href.includes('/meta')) continue;
      if (seen.has(href)) continue;
      const name = (a.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean)[0] || '';
      if (!name || name.length > 42) continue;
      seen.add(href);
      out.push({ href, name });
    }
    return out;
  });

  console.log(
    `[TFTable] dailyStats ${Object.keys(dailyStats).length} 条 | comps入口 ${compLinks.length} 套 | 样本 ${metaShares.sample}`
  );

  const priorityLinks = compLinks
    .map((c) => ({ ...c, stats: dailyStats[c.name.toLowerCase()] || null }))
    .filter((c) => !c.stats || c.stats.playRateNum >= 0.6 || c.stats.avp <= 4.35)
    .slice(0, 18);

  const tftableComps = [];
  for (const c of priorityLinks) {
    const url = `https://tftable.cc${c.href}`;
    try {
      await safeGoto(page, url, 'img', 30000);

      const detail = await page.evaluate((knownKeys) => {
        const knownSet = new Set(knownKeys);
        const norm = (raw = '') =>
          String(raw)
            .replace(/^(?:(?:TFT\d*|DA|Item|Artifact|Set\d*)[_\s-]+)+/gi, '')
            .replace(/^DA(?=[A-Z])/g, '')
            .replace(/\d+$/g, '')
            .toLowerCase()
            .replace(/[^a-z]/g, '');

        const text = document.body.innerText || '';
        const avpM = text.match(/AVP:\s*([0-9]+\.[0-9]+)/i);
        const winM = text.match(/Win Rate:\s*([0-9.]+%)/i);

        const unitKeys = [];
        const unitSet = new Set();
        const imgs = Array.from(document.querySelectorAll('img'));
        for (const img of imgs) {
          const alt = (img.getAttribute('alt') || '').trim();
          const src = (img.getAttribute('src') || '').trim();
          let cand = alt;
          if (!cand) {
            const m = src.match(/([a-z0-9_-]+)\.(?:webp|png|jpg|avif)/i);
            if (m) cand = m[1];
          }
          const k = norm(cand);
          if (knownSet.has(k) && !unitSet.has(k) && unitKeys.length < 10) {
            unitSet.add(k);
            unitKeys.push(k);
          }
        }

        let topVariant = null;
        const varMatch = text.match(/VAR\.\s*1[\s\S]{0,180}?(\d+)%\s*AVP\s*([0-9]+\.[0-9]+)/i);
        if (varMatch) topVariant = { playRate: `${varMatch[1]}%`, avp: parseFloat(varMatch[2]) };

        const emblems = [];
        const embRegex = /([A-Za-z0-9\/ ]+Emblem)[\s\S]{0,80}?AVP\s*([0-9]+\.[0-9]+)/g;
        let em;
        while ((em = embRegex.exec(text)) !== null && emblems.length < 4) {
          emblems.push({ name: em[1].trim(), avp: parseFloat(em[2]) });
        }

        const pitfalls = [];
        const negRegex = /([A-Z][a-zA-Z' ]{3,28})\s+(-0\.[1-9]\d*)/g;
        let nm;
        while ((nm = negRegex.exec(text)) !== null && pitfalls.length < 3) {
          pitfalls.push(`${nm[1].trim()}(${nm[2]})`);
        }

        return {
          avpDetail: avpM ? parseFloat(avpM[1]) : null,
          winRateDetail: winM ? winM[1] : null,
          unitKeys,
          topVariant,
          emblems,
          pitfalls,
        };
      }, KNOWN_UNIT_KEYS);

      const keyLower = c.name.toLowerCase();
      const st = c.stats || {};
      tftableComps.push({
        slug: c.href.replace(/^\//, ''),
        name: c.name,
        avp: st.avp || detail.avpDetail || 4.35,
        playRate: st.playRate || '-',
        playRateNum: st.playRateNum || 0,
        patchDelta: st.patchDelta || '0.00',
        winShare: metaShares.winShare[keyLower] || '-',
        top4Share: metaShares.top4Share[keyLower] || '-',
        winRateDetail: detail.winRateDetail || '-',
        unitKeys: detail.unitKeys,
        topVariant: detail.topVariant,
        emblems: detail.emblems,
        pitfalls: detail.pitfalls,
      });
    } catch (err) {
      console.warn(`  [WARN] TFTable 抓取 ${url} 失败:`, err.message);
    }
    await randDelay(450, 900);
  }

  await context.close();
  return { sample: metaShares.sample, comps: tftableComps, dailyStats, metaShares };
}

/**
 * 第三步：配对 TFTAcademy 与 TFTable，结合中文底库与自动汉化生成最终数据
 */
async function matchAndDiff(academyData, tftableData) {
  console.log('[3/3] 正在配对 TFTAcademy 与 TFTable 并生成中文差异对比...');
  const matchedTFTableSlugs = new Set();
  const finalComps = [];

  for (const ac of academyData.comps) {
    const acKeys = ac.units.map((u) => u.key);
    const profile = findKnownProfile(ac.slug, ac.englishName, acKeys);

    let bestTF = null;
    let bestScore = 0;

    for (const tf of tftableData.comps) {
      let score = 0;
      const tfNameLow = `${tf.name} ${tf.slug}`.toLowerCase();
      if (profile && profile.tftableKeywords.some((kw) => tfNameLow.includes(kw))) {
        score += 1.2;
      }
      if (tf.unitKeys.length && acKeys.length) {
        const overlap = acKeys.filter((k) => tf.unitKeys.includes(k)).length;
        score += overlap / Math.max(1, Math.min(acKeys.length, tf.unitKeys.length));
      }
      const acWords = `${ac.slug} ${ac.englishName}`.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4);
      if (acWords.some((w) => tfNameLow.includes(w) && !['comps', 'reroll', 'fast', 'tier'].includes(w))) {
        score += 0.45;
      }
      if (score > bestScore && score >= 0.45) {
        bestScore = score;
        bestTF = tf;
      }
    }

    if (!bestTF && profile) {
      const dsHit = Object.values(tftableData.dailyStats || {}).find((d) =>
        profile.tftableKeywords.some((kw) => d.name.toLowerCase().includes(kw))
      );
      if (dsHit) {
        const kl = dsHit.name.toLowerCase();
        bestTF = {
          slug: kl.replace(/\s+/g, '_'),
          name: dsHit.name,
          avp: dsHit.avp,
          playRate: dsHit.playRate,
          playRateNum: dsHit.playRateNum,
          patchDelta: dsHit.patchDelta,
          winShare: tftableData.metaShares?.winShare?.[kl] || '-',
          top4Share: tftableData.metaShares?.top4Share?.[kl] || '-',
          winRateDetail: '-',
          unitKeys: [],
          topVariant: null,
          emblems: [],
          pitfalls: [],
        };
      }
    }

    if (bestTF) matchedTFTableSlugs.add(bestTF.slug);

    const mergedUnits =
      ac.units.length >= 5
        ? ac.units.map(({ name, cost, role }) => ({ name, cost, role }))
        : profile?.fallbackUnits || ac.units.map(({ name, cost, role }) => ({ name, cost, role }));
    const mergedItems = ac.items.length >= 2 ? ac.items : profile?.fallbackItems || ac.items;

    let tftableDiff = null;
    if (bestTF) {
      const tfUnitsZh = (bestTF.unitKeys || []).map((k) => translateUnit(k).name);
      const acUnitsZh = mergedUnits.map((u) => u.name);
      const onlyInTFTable = tfUnitsZh.filter((u) => !acUnitsZh.includes(u)).slice(0, 4);
      const onlyInAcademy = acUnitsZh.filter((u) => !tfUnitsZh.includes(u)).slice(0, 4);

      let verdict = '两站理解一致，稳定上分主力';
      if (bestTF.playRateNum >= 9.0) {
        verdict = `高分段极卷(${bestTF.playRate})，均名被拉至 ${bestTF.avp.toFixed(2)}，切忌硬冲`;
      } else if (bestTF.avp <= 4.05) {
        verdict = `两站共识真核！TFTable 钻石+ 均名仅 ${bestTF.avp.toFixed(2)} (${bestTF.patchDelta})`;
      } else if (ac.tier === 'S' && bestTF.avp >= 4.3) {
        verdict = `高分段略偏保分(均名 ${bestTF.avp.toFixed(2)})，吃鸡需追上限`;
      }

      const pitfallZh = (bestTF.pitfalls || []).map((p) => {
        const m = p.match(/^(.+)\((-[0-9.]+)\)$/);
        return m ? `禁带${translateItem(m[1])}(${m[2]})` : p;
      });
      const emblemZh = (bestTF.emblems || [])
        .slice(0, 3)
        .map((e) => `${translateItem(e.name)}(${e.avp.toFixed(2)})`);

      tftableDiff = {
        matchedName: bestTF.name,
        avp: bestTF.avp,
        playRate: bestTF.playRate,
        winShare: bestTF.winShare,
        top4Share: bestTF.top4Share,
        patchDelta: bestTF.patchDelta,
        verdict,
        onlyInTFTable,
        onlyInAcademy,
        topVariant: bestTF.topVariant
          ? `TFTable 高分段变体占比 ${bestTF.topVariant.playRate}，均名 ${bestTF.topVariant.avp.toFixed(2)}`
          : '',
        pitfallItems: pitfallZh,
        topEmblems: emblemZh,
      };
    }

    const styleZhMap = {
      '1-cost reroll': '1费赌狗(5级)',
      '2-cost reroll': '2费赌狗(6级)',
      '3-cost reroll': '3费赌狗(7级)',
      'fast 8': '4费速8运营',
      'fast 9': '速9/10上限',
    };
    const playstyleZh =
      profile?.playstyle || styleZhMap[(ac.playstyleEn || '').toLowerCase()] || '4费速8运营';
    const diffZh = ac.difficultyEn === 'EASY' ? '简单' : ac.difficultyEn === 'HARD' ? '困难' : '中等';

    let triggerSignals = profile?.triggerSignals || '';
    let itemPitfalls = profile?.itemPitfalls || '';
    let gameplan = profile?.gameplan || null;

    if (!profile) {
      const zhTip = await translateEnToZh(ac.tipsEn);
      triggerSignals = zhTip || '按前期装备与来牌顺势定阵';
      itemPitfalls = zhTip ? `【阵容理解】${zhTip}` : '';
      const stages = [];
      if (ac.stage2En) stages.push({ stage: '2阶段', text: await translateEnToZh(ac.stage2En) });
      if (ac.stage3En) stages.push({ stage: '3阶段', text: await translateEnToZh(ac.stage3En) });
      if (ac.stage4En) stages.push({ stage: '4阶段', text: await translateEnToZh(ac.stage4En) });
      gameplan = stages;
    }

    const displayName =
      profile?.name || `${mergedUnits.slice(0, 2).map((u) => u.name).join('')}体系`;

    const contestLevel = bestTF
      ? bestTF.playRateNum >= 9
        ? `极高 (${bestTF.playRate})`
        : bestTF.playRateNum >= 5.5
        ? `中高 (${bestTF.playRate})`
        : bestTF.playRateNum >= 2.5
        ? `中低 (${bestTF.playRate})`
        : `极低 (${bestTF.playRate})`
      : '中';

    const winDisplay =
      bestTF && bestTF.winRateDetail !== '-'
        ? bestTF.winRateDetail
        : bestTF && bestTF.winShare !== '-'
        ? `占比 ${bestTF.winShare}`
        : '-';

    finalComps.push({
      id: profile?.id || ac.slug.replace(/[^a-z0-9]+/gi, '_').toLowerCase(),
      name: displayName,
      englishName: ac.englishName,
      tier: ac.tier,
      playstyle: playstyleZh,
      difficulty: diffZh,
      roleTag: tftableDiff ? tftableDiff.verdict : `TFTAcademy ${ac.tier}级`,
      avpMaster: bestTF ? bestTF.avp : 4.3,
      top4Rate: bestTF && bestTF.top4Share !== '-' ? `占比 ${bestTF.top4Share}` : '-',
      winRate: winDisplay,
      contestLevel,
      matchupGood: profile?.matchupGood || ['按站位针对常规阵容'],
      matchupBad: profile?.matchupBad || ['大成九五上限'],
      triggerSignals,
      units: mergedUnits,
      items: mergedItems,
      itemPitfalls,
      augmentPriority: profile?.augmentPriority || '装备 > 经济 > 战力',
      recommendedAugments: profile?.recommendedAugments || [],
      unlockSteps: profile?.unlockSteps || [],
      gameplan: gameplan || [],
      positioning: profile?.positioning || [],
      tftableDiff,
    });
  }

  const darkHorses = tftableData.comps
    .filter((tf) => !matchedTFTableSlugs.has(tf.slug) && tf.avp <= 4.15 && tf.playRateNum >= 1.5)
    .map((tf) => ({
      name: tf.name,
      avp: tf.avp,
      playRate: tf.playRate,
      patchDelta: tf.patchDelta,
      note: `TFTable 钻石+ 均名 ${tf.avp.toFixed(2)} (${tf.patchDelta}) · 选取率 ${tf.playRate}，高分段低内卷黑马`,
    }));

  return { finalComps, darkHorses };
}

async function main() {
  const existingData = readExistingData();
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox'],
  });

  try {
    const academyData = await scrapeTFTAcademy(browser);
    const tftableData = await scrapeTFTable(browser);
    const { finalComps, darkHorses } = await matchAndDiff(academyData, tftableData);

    const validUnitCount = finalComps.filter((c) => (c.units || []).length >= 4).length;
    if (finalComps.length < 5 || validUnitCount < Math.ceil(finalComps.length * 0.7)) {
      console.error(
        `[熔断中止] 抓取异常：共 ${finalComps.length} 套，有效弈子仅 ${validUnitCount} 套，已保留旧数据。`
      );
      process.exitCode = 1;
      return;
    }

    const tierOrder = { S: 0, A: 1, X: 2 };
    finalComps.sort((a, b) => {
      const td = (tierOrder[a.tier] ?? 9) - (tierOrder[b.tier] ?? 9);
      if (td !== 0) return td;
      return (Number(a.avpMaster) || 4.5) - (Number(b.avpMaster) || 4.5);
    });

    const matchedCount = finalComps.filter((c) => c.tftableDiff).length;
    const sNames = finalComps
      .filter((c) => c.tier === 'S')
      .map((c) => `${c.name}(${Number(c.avpMaster).toFixed(2)})`);
    const darkNote = darkHorses.length
      ? `；TFTable 钻+ 黑马：${darkHorses.map((d) => `${d.name}(${d.avp.toFixed(2)})`).join('、')}`
      : '';

    const nowCn = formatBeijingTime();
    const output = {
      source: 'github_actions_auto',
      syncedAt: new Date().toISOString(),
      meta: {
        ...(existingData.meta || {}),
        patch: academyData.patch || existingData.meta?.patch || '19.2',
        updatedAt: nowCn,
        rankBenchmark: `TFTAcademy S/A/X-A × TFTable 钻石+ (${tftableData.sample})`,
        sources: `TFTAcademy ${academyData.patch} (S/A/X-A 主构建) + TFTable 钻石+ (${tftableData.sample} 差异校验)`,
        summary: `全自动校准完成（${nowCn}）：S级核心 ${sNames.join('、') || '见列表'}；共收录 ${finalComps.length} 套 S/A/X-A（成功配对 TFTable ${matchedCount} 套）${darkNote}。`,
        tftableDarkHorses: darkHorses,
        appVersion: 'v2.7',
      },
      comps: finalComps,
      augments: existingData.augments || [],
    };

    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(output, null, 2), 'utf-8');
    console.log(
      `[成功] 已更新 ${DATA_FILE}：共 ${finalComps.length} 套（TFTable 配对 ${matchedCount} 套，黑马 ${darkHorses.length} 套）。`
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[FATAL] 自动同步脚本报错（旧数据已保护未覆盖）:', err);
  process.exit(1);
});
