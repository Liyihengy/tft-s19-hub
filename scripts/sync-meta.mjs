/**
 * S19 冲分终端全自动同步引擎 (v2.7)
 * 规则：
 * 1. 主数据源：TFTAcademy (https://tftacademy.com/tierlist/comps) —— 仅抓取 S、A 及 X 级里的 A 级
 * 2. 交叉校验源：TFTable (https://tftable.cc) —— 抓取钻石+ 均名、吃鸡/前四占比、实测构筑、变体、纹章、神器与装备避坑
 * 3. 自动按核心弈子重合度配对，计算两站差异点 (tftableDiff)
 * 4. 熔断保护：抓不到有效阵容绝不覆盖旧的 data/meta_live.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { normKey, translateUnit, translateItem } from './set19-zh-dict.mjs';

const ROOT = process.cwd();
const DATA_FILE = path.join(ROOT, 'data', 'meta_live.json');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randDelay = (min = 1200, max = 2400) => sleep(min + Math.floor(Math.random() * (max - min)));

function readExistingData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    }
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
 * 第一步：使用真实浏览器抓取 TFTAcademy (S / A / X-A)
 * 支持网络词典拦截 + 点击 Show names + 鼠标 Hover Tooltip 兜底
 */
async function scrapeTFTAcademy(browser) {
  console.log('[1/3] 正在启动无头浏览器抓取 TFTAcademy (S / A / X-A)...');
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1440, height: 960 },
    locale: 'en-US',
  });
  const page = await context.newPage();

  // 自动截获页面加载的 Set 19 官方词典（英雄费用/装备名/海克斯）
  const liveDict = { champions: {}, items: {}, augments: {}, traits: {} };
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

  await page.goto('https://tftacademy.com/tierlist/comps', { waitUntil: 'networkidle', timeout: 60000 });
  await sleep(2500);

  // 提取当前版本号 + S / A / X(仅A子级) 的二级详情链接
  const listResult = await page.evaluate(() => {
    const bodyText = document.body.innerText || '';
    const patchMatch = bodyText.match(/Patch\s+([0-9]+\.[0-9]+[a-z]?)/i);
    const patch = patchMatch ? patchMatch[1] : '19.2';

    const anchors = Array.from(document.querySelectorAll('a[href*="/tierlist/comps/"]'));
    const seen = new Set();
    const collected = [];

    for (const a of anchors) {
      const href = a.getAttribute('href') || '';
      if (!href || href.endsWith('/tierlist/comps') || href.endsWith('/tierlist/comps/')) continue;
      if (seen.has(href)) continue;

      // 向上查找所属梯度区块 (S / A / B / C / X)
      let cur = a;
      let tier = '';
      for (let depth = 0; depth < 8 && cur; depth++) {
        const txt = (cur.innerText || '').trim();
        if (/^S(\s+Tier|\n|$)/i.test(txt)) { tier = 'S'; break; }
        if (/^A(\s+Tier|\n|$)/i.test(txt)) { tier = 'A'; break; }
        if (/^B(\s+Tier|\n|$)/i.test(txt)) { tier = 'B'; break; }
        if (/^C(\s+Tier|\n|$)/i.test(txt)) { tier = 'C'; break; }
        if (/^X(\s+Tier|\n|$)/i.test(txt) || /SITUATIONAL/i.test(txt)) { tier = 'X'; break; }
        cur = cur.parentElement;
      }

      // 仅保留 S、A，以及 X 级里面标注了 A 徽标的阵容
      if (tier === 'S' || tier === 'A') {
        seen.add(href);
        collected.push({ href, tier, subTier: tier, cardText: (a.innerText || '').trim() });
      } else if (tier === 'X') {
        const cardText = (a.innerText || '').trim();
        const badgeTexts = Array.from(a.querySelectorAll('span, div, p'))
          .map((el) => (el.textContent || '').trim())
          .filter(Boolean);
        const isSubA =
          badgeTexts.some((t) => /^A(\s*Tier)?$/i.test(t)) ||
          /^A\b/i.test(cardText);
        if (isSubA) {
          seen.add(href);
          collected.push({ href, tier: 'X', subTier: 'A', cardText });
        }
      }
    }

    return { patch, collected, totalLinksFound: anchors.length };
  });

  console.log(
    `[TFTAcademy] 识别到版本 ${listResult.patch}，总链接 ${listResult.totalLinksFound} 个，筛选后 S/A/X-A 共 ${listResult.collected.length} 套`
  );

  // 逐套进入二级页面抓取构筑（自动勾选 Show names，必要时执行 Hover 提取 Tooltip）
  const academyComps = [];
  for (const item of listResult.collected) {
    const fullUrl = item.href.startsWith('http') ? item.href : `https://tftacademy.com${item.href}`;
    console.log(`  -> 解析 TFTAcademy [${item.tier}] ${fullUrl}`);
    try {
      await page.goto(fullUrl, { waitUntil: 'networkidle', timeout: 45000 });
      await sleep(1500);

      // 优先点击 "Show names" 开关，让棋盘直接显示所有英雄名字
      try {
        const showNamesBtn = page.locator('text=/Show names/i').first();
        if (await showNamesBtn.isVisible({ timeout: 2500 })) {
          await showNamesBtn.click();
          await sleep(600);
        }
      } catch (_) {}

      const detail = await page.evaluate(() => {
        const titleEl = document.querySelector('h1, h2');
        const pageTitle = (document.title || '').replace(/TFT Comp Guide.*$/i, '').trim();
        const hTitle = titleEl ? titleEl.innerText.trim() : '';
        const name = hTitle && hTitle.length > 2 && hTitle.length < 60 ? hTitle : pageTitle;

        const fullText = document.body.innerText || '';
        const styleMatch = fullText.match(/(Fast\s*[89]|1-Cost Reroll|2-Cost Reroll|3-Cost Reroll|Slow Roll|Level\s*\d)/i);
        const diffMatch = fullText.match(/\((EASY|MEDIUM|HARD)\)/i);

        const extractSection = (label) => {
          const re = new RegExp(`${label}\\s*\\n([\\s\\S]{10,450}?)(?=\\n(?:Stage \\d|General Tips|Flex Units|Alt Builds|Early Units|Item Priority|Augments|Positioning|B Tier|C Tier|X Tier|$))`, 'i');
          const m = fullText.match(re);
          return m ? m[1].replace(/\s+/g, ' ').trim() : '';
        };

        // 从棋盘和图片 alt / 文本标签提取弈子与装备
        const unitImgs = Array.from(document.querySelectorAll('img')).map((img) => ({
          alt: (img.getAttribute('alt') || '').trim(),
          src: (img.getAttribute('src') || '').trim(),
          width: img.getBoundingClientRect().width,
          rect: {
            x: Math.round(img.getBoundingClientRect().x),
            y: Math.round(img.getBoundingClientRect().y),
          },
        }));

        const unitsFound = [];
        const unitSet = new Set();
        const itemFoundByUnit = {};

        for (const img of unitImgs) {
          const srcLower = img.src.toLowerCase();
          if (srcLower.includes('champion') || srcLower.includes('units') || srcLower.includes('tft19_')) {
            let rawName = img.alt;
            if (!rawName) {
              const m = img.src.match(/tft19_([a-z0-9]+)/i) || img.src.match(/([a-z0-9_-]+)\.(?:webp|png|jpg)/i);
              if (m) rawName = m[1];
            }
            const clean = rawName.replace(/^TFT\d*_/i, '').replace(/[_-]+/g, ' ').trim();
            if (clean && !unitSet.has(clean.toLowerCase()) && img.width >= 28 && unitsFound.length < 10) {
              unitSet.add(clean.toLowerCase());
              unitsFound.push({ rawName: clean, x: img.rect.x, y: img.rect.y });
            }
          }
        }

        // 查找贴在弈子头像附近的装备图标 (基于坐标就近归属)
        for (const img of unitImgs) {
          const srcLower = img.src.toLowerCase();
          if (srcLower.includes('item') || (img.alt && img.alt.startsWith('DA_'))) {
            let rawItem = img.alt.replace(/^DA_/i, '').trim();
            if (!rawItem) {
              const m = img.src.match(/([a-z0-9_-]+)\.(?:webp|png|jpg)/i);
              if (m) rawItem = m[1];
            }
            if (!rawItem || img.width > 36) continue;
            // 找最近的弈子
            let nearest = null;
            let bestDist = 90;
            for (const u of unitsFound) {
              const d = Math.hypot(img.rect.x - u.x, img.rect.y - u.y);
              if (d < bestDist) {
                bestDist = d;
                nearest = u.rawName;
              }
            }
            if (nearest) {
              if (!itemFoundByUnit[nearest]) itemFoundByUnit[nearest] = [];
              if (!itemFoundByUnit[nearest].includes(rawItem) && itemFoundByUnit[nearest].length < 3) {
                itemFoundByUnit[nearest].push(rawItem);
              }
            }
          }
        }

        // 海克斯推荐
        const augMatches = fullText.match(/DA_[A-Za-z0-9_]+/g) || [];
        const augments = [...new Set(augMatches.filter((x) => !x.includes('Component') && !x.includes('Stoneplate')))].slice(0, 6);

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
          augments,
        };
      });

      // 如果直接读 DOM 没拿到足够弈子，启用鼠标 Hover 棋盘格子读取 Tooltip（兜底方案）
      if (detail.unitsFound.length < 4) {
        console.log('    [Hover 兜底] 正在模拟鼠标悬停读取英雄 Tooltip...');
        const hexCandidates = page.locator('[class*="hex"], [class*="champion"], [class*="unit"]');
        const count = Math.min(await hexCandidates.count(), 18);
        const hovered = new Set();
        for (let i = 0; i < count; i++) {
          try {
            await hexCandidates.nth(i).hover({ timeout: 800 });
            await sleep(180);
            const tip = await page.evaluate(() => {
              const pop = document.querySelector('[role="tooltip"], [class*="tooltip"], [class*="popover"]');
              return pop ? (pop.innerText || '').split('\n')[0].trim() : '';
            });
            if (tip && tip.length < 24 && !hovered.has(tip.toLowerCase())) {
              hovered.add(tip.toLowerCase());
              detail.unitsFound.push({ rawName: tip, x: i * 50, y: 100 });
            }
          } catch (_) {}
        }
      }

      const translatedUnits = detail.unitsFound.slice(0, 9).map((u, idx) => {
        const k = normKey(u.rawName);
        const liveCost = liveDict.champions[k]?.cost || null;
        const tu = translateUnit(u.rawName, liveCost);
        return {
          key: tu.key,
          name: tu.name,
          cost: tu.cost,
          role: idx === 0 ? '主C' : idx === 1 ? '副C/主坦' : '',
        };
      });

      const translatedItems = Object.entries(detail.itemFoundByUnit).map(([uRaw, itemsRaw]) => ({
        unit: translateUnit(uRaw).name,
        items: itemsRaw.map((it) => translateItem(liveDict.items[normKey(it)] || it)),
      }));

      academyComps.push({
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
        augmentsEn: detail.augments,
      });
    } catch (err) {
      console.warn(`  [WARN] 抓取 ${fullUrl} 失败:`, err.message);
    }
    await randDelay(1000, 2000);
  }

  await context.close();
  return { patch: listResult.patch, comps: academyComps };
}

