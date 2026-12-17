/**
 * S19 冲分终端 v3.0 纯照搬引擎 (100% TFTAcademy)
 * 基于实测接口与真实 DOM：
 * - 官方全量字典：/api/assets/{champions,items,augments}?set=19
 * - 精准区块：成型阵容 / 4×7 站位网格 / 8海克斯(含阶位与图标) / Flex替换卡 / 备选出装 / 前期过渡 / 抢装顺序 / 阶段运营 / 云顶代码
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { normKey, translateUnit, translateItem } from './set19-zh-dict.mjs';

const ROOT = process.cwd();
const DATA_FILE = path.join(ROOT, 'data', 'meta_live.json');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BLOCKED_HOSTS = [
  'googlesyndication', 'doubleclick', 'google-analytics', 'googletagmanager',
  'amazon-adsystem', 'adnxs', 'rubiconproject', 'pubmatic', 'openx', 'criteo',
  'prebid', 'apstag', 'hadron', 'ads-2118', 'taboola', 'outbrain', 'clarity.ms',
  'hotjar', 'facebook.net', 'tiktok.com', 'scorecardresearch', 'quantserve',
  'btloader', 'nitropay', 'playwire', 'id5-sync', '33across', 'crwdcntrl',
];

// 补充 set19-zh-dict.mjs 中可能缺失的英雄中文名
const EXTRA_UNITS_ZH = {
  aphelios: '厄斐琉斯',
  ezreal: '伊泽瑞尔',
  shyvana: '希瓦娜',
  blitzcrank: '布里茨',
  caitlyn: '凯特琳',
  darius: '德莱厄斯',
  fiora: '菲奥娜',
  gangplank: '普朗克',
  hecarim: '赫卡里姆',
  irelia: '艾瑞莉娅',
  jarvaniv: '嘉文四世',
  jayce: '杰斯',
  katarina: '卡特琳娜',
  kindred: '千珏',
  kled: '克烈',
  leblanc: '乐芙兰',
  lissandra: '丽桑卓',
  maokai: '茂凯',
  morgana: '莫甘娜',
  nami: '娜美',
  nocturne: '魔腾',
  ornn: '奥恩',
  pantheon: '潘森',
  poppy: '波比',
  rumble: '兰博',
  sejuani: '瑟庄妮',
  shen: '慎',
  sivir: '希维尔',
  soraka: '索拉卡',
  tahmkench: '塔姆',
  taliyah: '塔莉垭',
  twitch: '图奇',
  urgot: '厄加特',
  varus: '韦鲁斯',
  veigar: '维迦',
  vex: '薇古丝',
  viktor: '维克托',
  warwick: '沃里克',
  zoe: '佐伊',
  zyra: '婕拉',
};

const PRIORITY_ZH = {
  items: '装备',
  econ: '经济',
  combat: '战力',
  emblems: '转职',
  emblem: '转职',
  traits: '羁绊',
};

// 高频海克斯国服译名表（其余自动走中文翻译并保留英文原名对照）
const AUGMENT_ZH = {
  portableforge: '便携锻炉',
  livingforge: '活体锻炉',
  heroicgrabbag: '英勇福袋',
  heroicgrabbagplus: '英勇福袋+',
  prismaticpipeline: '棱彩管道',
  prismaticticket: '棱彩门票',
  tradesector: 'DD街区',
  pandorasitems: '潘朵拉的装备',
  pandorasitemsii: '潘朵拉的装备 II',
  pandorasitemsiiplus: '潘朵拉的装备 II+',
  pandorasitemsiii: '潘朵拉的装备 III',
  pandorasbench: '潘朵拉的备战席',
  buriedtreasures: '埋藏的宝藏',
  buriedtreasuresii: '埋藏的宝藏 II',
  buriedtreasuresiii: '埋藏的宝藏 III',
  componentbuffet: '散件自助餐',
  itemgrabbag: '装备百宝袋',
  itemgrabbagi: '装备百宝袋 I',
  biggrabbag: '大百宝袋',
  luckygloves: '幸运手套',
  luckyglovesplus: '幸运手套+',
  thievesgang: '窃贼帮派',
  levelup: '升级咯！',
  lategamespecialist: '后期专家',
  hedgefund: '对冲基金',
  richgetricher: '利滚利',
  richgetricherplus: '利滚利+',
  raininggold: '天降金币',
  raininggoldplus: '天降金币+',
  spoilsofwar: '战利品订阅',
  spoilsofwar: '战利品订阅',
  ascension: '飞升',
  finalascension: '终极飞升',
  cyberneticuplink: '源计划链路',
  cyberneticuplinkii: '源计划链路 II',
  cyberneticuplinkiii: '源计划链路 III',
  cyberneticbulk: '源计划巨块',
  healingorbs: '治疗法球',
  healingorbsi: '治疗法球 I',
  healingorbsii: '治疗法球 II',
  harmacist: '药剂师',
  jeweledlotus: '珠光莲花',
  unifiedresistance: '联合抵抗',
  martyr: '殉道者',
  pumpingup: '激昂墓志铭',
  epoch: '纪元',
  epochplus: '纪元+',
  clearmind: '清晰头脑',
  clutteredmind: '纷乱头脑',
  patientstudy: '耐心学习',
  starsareborn: '新星诞生',
  twomuchvalue: '二费活力',
  threestothemax: '三费成众',
  rollingfordays: '滚雪球刷新',
  investmentstrategy: '投资策略',
  silverdestiny: '白银命运',
  goldendestiny: '黄金命运',
  prismaticdestiny: '棱彩命运',
  callingcard: '名片',
  flexible: '灵活变通',
  placebo: '安慰剂',
  placeboplus: '安慰剂+',
  slammin: '猛砸装备',
  slamminplus: '猛砸装备+',
  carepackage: '空投补给',
  birthdaypresent: '生日礼物',
  newrecruit: '新兵入队',
  tacticianskitchen: '策略家厨房',
  wanderingtrainer: '漫游训练师',
  expectedunexpectedness: '意料之中的意外',
  wartimeeconomy: '战时经济',
  forwardthinking: '前瞻思维',
  glasscannon: '玻璃大炮',
  littlebuddies: '小伙伴',
  standalone: '孤身铁板',
  pairsof4: '四费成双',
  epicrolldown: '史诗级刷新',
  swordoverflow: '大剑溢流',
  rodoverflow: '大棒溢流',
  bowoverflow: '反曲弓溢流',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randDelay = (min = 450, max = 900) => sleep(min + Math.floor(Math.random() * (max - min)));

const translateCache = new Map();
async function translateEnToZh(text = '') {
  const clean = String(text || '').trim();
  if (!clean || /[\u4e00-\u9fa5]{3,}/.test(clean)) return clean;
  if (translateCache.has(clean)) return translateCache.get(clean);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(clean.slice(0, 550))}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const resp = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!resp.ok) return clean;
    const data = await resp.json();
    const out = Array.isArray(data?.[0]) ? data[0].map((seg) => seg?.[0] || '').join('') : '';
    const res = out.trim() || clean;
    translateCache.set(clean, res);
    return res;
  } catch (_) {
    return clean;
  }
}

function zhUnit(rawName = '', enFallback = '', costHint = null) {
  const tu = translateUnit(rawName || enFallback, costHint);
  if (/[\u4e00-\u9fa5]/.test(tu.name)) return tu;
  const k = normKey(rawName || enFallback);
  if (EXTRA_UNITS_ZH[k]) return { key: k, name: EXTRA_UNITS_ZH[k], cost: costHint || tu.cost || 3 };
  return { key: k, name: enFallback || tu.name, cost: costHint || tu.cost || 3 };
}

async function zhItem(rawName = '', enFallback = '') {
  const t1 = translateItem(enFallback || rawName);
  if (/[\u4e00-\u9fa5]/.test(t1)) return t1;
  const t2 = translateItem(rawName);
  if (/[\u4e00-\u9fa5]/.test(t2)) return t2;
  const cleanEn = (enFallback || rawName || '')
    .replace(/^(?:(?:TFT\d*|DA|Item|Artifact)[_\s-]+)+/gi, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
  if (!cleanEn) return '未知装备';
  return await translateEnToZh(cleanEn);
}

async function zhAugment(enName = '', rawApiName = '') {
  const cleanEn = String(enName || rawApiName || '')
    .replace(/^(?:(?:TFT\d*|DA|Augment|Set\d*)[_\s-]+)+/gi, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanEn) return { zh: '', en: '' };
  const k = cleanEn.toLowerCase().replace(/\+/g, 'plus').replace(/[^a-z0-9]/g, '');
  if (AUGMENT_ZH[k]) return { zh: AUGMENT_ZH[k], en: cleanEn };
  const kBase = k.replace(/(?:iii|ii|i|plus)+$/, '');
  if (AUGMENT_ZH[kBase]) {
    const suffix = cleanEn.match(/(\s+(?:I{1,3}\+?)|\+)$/)?.[0] || '';
    return { zh: `${AUGMENT_ZH[kBase]}${suffix}`, en: cleanEn };
  }
  const zh = await translateEnToZh(cleanEn);
  return { zh, en: cleanEn };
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

async function createFastContext(browser) {
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1440, height: 1080 },
    locale: 'en-US',
  });

  // 劫持剪贴板写入，读取点击复制按钮生成的云顶代码
  await context.addInitScript(() => {
    window.__copiedTeamCode = '';
    const capture = (txt) => {
      const s = String(txt || '').trim();
      if (/^02[0-9A-Za-z]{12,}TFTSet\d+/i.test(s)) window.__copiedTeamCode = s;
    };
    try {
      const origWrite = navigator.clipboard?.writeText?.bind(navigator.clipboard);
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (txt) => {
            capture(txt);
            if (origWrite) {
              try { await origWrite(txt); } catch (_) {}
            }
          },
          readText: async () => window.__copiedTeamCode || '',
        },
        configurable: true,
      });
    } catch (_) {}
    document.addEventListener('copy', () => {
      const sel = window.getSelection?.()?.toString?.() || '';
      capture(sel);
    });
  });

  await context.route('**/*', (route) => {
    const url = route.request().url().toLowerCase();
    if (BLOCKED_HOSTS.some((h) => url.includes(h))) return route.abort();
    return route.continue();
  });
  return context;
}