/**
 * 第二步：抓取 TFTable (钻石+ 实时均名、吃鸡/前四占比、详情构筑与变体)
 */
async function scrapeTFTable(browser) {
  console.log('[2/3] 正在抓取 TFTable 钻石+ 全量数据与单阵构筑...');
  const context = await browser.newContext({ userAgent: UA, viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();

  // 2.1 抓 daily-stats (Play Rate, AVP, Patch Changes)
  await page.goto('https://tftable.cc/daily-stats', { waitUntil: 'networkidle', timeout: 45000 });
  await sleep(1500);
  const dailyStats = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('table tbody tr'));
    const map = {};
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

  // 2.2 抓 meta 页 (Win Share, Top 4 Share, Sample Size)
  await page.goto('https://tftable.cc/meta', { waitUntil: 'networkidle', timeout: 45000 });
  await sleep(1500);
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

  // 2.3 抓 comps 图鉴页获取所有真实链接
  await page.goto('https://tftable.cc/comps', { waitUntil: 'networkidle', timeout: 45000 });
  await sleep(1500);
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

  console.log(`[TFTable] 获取到 ${compLinks.length} 套实测阵容入口（样本量 ${metaShares.sample}）`);

  // 2.4 抓取核心与高热度阵容的 TFTable 详情页（优先抓选取率 >= 0.6% 或均名 <= 4.35 的阵容，控制在 18 套以内防超时）
  const priorityLinks = compLinks
    .map((c) => {
      const st = dailyStats[c.name.toLowerCase()];
      return { ...c, stats: st || null };
    })
    .filter((c) => !c.stats || c.stats.playRateNum >= 0.6 || c.stats.avp <= 4.35)
    .slice(0, 18);

  const tftableComps = [];
  for (const c of priorityLinks) {
    const url = `https://tftable.cc${c.href}`;
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 35000 });
      await sleep(900);

      const detail = await page.evaluate(() => {
        const text = document.body.innerText || '';
        const avpM = text.match(/AVP:\s*([0-9]+\.[0-9]+)/i);
        const winM = text.match(/Win Rate:\s*([0-9.]+%)/i);

        // 提取 Primary Composition 里的弈子（从带 alt 的英雄图或名称）
        const primarySection = document.body;
        const unitNames = [];
        const unitSet = new Set();
        const imgs = Array.from(primarySection.querySelectorAll('img[alt]'));
        for (const img of imgs) {
          const alt = (img.getAttribute('alt') || '').trim();
          const src = (img.getAttribute('src') || '').toLowerCase();
          if (alt && (src.includes('champion') || src.includes('unit')) && !unitSet.has(alt.toLowerCase()) && unitNames.length < 10) {
            unitSet.add(alt.toLowerCase());
            unitNames.push(alt);
          }
        }

        // 提取 VAR. 1 变体信息
        let topVariant = null;
        const varMatch = text.match(/VAR\.\s*1[\s\S]{0,180}?(\d+)%\s*AVP\s*([0-9]+\.[0-9]+)/i);
        if (varMatch) {
          topVariant = {
            playRate: `${varMatch[1]}%`,
            avp: parseFloat(varMatch[2]),
          };
        }

        // 提取 Comp Emblems
        const emblems = [];
        const embRegex = /([A-Za-z0-9/ ]+Emblem)[\s\S]{0,80}?AVP\s*([0-9]+\.[0-9]+)/g;
        let em;
        while ((em = embRegex.exec(text)) !== null && emblems.length < 4) {
          emblems.push({ name: em[1].trim(), avp: parseFloat(em[2]) });
        }

        // 提取负收益避坑装备 (Unnecessary 列里的负值如 -0.18)
        const pitfalls = [];
        const negRegex = /([A-Z][a-zA-Z' ]{3,28})\s+(-0\.[1-9]\d*)/g;
        let nm;
        while ((nm = negRegex.exec(text)) !== null && pitfalls.length < 3) {
          pitfalls.push(`${nm[1].trim()}(${nm[2]})`);
        }

        return {
          avpDetail: avpM ? parseFloat(avpM[1]) : null,
          winRateDetail: winM ? winM[1] : null,
          unitsEn: unitNames,
          topVariant,
          emblems,
          pitfalls,
        };
      });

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
        unitsEn: detail.unitsEn,
        unitKeys: detail.unitsEn.map((u) => normKey(u)),
        topVariant: detail.topVariant,
        emblems: detail.emblems,
        pitfalls: detail.pitfalls,
      });
    } catch (err) {
      console.warn(`  [WARN] TFTable 抓取 ${url} 失败:`, err.message);
    }
    await randDelay(600, 1200);
  }

  await context.close();
  return { sample: metaShares.sample, comps: tftableComps, dailyStats };
}