async function safeGoto(page, url, waitSelector = null, timeout = 45000) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  if (waitSelector) {
    await page.waitForSelector(waitSelector, { timeout: 15000 }).catch(() => {});
  }
  await sleep(1600);
}

async function scrapeTFTAcademy(browser) {
  console.log('[1/3] 打开 TFTAcademy 梯队页并拉取 Set 19 官方全量字典...');
  const context = await createFastContext(browser);
  const page = await context.newPage();

  await safeGoto(page, 'https://tftacademy.com/tierlist/comps', 'a[href*="/tierlist/comps/"]', 45000);
  await sleep(1200);

  // 直接调用 TFTAcademy 官方静态资源接口（已在探针中验证 200 OK）
  const assets = await page.evaluate(async () => {
    const fetchArr = async (url) => {
      try {
        const r = await fetch(url);
        if (!r.ok) return [];
        const j = await r.json();
        if (Array.isArray(j)) return j;
        for (const v of Object.values(j || {})) {
          if (Array.isArray(v)) return v;
        }
      } catch (_) {}
      return [];
    };
    const [champions, items, augments] = await Promise.all([
      fetchArr('/api/assets/champions?set=19'),
      fetchArr('/api/assets/items?set=19'),
      fetchArr('/api/assets/augments?set=19'),
    ]);
    return {
      champions: champions.map((c) => ({
        apiName: c.apiName || c.id || '',
        name: c.name || '',
        cost: Number(c.cost) || 3,
      })),
      items: items.map((it) => ({
        apiName: it.apiName || it.id || '',
        name: it.name || '',
      })),
      augments: augments.map((ag) => ({
        apiName: ag.apiName || ag.id || '',
        name: ag.name || '',
        tier: Number(ag.tier) || 2,
      })),
    };
  });

  console.log(
    `[官方字典] 英雄 ${assets.champions.length} 个 | 装备 ${assets.items.length} 个 | 海克斯 ${assets.augments.length} 个`
  );

  // 按页面垂直分带精确识别 S / A / X 梯队，彻底避免 X-A 子标与主梯队混淆
  const listResult = await page.evaluate(() => {
    const bodyText = document.body.innerText || '';
    const patch = bodyText.match(/Patch\s+([0-9]+\.[0-9]+[a-z]?)/i)?.[1] || '19.2';

    // 找出 S / A / B / C / D / X 梯队大标题的垂直位置
    const tierHeaders = [];
    const headerRe = /^(S|A|B|C|D|X)\s+TIER$/i;
    const allEls = Array.from(document.querySelectorAll('div, h1, h2, h3, h4, span, section'));
    for (const el of allEls) {
      if (el.closest('nav, header, footer')) continue;
      if (el.querySelector('a[href*="/tierlist/comps/"]')) continue;
      const t = (el.innerText || '').trim().replace(/\s+/g, ' ');
      const m = t.match(headerRe);
      if (m) {
        const r = el.getBoundingClientRect();
        if (r.height > 10 && r.width > 10) {
          tierHeaders.push({ tier: m[1].toUpperCase(), top: r.top + window.scrollY });
        }
      }
    }
    // 按垂直位置排序并去重同梯队
    tierHeaders.sort((a, b) => a.top - b.top);
    const dedupHeaders = [];
    const seenT = new Set();
    for (const h of tierHeaders) {
      if (!seenT.has(h.tier)) {
        seenT.add(h.tier);
        dedupHeaders.push(h);
      }
    }

    const getCardRoot = (a) => {
      let cur = a;
      for (let i = 0; i < 4 && cur.parentElement; i++) {
        const p = cur.parentElement;
        if (p.tagName === 'BODY' || p.tagName === 'MAIN') break;
        if (p.querySelectorAll('a[href*="/tierlist/comps/"]').length !== 1) break;
        if ((p.innerText || '').length > 500) break;
        cur = p;
      }
      return cur;
    };

    const detectXSubTier = (cardRoot) => {
      const lines = (cardRoot.innerText || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      for (const ln of lines) {
        if (/^(?:A[+-]?|A\s*TIER|TIER\s*A|X\s*[-–\/:]\s*A)$/i.test(ln)) {
          return { isA: true, reason: `line:${ln}` };
        }
      }
      const els = [cardRoot, ...Array.from(cardRoot.querySelectorAll('*'))];
      for (const el of els) {
        for (const attr of ['alt', 'title', 'aria-label', 'data-tier', 'data-subtier', 'data-grade']) {
          const val = (el.getAttribute?.(attr) || '').trim();
          if (val && /^(?:A[+-]?|A\s*TIER|TIER\s*A|X\s*[-–\/:]\s*A)$/i.test(val)) {
            return { isA: true, reason: `${attr}:${val}` };
          }
        }
        const cls = typeof el.className === 'string' ? el.className : '';
        if (/(?:^|[\s_-])(?:tier[-_]?a|bg-tier-a|text-tier-a)(?:$|[\s_-])/i.test(cls)) {
          return { isA: true, reason: `class:${cls.slice(0, 40)}` };
        }
      }
      return { isA: false, reason: `lines:${lines.slice(0, 3).join('|')}` };
    };

    const anchors = Array.from(document.querySelectorAll('a[href*="/tierlist/comps/"]'));
    const seen = new Set();
    const collected = [];
    const xDebug = [];

    for (const a of anchors) {
      const href = a.getAttribute('href') || '';
      if (!href || /\/tierlist\/comps\/?$/.test(href) || seen.has(href)) continue;

      const ay = a.getBoundingClientRect().top + window.scrollY;
      let tier = '';
      for (const h of dedupHeaders) {
        if (h.top <= ay + 45) tier = h.tier;
      }

      if (tier === 'S' || tier === 'A') {
        seen.add(href);
        collected.push({ href, tier, subTier: tier });
      } else if (tier === 'X') {
        const cardRoot = getCardRoot(a);
        const sub = detectXSubTier(cardRoot);
        xDebug.push({ href, kept: sub.isA, reason: sub.reason });
        if (sub.isA) {
          seen.add(href);
          collected.push({ href, tier: 'X', subTier: 'A' });
        }
      }
    }

    return { patch, headers: dedupHeaders, collected, xDebug };
  });

  console.log(
    `[TFTAcademy 梯队] 版本 ${listResult.patch} | 识别到分带: ${listResult.headers.map((h) => h.tier).join(',')} | 共收录 S/A/X-A: ${listResult.collected.length} 套`
  );
  if (listResult.xDebug.length > 0) {
    console.log(`[X区检测] 共 ${listResult.xDebug.length} 张 X 级卡片：`);
    for (const xd of listResult.xDebug) {
      console.log(`  - ${xd.kept ? '保留(X-A)' : '跳过'} ${xd.href} (${xd.reason})`);
    }
  }

  // 构建查询索引
  const champByApi = {};
  const champByNorm = {};
  for (const c of assets.champions) {
    if (c.apiName) champByApi[c.apiName.toLowerCase()] = c;
    const k = normKey(c.apiName || c.name);
    if (k) champByNorm[k] = c;
  }
  const itemByApi = {};
  const itemByNorm = {};
  for (const it of assets.items) {
    if (it.apiName) itemByApi[it.apiName.toLowerCase()] = it;
    const k = normKey(it.apiName || it.name);
    if (k) itemByNorm[k] = it;
  }
  const augByApi = {};
  const augByNorm = {};
  for (const ag of assets.augments) {
    if (ag.apiName) augByApi[ag.apiName.toLowerCase()] = ag;
    const k = normKey(ag.apiName || ag.name);
    if (k) augByNorm[k] = ag;
  }

  console.log('[2/3] 开始逐套提取详情页结构化数据...');
  const comps = [];

  for (let idx = 0; idx < listResult.collected.length; idx++) {
    const item = listResult.collected[idx];
    const fullUrl = item.href.startsWith('http') ? item.href : `https://tftacademy.com${item.href}`;
    console.log(`  -> [${idx + 1}/${listResult.collected.length}] [${item.tier === 'X' ? 'X-A' : item.tier}] ${fullUrl}`);

    let parsed = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await safeGoto(page, fullUrl, '.bg-surface', attempt === 1 ? 35000 : 45000);

        // 在页面内直接基于真实 DOM 精确提取所有模块
        const raw = await page.evaluate(({ champApiList, itemApiList, augApiList }) => {
          const champApiSet = new Set(champApiList);
          const itemApiSet = new Set(itemApiList);
          const augApiSet = new Set(augApiList);

          const norm = (s = '') =>
            String(s)
              .replace(/^(?:(?:TFT\d*|DA|Item|Artifact|Augment|Set\d*)[_\s-]+)+/gi, '')
              .replace(/^DA(?=[A-Z])/g, '')
              .replace(/\d+$/g, '')
              .toLowerCase()
              .replace(/[^a-z]/g, '');

          const stemFromSrc = (src = '') => {
            const m = String(src).match(/\/([^/?#]+?)\.(?:webp|png|jpg|jpeg|avif|svg)(?:\?|$)/i);
            return m ? m[1] : '';
          };

          const getImgKey = (img) => (img.getAttribute('alt') || '').trim() || stemFromSrc(img.getAttribute('src') || '');

          const classifyImg = (img) => {
            const src = img.getAttribute('src') || '';
            const srcLow = src.toLowerCase();
            const key = getImgKey(img);
            const keyLow = key.toLowerCase();
            if (!key) return null;
            if (srcLow.includes('/augments/') || augApiSet.has(keyLow)) {
              return { kind: 'augment', apiName: key, src };
            }
            if (srcLow.includes('/items/') || srcLow.includes('/artifacts/') || itemApiSet.has(keyLow)) {
              return { kind: 'item', apiName: key, src };
            }
            if (srcLow.includes('/champions/') || champApiSet.has(keyLow)) {
              return { kind: 'champion', apiName: key, src };
            }
            return null;
          };

          // 从 JSON-LD 读取官方标题与简介（探针已确认存在）
          let ldHeadline = '';
          let ldDesc = '';
          for (const sc of document.querySelectorAll('script[type="application/ld+json"]')) {
            try {
              const j = JSON.parse(sc.textContent || '{}');
              const main = j.mainEntity || j;
              if (main?.headline) ldHeadline = String(main.headline).trim();
              if (main?.description) ldDesc = String(main.description).trim();
            } catch (_) {}
          }

          // 精准查找每个 .bg-surface 功能卡片
          const findCard = (title) => {
            const target = title.toLowerCase();
            const titles = Array.from(document.querySelectorAll('div, h2, h3, h4, span, p')).filter(
              (el) =>
                !el.closest('nav, header, footer') &&
                el.children.length <= 2 &&
                (el.innerText || '').trim().toLowerCase() === target
            );
            for (const el of titles) {
              const card = el.closest('.bg-surface');
              if (card) return card;
            }
            return titles[0]?.parentElement || null;
          };

          // 给定单个英雄格子 DOM，提取英雄 + 装备 + 是否三星
          const parseUnitTile = (tileEl) => {
            if (!tileEl) return null;
            const imgs = Array.from(tileEl.querySelectorAll('img'));
            let champ = null;
            const items = [];
            const seenItems = new Set();

            for (const img of imgs) {
              const info = classifyImg(img);
              if (!info) continue;
              if (info.kind === 'champion' && !champ) {
                champ = { apiName: info.apiName, icon: info.src };
              } else if (info.kind === 'item') {
                // 允许重复装备（如双正义、双石像鬼）
                if (items.length < 3) items.push({ apiName: info.apiName, icon: info.src });
              }
            }
            if (!champ) return null;

            // 检测头顶三星标（探针确认：三星容器位于英雄顶部的 z-1 区域，含 3 个小星 svg/icon）
            let stars = 2;
            const txt = tileEl.innerText || '';
            if (/★{3}|3\*/.test(txt)) {
              stars = 3;
            } else {
              const starImgs = tileEl.querySelectorAll('img[src*="star" i], img[alt*="star" i], [class*="three-star" i]');
              if (starImgs.length >= 1) {
                stars = 3;
              } else {
                const svgs = Array.from(tileEl.querySelectorAll('svg')).filter((s) => {
                  const r = s.getBoundingClientRect();
                  return r.width >= 4 && r.width <= 16 && r.height >= 4 && r.height <= 16;
                });
                if (svgs.length >= 3) stars = 3;
              }
            }

            return { ...champ, stars, items };
          };

          // 从某个功能卡片里提取全部英雄（自动定位每个英雄的独立外框，不依赖坐标距离）
          const extractUnitsFromCard = (card) => {
            if (!card) return [];
            const champImgs = Array.from(card.querySelectorAll('img')).filter((img) => {
              const c = classifyImg(img);
              const r = img.getBoundingClientRect();
              return c?.kind === 'champion' && r.width >= 24 && r.width <= 110;
            });

            const tiles = [];
            const seenTile = new Set();
            for (const img of champImgs) {
              // 向上找只包含 1 张英雄图的最高格子容器（同时包住底部装备栏和顶部三星标）
              let tile = img.parentElement;
              for (let d = 0; d < 5 && tile && tile !== card; d++) {
                const parent = tile.parentElement;
                if (!parent || parent === card) break;
                const pChamps = Array.from(parent.querySelectorAll('img')).filter(
                  (im) => classifyImg(im)?.kind === 'champion'
                ).length;
                if (pChamps !== 1) break;
                tile = parent;
              }
              if (tile && !seenTile.has(tile)) {
                seenTile.add(tile);
                const parsed = parseUnitTile(tile);
                if (parsed) tiles.push(parsed);
              }
            }
            return tiles;
          };

          const earlyCard = findCard('Early Units');
          const itemPrioCard = findCard('Item Priority');
          const flexCard = findCard('Flex Units');
          const altCard = findCard('Alt Builds');
          const augCard = findCard('Augments');
          const posCard = findCard('Positioning Example');
          const tipsCard = findCard('General Tips');
          const s2Card = findCard('Stage 2');
          const s3Card = findCard('Stage 3');
          const s4Card = findCard('Stage 4');

          const namedCards = new Set(
            [earlyCard, itemPrioCard, flexCard, altCard, augCard, posCard, tipsCard, s2Card, s3Card, s4Card].filter(Boolean)
          );

          // 1) 顶部成型阵容卡片（排除已命名的子卡片，找含英雄数最多的 .bg-surface）
          const allSurface = Array.from(document.querySelectorAll('.bg-surface')).filter((c) => !namedCards.has(c));
          let topUnits = [];
          for (const c of allSurface) {
            const u = extractUnitsFromCard(c);
            if (u.length > topUnits.length) topUnits = u;
          }

          // 2) Early Units / Flex Units / Alt Builds
          const earlyUnits = extractUnitsFromCard(earlyCard);
          const flexUnits = extractUnitsFromCard(flexCard);
          const altBuilds = extractUnitsFromCard(altCard);

          // 3) Item Priority 抢装顺序
          const itemPriority = [];
          if (itemPrioCard) {
            const imgs = Array.from(itemPrioCard.querySelectorAll('img'))
              .map((img) => ({ info: classifyImg(img), x: img.getBoundingClientRect().x }))
              .filter((x) => x.info?.kind === 'item')
              .sort((a, b) => a.x - b.x);
            for (const x of imgs) {
              itemPriority.push({ apiName: x.info.apiName, icon: x.info.src });
            }
          }

          // 4) Augments（直接读取 img[alt] = apiName + src + 优先级文字，零悬停！）
          const augments = [];
          let augmentPriorityEn = [];
          if (augCard) {
            const aImgs = Array.from(augCard.querySelectorAll('img'));
            const seenAug = new Set();
            for (const img of aImgs) {
              const info = classifyImg(img);
              if (info?.kind === 'augment' && !seenAug.has(info.apiName)) {
                seenAug.add(info.apiName);
                augments.push({ apiName: info.apiName, icon: info.src });
              }
            }
            const prioMatches = (augCard.innerText || '').match(/\b(Items|Econ|Combat|Emblems?|Traits)\b/gi) || [];
            augmentPriorityEn = [...new Set(prioMatches.map((s) => s.toLowerCase()))];
          }

          // 5) Positioning Example（精准读取 4 行 × 7 列 DOM 网格）
          const positioning = [];
          if (posCard) {
            const boardEl = Array.from(posCard.querySelectorAll('div')).find((d) => {
              const rows = Array.from(d.children);
              return rows.length === 4 && rows.every((row) => row.children.length === 7);
            });
            if (boardEl) {
              Array.from(boardEl.children).forEach((rowEl, rIdx) => {
                Array.from(rowEl.children).forEach((cellEl, cIdx) => {
                  const unit = parseUnitTile(cellEl);
                  if (unit) {
                    positioning.push({ ...unit, row: rIdx + 1, col: cIdx + 1 });
                  }
                });
              });
            }
          }

          // 6) 文字说明与玩法/难度
          const cleanText = (card, title) => {
            if (!card) return '';
            return (card.innerText || '')
              .replace(new RegExp(`^\\s*${title}\\s*`, 'i'), '')
              .replace(/\s+/g, ' ')
              .trim();
          };

          const bodyText = document.body.innerText || '';
          const styleMatch = bodyText.match(/(Fast\s*[89]|1-Cost Reroll|2-Cost Reroll|3-Cost Reroll|Slow Roll|Level\s*\d)/i);
          const diffMatch = bodyText.match(/\((EASY|MEDIUM|HARD)\)/i);

          // 检查页面 HTML 内是否已明文包含云顶阵容码
          const inlineCode = (document.documentElement.innerHTML || '').match(/02[0-9A-Fa-f]{16,}TFTSet\d+/)?.[0] || '';

          return {
            englishName: ldHeadline || (document.title || '').replace(/TFT Comp Guide.*$/i, '').replace(/\|.*$/, '').trim(),
            playstyleEn: styleMatch ? styleMatch[1] : 'Fast 8',
            difficultyEn: diffMatch ? diffMatch[1] : 'MEDIUM',
            topUnits,
            earlyUnits,
            itemPriority,
            flexUnits,
            altBuilds,
            augments,
            augmentPriorityEn,
            positioning,
            tipsEn: cleanText(tipsCard, 'General Tips') || ldDesc,
            stage2En: cleanText(s2Card, 'Stage 2'),
            stage3En: cleanText(s3Card, 'Stage 3'),
            stage4En: cleanText(s4Card, 'Stage 4'),
            inlineCode,
          };
        }, {
          champApiList: Object.keys(champByApi),
          itemApiList: Object.keys(itemByApi),
          augApiList: Object.keys(augByApi),
        });

        // 7) 尝试点击顶部工具栏的复制按钮捕获云顶代码（放在所有 DOM 读取完成后执行，绝对安全）
        let teamCode = raw.inlineCode || '';
        if (!teamCode) {
          await page.evaluate(() => { window.__copiedTeamCode = ''; });
          // 找到顶部右侧工具栏里带复制图标的按钮（避开导航与最后一个关闭 X 按钮）
          const copyBtnCount = await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('main button, [class*="bg-surface"] button')).filter((b) => {
              if (b.closest('nav, header, footer')) return false;
              const r = b.getBoundingClientRect();
              const label = `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.innerText || ''}`.toLowerCase();
              if (/close|sidebar|show names|toggle|set 19|list|grid/i.test(label)) return false;
              return r.top >= 60 && r.top <= 260 && r.width >= 20 && r.width <= 64 && r.height >= 20 && r.height <= 44;
            });
            btns.forEach((b, i) => b.setAttribute('data-probe-copy-idx', String(i)));
            return btns.length;
          });
          // 跳过最后一个按钮（截图里最后一个黄色按钮是关闭 X），依次点击测试
          const maxTry = Math.max(0, Math.min(copyBtnCount - 1, 3));
          for (let bi = maxTry - 1; bi >= 0; bi--) {
            await page.locator(`[data-probe-copy-idx="${bi}"]`).click({ timeout: 1200 }).catch(() => {});
            await sleep(180);
            teamCode = await page.evaluate(() => window.__copiedTeamCode || '');
            if (teamCode) break;
          }
        }

        // 8) 中文化所有数据
        const translateUnitList = async (list = []) => {
          const out = [];
          for (const u of list) {
            const meta = champByApi[u.apiName.toLowerCase()] || champByNorm[normKey(u.apiName)];
            const tu = zhUnit(u.apiName, meta?.name || '', meta?.cost || null);
            const itemsZh = [];
            for (const it of u.items || []) {
              const iMeta = itemByApi[it.apiName.toLowerCase()] || itemByNorm[normKey(it.apiName)];
              itemsZh.push({
                name: await zhItem(it.apiName, iMeta?.name || ''),
                icon: it.icon || '',
              });
            }
            out.push({
              name: tu.name,
              en: meta?.name || u.apiName,
              cost: tu.cost,
              stars: u.stars || 2,
              icon: u.icon || '',
              items: itemsZh,
            });
          }
          return out;
        };

        const finalUnitsRaw = raw.topUnits.length >= 4 ? raw.topUnits : raw.positioning;
        const units = await translateUnitList(finalUnitsRaw);
        const earlyUnits = await translateUnitList(raw.earlyUnits);
        const flexUnits = await translateUnitList(raw.flexUnits);
        const altBuilds = await translateUnitList(raw.altBuilds);

        const positioning = [];
        for (const p of raw.positioning) {
          const meta = champByApi[p.apiName.toLowerCase()] || champByNorm[normKey(p.apiName)];
          const tu = zhUnit(p.apiName, meta?.name || '', meta?.cost || null);
          const itemsZh = [];
          for (const it of p.items || []) {
            const iMeta = itemByApi[it.apiName.toLowerCase()] || itemByNorm[normKey(it.apiName)];
            itemsZh.push({
              name: await zhItem(it.apiName, iMeta?.name || ''),
              icon: it.icon || '',
            });
          }
          positioning.push({
            row: p.row,
            col: p.col,
            name: tu.name,
            cost: tu.cost,
            stars: p.stars || 2,
            icon: p.icon || '',
            items: itemsZh,
          });
        }

        const itemPriority = [];
        for (const ip of raw.itemPriority) {
          const iMeta = itemByApi[ip.apiName.toLowerCase()] || itemByNorm[normKey(ip.apiName)];
          itemPriority.push({
            name: await zhItem(ip.apiName, iMeta?.name || ''),
            icon: ip.icon || '',
          });
        }

        const augmentList = [];
        for (const ag of raw.augments) {
          const aMeta = augByApi[ag.apiName.toLowerCase()] || augByNorm[normKey(ag.apiName)];
          const tr = await zhAugment(aMeta?.name || '', ag.apiName);
          augmentList.push({
            name: tr.zh || aMeta?.name || ag.apiName,
            en: tr.en || aMeta?.name || ag.apiName,
            tier: aMeta?.tier || 2,
            icon: ag.icon || '',
          });
        }

        const augmentPriority = raw.augmentPriorityEn.length
          ? raw.augmentPriorityEn.map((k) => PRIORITY_ZH[k] || k).join(' > ')
          : '装备 > 经济 > 战力';

        const [tipsZh, s2Zh, s3Zh, s4Zh] = await Promise.all([
          translateEnToZh(raw.tipsEn),
          translateEnToZh(raw.stage2En),
          translateEnToZh(raw.stage3En),
          translateEnToZh(raw.stage4En),
        ]);

        const gameplan = [];
        if (s2Zh) gameplan.push({ stage: '2阶段', text: s2Zh });
        if (s3Zh) gameplan.push({ stage: '3阶段', text: s3Zh });
        if (s4Zh) gameplan.push({ stage: '4阶段', text: s4Zh });

        const styleZhMap = {
          '1-cost reroll': '1费赌狗',
          '2-cost reroll': '2费赌狗',
          '3-cost reroll': '3费赌狗',
          'fast 8': '4费速8',
          'fast 9': '速9上限',
        };
        const playstyle = styleZhMap[(raw.playstyleEn || '').toLowerCase()] || raw.playstyleEn || '运营';
        const difficulty = raw.difficultyEn === 'EASY' ? '简单' : raw.difficultyEn === 'HARD' ? '困难' : '中等';

        // 自动按带装备的主C（或高费核心）生成清晰的中文标题，永不过时
        const carries = [...units]
          .sort((a, b) => (b.items.length - a.items.length) || (b.stars - a.stars) || (b.cost - a.cost))
          .slice(0, 2)
          .map((u) => u.name);
        const displayName = carries.length ? `${carries.join(' · ')} (${playstyle})` : raw.englishName;

        const slug = item.href.split('/').filter(Boolean).pop();
        parsed = {
          id: slug.replace(/[^a-z0-9]+/gi, '_').toLowerCase(),
          name: displayName,
          englishName: raw.englishName,
          tier: item.tier,
          subTier: item.subTier,
          playstyle,
          difficulty,
          teamCode,
          sourceUrl: fullUrl,
          units,
          earlyUnits,
          itemPriority,
          flexUnits,
          altBuilds,
          augmentPriority,
          augmentList,
          positioning,
          tips: tipsZh,
          gameplan,
        };

        console.log(
          `     [已采] ${parsed.name} | 弈子:${units.length} | 站位:${positioning.length} | 海克斯:${augmentList.length} | Flex:${flexUnits.map((u) => u.name).join(',') || '无'} | 备选:${altBuilds.length} | 代码:${teamCode ? '有' : '无'}`
        );
        break;
      } catch (err) {
        console.warn(`  [WARN] 抓取 ${fullUrl} 第 ${attempt} 次失败: ${err.message}`);
        if (attempt === 1) await sleep(1200);
      }
    }

    if (parsed) comps.push(parsed);
    await randDelay(400, 800);
  }

  await context.close();
  return { patch: listResult.patch, comps };
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox'],
  });

  try {
    const { patch, comps } = await scrapeTFTAcademy(browser);

    const validCount = comps.filter((c) => (c.units || []).length >= 4).length;
    if (comps.length < 5 || validCount < Math.ceil(comps.length * 0.7)) {
      console.error(`[熔断中止] 异常：仅 ${comps.length} 套，有效 ${validCount} 套，已保留旧数据。`);
      process.exitCode = 1;
      return;
    }

    const tierOrder = { S: 0, A: 1, X: 2 };
    comps.sort((a, b) => (tierOrder[a.tier] ?? 9) - (tierOrder[b.tier] ?? 9));

    const nowCn = formatBeijingTime();
    const output = {
      source: 'tftacademy_direct_v3',
      syncedAt: new Date().toISOString(),
      meta: {
        patch: patch || '19.2',
        updatedAt: nowCn,
        appVersion: 'v3.0',
        totalComps: comps.length,
      },
      comps,
    };

    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(output, null, 2), 'utf-8');
    console.log(`[3/3 完成] 已写入 ${DATA_FILE}，共 ${comps.length} 套 TFTAcademy 阵容。`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[FATAL] 自动同步失败（旧数据已保护）:', err);
  process.exit(1);
});