/**
 * 第三步：按核心弈子重合度配对 TFTAcademy 与 TFTable，自动算出差异点
 */
function matchAndDiff(academyData, tftableData, existingData) {
  console.log('[3/3] 正在按核心弈子重合度交叉对比 TFTAcademy 与 TFTable...');
  const oldComps = existingData.comps || [];
  const matchedTFTableSlugs = new Set();

  const findOldComp = (acUnits, acName) => {
    const acKeys = new Set(acUnits.map((u) => u.key));
    let best = null;
    let bestScore = 0;
    for (const oc of oldComps) {
      let score = 0;
      const ocKeys = (oc.units || []).map((u) => normKey(u.name));
      for (const u of oc.units || []) {
        if (acUnits.some((au) => au.name === u.name)) score += 1;
      }
      if (oc.englishName && acName && oc.englishName.toLowerCase().includes(acName.toLowerCase().slice(0, 5))) {
        score += 2;
      }
      if (score > bestScore && score >= 3) {
        bestScore = score;
        best = oc;
      }
    }
    return best;
  };

  const finalComps = academyData.comps.map((ac) => {
    const acKeys = ac.units.map((u) => u.key);
    let bestTF = null;
    let bestScore = 0;

    for (const tf of tftableData.comps) {
      if (!tf.unitKeys.length) continue;
      const overlap = acKeys.filter((k) => tf.unitKeys.includes(k));
      const baseRatio = overlap.length / Math.max(1, Math.min(acKeys.length, tf.unitKeys.length));
      // 主 C 命中加权
      const carryBonus = acKeys[0] && tf.unitKeys.includes(acKeys[0]) ? 0.25 : 0;
      const nameBonus =
        ac.englishName.toLowerCase().includes(tf.name.toLowerCase().split(' ')[0]) ? 0.2 : 0;
      const total = baseRatio + carryBonus + nameBonus;
      if (total > bestScore && total >= 0.45) {
        bestScore = total;
        bestTF = tf;
      }
    }

    if (bestTF) matchedTFTableSlugs.add(bestTF.slug);

    const oldComp = findOldComp(ac.units, ac.englishName);

    // 计算两站构筑差异
    let tftableDiff = null;
    if (bestTF) {
      const tfUnitsZh = bestTF.unitsEn.map((u) => translateUnit(u).name);
      const acUnitsZh = ac.units.map((u) => u.name);
      const onlyInTFTable = tfUnitsZh.filter((u) => !acUnitsZh.includes(u)).slice(0, 4);
      const onlyInAcademy = acUnitsZh.filter((u) => !tfUnitsZh.includes(u)).slice(0, 4);

      let verdict = '两站理解一致，稳定上分主力';
      if (bestTF.playRateNum >= 9.0) {
        verdict = `高分段极卷(${bestTF.playRate})，均名被拉至 ${bestTF.avp.toFixed(2)}，切忌硬冲`;
      } else if (bestTF.avp <= 4.05) {
        verdict = `两站共识真核！TFTable 钻石+ 均名仅 ${bestTF.avp.toFixed(2)} (${bestTF.patchDelta})`;
      } else if (ac.tier === 'S' && bestTF.avp >= 4.30) {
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

    // 组合最终阵容对象（兼容终端全部渲染字段）
    const styleZhMap = {
      '1-cost reroll': '1费赌狗(5级)',
      '2-cost reroll': '2费赌狗(6级)',
      '3-cost reroll': '3费赌狗(7级)',
      'fast 8': '4费速8运营',
      'fast 9': '速9/10上限',
    };
    const playstyleZh =
      styleZhMap[(ac.playstyleEn || '').toLowerCase()] || oldComp?.playstyle || ac.playstyleEn || '4费速8运营';

    const diffZh =
      ac.difficultyEn === 'EASY' ? '简单' : ac.difficultyEn === 'HARD' ? '困难' : '中等';

    const displayName = oldComp?.name || `${ac.units.slice(0, 2).map((u) => u.name).join('')}体系`;
    const mergedUnits = ac.units.length >= 4 ? ac.units.map(({ name, cost, role }) => ({ name, cost, role })) : oldComp?.units || [];
    const mergedItems = ac.items.length >= 2 ? ac.items : oldComp?.items || [];

    const contestLevel = bestTF
      ? bestTF.playRateNum >= 9
        ? `极高 (${bestTF.playRate})`
        : bestTF.playRateNum >= 5.5
        ? `中高 (${bestTF.playRate})`
        : bestTF.playRateNum >= 2.5
        ? `中低 (${bestTF.playRate})`
        : `极低 (${bestTF.playRate})`
      : oldComp?.contestLevel || '中';

    return {
      id: oldComp?.id || ac.slug.replace(/[^a-z0-9]+/gi, '_').toLowerCase(),
      name: displayName,
      englishName: ac.englishName,
      tier: ac.tier,
      playstyle: playstyleZh,
      difficulty: diffZh,
      roleTag: tftableDiff ? tftableDiff.verdict : oldComp?.roleTag || `TFTAcademy ${ac.tier}级`,
      avpMaster: bestTF ? bestTF.avp : oldComp?.avpMaster || 4.3,
      top4Rate: bestTF && bestTF.top4Share !== '-' ? `占比 ${bestTF.top4Share}` : oldComp?.top4Rate || '-',
      winRate: bestTF && bestTF.winRateDetail !== '-' ? bestTF.winRateDetail : oldComp?.winRate || '-',
      contestLevel,
      matchupGood: oldComp?.matchupGood || ['按站位针对常规阵容'],
      matchupBad: oldComp?.matchupBad || ['大成九五上限'],
      triggerSignals: oldComp?.triggerSignals || ac.tipsEn || '按前期装备与来牌顺势定阵',
      units: mergedUnits,
      items: mergedItems,
      itemPitfalls: oldComp?.itemPitfalls || (ac.tipsEn ? `【阵容理解】${ac.tipsEn}` : ''),
      augmentPriority: oldComp?.augmentPriority || '装备 > 经济 > 战力',
      recommendedAugments: oldComp?.recommendedAugments || ac.augmentsEn || [],
      unlockSteps: oldComp?.unlockSteps || [],
      gameplan:
        oldComp?.gameplan ||
        [
          ac.stage2En ? { stage: '2阶段', text: ac.stage2En } : null,
          ac.stage3En ? { stage: '3阶段', text: ac.stage3En } : null,
          ac.stage4En ? { stage: '4阶段', text: ac.stage4En } : null,
        ].filter(Boolean),
      positioning: oldComp?.positioning || [],
      tftableDiff,
    };
  });

  // 自动识别 TFTable 高分段黑马（未进 TFTAcademy S/A/X-A，但钻+ 均名 <= 4.15 且选取率 >= 1.5%）
  const darkHorses = tftableData.comps
    .filter((tf) => !matchedTFTableSlugs.has(tf.slug) && tf.avp <= 4.15 && tf.playRateNum >= 1.5)
    .map((tf) => ({
      name: tf.name,
      avp: tf.avp,
      playRate: tf.playRate,
      patchDelta: tf.patchDelta,
      note: `TFTable 钻石+ 均名 ${tf.avp.toFixed(2)} (${tf.patchDelta}) · 选取率 ${tf.playRate}，TFTAcademy 未列 S/A 但高分段偷分极强`,
    }));

  return { finalComps, darkHorses };
}

async function main() {
  const existingData = readExistingData();
  const browser = await chromium.launch({ headless: true });

  try {
    const academyData = await scrapeTFTAcademy(browser);
    const tftableData = await scrapeTFTable(browser);
    const { finalComps, darkHorses } = matchAndDiff(academyData, tftableData, existingData);

    // === 熔断保护校验 ===
    const validUnitCount = finalComps.filter((c) => (c.units || []).length >= 4).length;
    if (finalComps.length < 5 || validUnitCount < Math.ceil(finalComps.length * 0.7)) {
      console.error(
        `[熔断中止] 本次抓取异常：共 ${finalComps.length} 套，其中有效弈子阵容仅 ${validUnitCount} 套。已保留旧版 data/meta_live.json 未做覆盖！`
      );
      process.exitCode = 1;
      return;
    }

    // 排序：S -> A -> X，同级按 TFTable 均名从低到高
    const tierOrder = { S: 0, A: 1, X: 2 };
    finalComps.sort((a, b) => {
      const td = (tierOrder[a.tier] ?? 9) - (tierOrder[b.tier] ?? 9);
      if (td !== 0) return td;
      return (Number(a.avpMaster) || 4.5) - (Number(b.avpMaster) || 4.5);
    });

    const sNames = finalComps.filter((c) => c.tier === 'S').map((c) => `${c.name}(${Number(c.avpMaster).toFixed(2)})`);
    const darkNote = darkHorses.length
      ? `；TFTable 钻+ 冷门黑马：${darkHorses.map((d) => `${d.name}(${d.avp.toFixed(2)})`).join('、')}`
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
        summary: `全自动校准完成（${nowCn}）：S级核心 ${sNames.join('、') || '见列表'}；共收录 ${finalComps.length} 套 S/A/X-A 阵容并附带 TFTable 构筑差异对比${darkNote}。`,
        tftableDarkHorses: darkHorses,
        appVersion: 'v2.7',
      },
      comps: finalComps,
      augments: existingData.augments || [],
    };

    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(output, null, 2), 'utf-8');
    console.log(`[成功] 已更新 ${DATA_FILE}：共 ${finalComps.length} 套 S/A/X-A 阵容，识别黑马 ${darkHorses.length} 套。`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[FATAL] 自动同步脚本报错（旧数据已保护未覆盖）:', err);
  process.exit(1);
});
