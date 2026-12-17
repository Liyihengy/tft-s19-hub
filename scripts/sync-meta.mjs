/**
 * S19 冲分终端 v3.3 纯照搬引擎 (100% TFTAcademy + 羁绊/三纹章数据)
 * 新增：
 * - 同步拉取 /api/assets/traits?set=19 及英雄羁绊归属，识别纹章与阶位节点
 * - 为每套阵容计算基础羁绊人数 (traitCounts) 与 Flex 补位羁绊 (flexTraitUnits)
 * 保留 v3.2 全部能力：
 * - 梯队顶部 Y 锚点、隐藏移动端 DOM 过滤、4×7 格位、Flex 左上角替换卡、海克斯、云顶代码、串行限速机翻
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

// 高频羁绊参考译名（未命中走机翻，前端同时保留英文原名方便对照）
const TRAIT_ZH = {
  jazz: '爵士乐',
  pentakill: '五杀摇滚',
  heartsteel: '心之钢',
  kda: 'K/DA',
  truedamage: '真实伤害',
  ionicspark: '离子火花',
  disco: '迪斯科',
  emo: '情绪摇滚',
  punk: '朋克',
  country: '乡村乐',
  hyperpop: '超流行',
  '8bit': '8比特',
  illbeats: '音浪刺客',
  edm: '电子舞曲',
  bodyguard: '保镖',
  bruiser: '格斗家',
  brawler: '斗士',
  juggernaut: '主宰',
  guardian: '护卫',
  sentinel: '秘术卫士',
  vanguard: '重装战士',
  bastion: '堡垒卫士',
  swiftstriker: '迅捷射手',
  sharpshooter: '强袭射手',
  rapidfire: '疾射枪手',
  bigshot: '大腕射手',
  executioner: '裁决使',
  slayer: '裁决使',
  sorcerer: '法师',
  spellweaver: '法师',
  dazzler: '耀光使',
  mosher: '舞者',
  edgelord: '刀锋领主',
  crowddiver: '音浪刺客',
  superfan: '超级粉丝',
  prodigy: '天才',
};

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
  bandofthieves: '窃贼帮派',
  bandofthievesii: '窃贼帮派 II',
  bandofthievesiiplus: '窃贼帮派 II+',
  thievesgang: '窃贼帮派',
  levelup: '升级咯！',
  lategamespecialist: '后期专家',
  hedgefund: '对冲基金',
  richgetricher: '利滚利',
  richgetricherplus: '利滚利+',
  raininggold: '天降金币',
  raininggoldplus: '天降金币+',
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
const randDelay = (min = 400, max = 800) => sleep(min + Math.floor(Math.random() * (max - min)));

// 羁绊规范键（保留 8-bit 等名称中的数字）
function normTraitKey(raw = '') {
  return String(raw || '')
    .replace(/^(?:(?:TFT\d*|DA|Item|Trait|Set\d*)[_\s-]+)+/gi, '')
    .replace(/^DA(?=[A-Z])/g, '')
    .replace(/(?:19|18|17)$/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

// 兼容多种数据结构提取羁绊激活人数节点
function parseTraitBreakpoints(t = {}) {
  const nums = new Set();
  const pushNum = (v) => {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 12) nums.add(n);
  };
  for (const field of ['effects', 'tiers', 'breakpoints', 'levels', 'styles']) {
    const arr = t[field];
    if (!Array.isArray(arr)) continue;
    for (const el of arr) {
      if (typeof el === 'number' || (typeof el === 'string' && /^\d+$/.test(el.trim()))) {
        pushNum(el);
      } else if (el && typeof el === 'object') {
        pushNum(el.minUnits ?? el.min ?? el.units ?? el.count ?? el.threshold ?? el.amount);
      }
    }
  }
  if (nums.size === 0) {
    const desc = String(t.description || t.desc || '');
    for (const m of desc.matchAll(/\((\d{1,2})\)/g)) pushNum(m[1]);
    if (nums.size === 0) {
      for (const m of desc.matchAll(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{1,2}))?(?:\s*\/\s*(\d{1,2}))?\b/g)) {
        [m[1], m[2], m[3], m[4]].filter(Boolean).forEach(pushNum);
      }
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

const translateCache = new Map();
async function translateEnToZh(text = '') {
  const clean = String(text || '').trim();
  if (!clean || /[\u4e00-\u9fa5]{3,}/.test(clean)) return clean;
  if (translateCache.has(clean)) return translateCache.get(clean);

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await sleep(attempt === 1 ? 120 : 500);
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(clean.slice(0, 550))}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5500);
      const resp = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (resp.status === 429 && attempt === 1) continue;
      if (!resp.ok) return clean;
      const data = await resp.json();
      const out = Array.isArray(data?.[0]) ? data[0].map((seg) => seg?.[0] || '').join('') : '';
      const res = out.trim() || clean;
      translateCache.set(clean, res);
      return res;
    } catch (_) {
      if (attempt === 2) return clean;
    }
  }
  return clean;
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

async function zhTrait(enName = '', rawApiName = '') {
  const cleanEn = String(enName || rawApiName || '')
    .replace(/^(?:(?:TFT\d*|DA|Trait|Set\d*)[_\s-]+)+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanEn) return { zh: '', en: '' };
  const k = normTraitKey(cleanEn);
  if (TRAIT_ZH[k]) return { zh: TRAIT_ZH[k], en: cleanEn };
  const zh = await translateEnToZh(cleanEn);
  return { zh, en: cleanEn };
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

  // 同时拦截 clipboard.writeText 与 execCommand('copy')，捕获动态生成的云顶代码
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
    try {
      const origExec = document.execCommand?.bind(document);
      if (origExec) {
        document.execCommand = function (cmd, ...args) {
          if (String(cmd).toLowerCase() === 'copy') {
            const ae = document.activeElement;
            if (ae && typeof ae.value === 'string') capture(ae.value);
            capture(window.getSelection?.()?.toString?.() || '');
          }
          return origExec(cmd, ...args);
        };
      }
    } catch (_) {}
    document.addEventListener('copy', () => {
      capture(window.getSelection?.()?.toString?.() || '');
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
  console.log('[1/3] 打开 TFTAcademy 梯队页并拉取 Set 19 站内资源字典...');
  const context = await createFastContext(browser);
  const page = await context.newPage();

  await safeGoto(page, 'https://tftacademy.com/tierlist/comps', 'a[href*="/tierlist/comps/"]', 45000);
  await sleep(1500);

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
    const [champions, items, augments, traits] = await Promise.all([
      fetchArr('/api/assets/champions?set=19'),
      fetchArr('/api/assets/items?set=19'),
      fetchArr('/api/assets/augments?set=19'),
      fetchArr('/api/assets/traits?set=19'),
    ]);
    return {
      champions: champions.map((c) => ({
        apiName: c.apiName || c.id || '',
        name: c.name || '',
        cost: Number(c.cost) || 3,
        traits: Array.isArray(c.traits)
          ? c.traits.map((t) => (typeof t === 'string' ? t : t?.apiName || t?.name || '')).filter(Boolean)
          : [],
      })),
      items: items.map((it) => ({
        apiName: it.apiName || it.id || '',
        name: it.name || '',
        associatedTraits: Array.isArray(it.associatedTraits)
          ? it.associatedTraits.map((x) => (typeof x === 'string' ? x : x?.apiName || x?.name || '')).filter(Boolean)
          : [],
      })),
      augments: augments.map((ag) => ({
        apiName: ag.apiName || ag.id || '',
        name: ag.name || '',
        tier: Number(ag.tier) || 2,
      })),
      traits: traits.map((t) => ({
        apiName: t.apiName || t.id || '',
        name: t.name || '',
        effects: Array.isArray(t.effects) ? t.effects : [],
        tiers: Array.isArray(t.tiers) ? t.tiers : [],
        breakpoints: Array.isArray(t.breakpoints) ? t.breakpoints : [],
        levels: Array.isArray(t.levels) ? t.levels : [],
        description: String(t.description || t.desc || ''),
      })),
    };
  });

  // 构建羁绊索引、识别激活节点并从装备列表标记纹章
  const traitByApi = {};
  const traitByNorm = {};
  const rawTraitObjs = [];
  for (const t of assets.traits) {
    const key = normTraitKey(t.name || t.apiName);
    if (!key) continue;
    if (traitByNorm[key]) continue;
    const breakpoints = parseTraitBreakpoints(t);
    const obj = {
      key,
      apiName: t.apiName || '',
      en: t.name || t.apiName || key,
      zh: '',
      breakpoints,
      hasEmblem: false,
    };
    rawTraitObjs.push(obj);
    traitByNorm[key] = obj;
    if (t.apiName) {
      traitByApi[t.apiName.toLowerCase()] = obj;
      const ak = normTraitKey(t.apiName);
      if (ak && !traitByNorm[ak]) traitByNorm[ak] = obj;
    }
    if (t.name) {
      traitByApi[t.name.toLowerCase()] = obj;
    }
  }

  for (const it of assets.items) {
    const isEmblemName = /\bemblem\b/i.test(it.name || '') || /emblem/i.test(it.apiName || '');
    if (!isEmblemName) continue;
    let matched = false;
    for (const rt of it.associatedTraits || []) {
      const hit = traitByApi[rt.toLowerCase()] || traitByNorm[normTraitKey(rt)];
      if (hit) {
        hit.hasEmblem = true;
        matched = true;
      }
    }
    if (!matched) {
      const clean = String(it.name || it.apiName || '')
        .replace(/emblem\s*item$/i, '')
        .replace(/\bemblem\b/gi, '')
        .replace(/emblem/gi, '')
        .trim();
      const hit = traitByNorm[normTraitKey(clean)];
      if (hit) hit.hasEmblem = true;
    }
  }

  // 翻译羁绊名，过滤仅 1 单位触发且无纹章的个人独有羁绊
  const traitsList = [];
  for (const obj of rawTraitObjs) {
    const isSoloUnique =
      obj.breakpoints.length === 1 && obj.breakpoints[0] === 1 && !obj.hasEmblem;
    if (isSoloUnique) continue;
    const tr = await zhTrait(obj.en, obj.apiName);
    obj.zh = tr.zh || obj.en;
    traitsList.push({
      key: obj.key,
      name: obj.zh,
      en: obj.en,
      breakpoints: obj.breakpoints,
      hasEmblem: obj.hasEmblem,
    });
  }
  traitsList.sort((a, b) => (Number(b.hasEmblem) - Number(a.hasEmblem)) || a.en.localeCompare(b.en));

  const emblemCount = traitsList.filter((t) => t.hasEmblem).length;
  console.log(
    `[站内字典] 英雄 ${assets.champions.length} | 装备 ${assets.items.length} | 海克斯 ${assets.augments.length} | 羁绊 ${traitsList.length} (识别纹章 ${emblemCount} 个)`
  );
  if (traitsList.length > 0) {
    console.log(
      `[羁绊样本] ${traitsList.slice(0, 4).map((t) => `${t.name}(${t.en}):[${t.breakpoints.join('/')}]${t.hasEmblem ? '★' : ''}`).join(' | ')}`
    );
  }

  // 按每个梯队标题容器的顶部 Y 坐标划分（取每个字母的 min top，避免整体错位）
  const listResult = await page.evaluate(() => {
    const isVis = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden';
    };

    const bodyText = document.body.innerText || '';
    const patch = bodyText.match(/Patch\s+([0-9]+\.[0-9]+[a-z]?)/i)?.[1] || '19.2';

    const tierTopMap = new Map();
    const headerRe = /^([SABCDX])(?:\s+\1)?\s+(?:TIER|SITUATIONAL)$/i;
    for (const el of document.querySelectorAll('div, h1, h2, h3, h4, span, section, p')) {
      if (!isVis(el) || el.closest('nav, header, footer')) continue;
      if (el.querySelector('a[href*="/tierlist/comps/"]')) continue;
      const t = (el.innerText || '').trim().replace(/\s+/g, ' ');
      const m = t.match(headerRe);
      if (!m) continue;
      const letter = m[1].toUpperCase();
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
      if (!tierTopMap.has(letter) || top < tierTopMap.get(letter)) {
        tierTopMap.set(letter, top);
      }
    }
    const dedupHeaders = Array.from(tierTopMap.entries())
      .map(([tier, top]) => ({ tier, top }))
      .sort((a, b) => a.top - b.top);

    const getCardRoot = (a) => {
      let cur = a;
      for (let i = 0; i < 4 && cur.parentElement; i++) {
        const p = cur.parentElement;
        if (p.tagName === 'BODY' || p.tagName === 'MAIN') break;
        if (p.querySelectorAll('a[href*="/tierlist/comps/"]').length !== 1) break;
        if ((p.innerText || '').length > 400) break;
        cur = p;
      }
      return cur;
    };

    const detectXSubTier = (cardRoot, a) => {
      const checkText = (txt = '') => /^(?:A[+-]?|A\s*TIER|TIER\s*A|X\s*[-–\/:]\s*A)$/i.test(txt.trim());
      const lines = (cardRoot.innerText || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      for (const ln of lines) {
        if (checkText(ln)) return { isA: true, reason: `line:${ln}` };
      }
      for (const el of [cardRoot, ...cardRoot.querySelectorAll('*')]) {
        for (const attr of ['alt', 'title', 'aria-label', 'data-tier', 'data-subtier', 'data-grade']) {
          const val = (el.getAttribute?.(attr) || '').trim();
          if (val && checkText(val)) return { isA: true, reason: `${attr}:${val}` };
        }
        const cls = typeof el.className === 'string' ? el.className : '';
        if (/(?:^|[\s_-])(?:tier[-_]?a|bg-tier-a|text-tier-a)(?:$|[\s_-])/i.test(cls)) {
          return { isA: true, reason: `class:${cls.slice(0, 40)}` };
        }
      }
      for (const sib of [cardRoot.previousElementSibling, a.previousElementSibling]) {
        if (!sib || sib.querySelector?.('a[href*="/tierlist/comps/"]')) continue;
        const st = (sib.innerText || '').trim();
        if (st && st.length <= 12 && checkText(st)) return { isA: true, reason: `sib:${st}` };
      }
      return { isA: false, reason: `lines:${lines.slice(0, 3).join('|') || '(empty)'}` };
    };

    const seen = new Set();
    const collected = [];
    const tierCounts = {};
    const xDebug = [];

    for (const a of document.querySelectorAll('a[href*="/tierlist/comps/"]')) {
      if (!isVis(a)) continue;
      const href = a.getAttribute('href') || '';
      if (!href || /\/tierlist\/comps\/?$/.test(href) || seen.has(href)) continue;

      const ay = Math.round(a.getBoundingClientRect().top + window.scrollY);
      let tier = '';
      for (const h of dedupHeaders) {
        if (h.top <= ay + 25) tier = h.tier;
      }
      if (!tier) continue;
      tierCounts[tier] = (tierCounts[tier] || 0) + 1;

      if (tier === 'S' || tier === 'A') {
        seen.add(href);
        collected.push({ href, tier, subTier: tier });
      } else if (tier === 'X') {
        const cardRoot = getCardRoot(a);
        const sub = detectXSubTier(cardRoot, a);
        const attrs = [...cardRoot.querySelectorAll('[alt],[title],[aria-label]')]
          .map((e) => e.getAttribute('alt') || e.getAttribute('title') || e.getAttribute('aria-label'))
          .filter(Boolean)
          .slice(0, 4)
          .join(',');
        xDebug.push({ href, kept: sub.isA, reason: sub.reason, attrs });
        if (sub.isA) {
          seen.add(href);
          collected.push({ href, tier: 'X', subTier: 'A' });
        }
      }
    }

    return { patch, headers: dedupHeaders, tierCounts, collected, xDebug };
  });

  console.log(
    `[TFTAcademy 梯队] 版本 ${listResult.patch} | 锚点: ${listResult.headers.map((h) => `${h.tier}@${h.top}`).join(', ')}`
  );
  console.log(
    `[全量分布] ${Object.entries(listResult.tierCounts).map(([k, v]) => `${k}:${v}`).join(' ')} | 拟抓取 S/A/X-A 共 ${listResult.collected.length} 套`
  );
  if (listResult.xDebug.length > 0) {
    console.log(`[X区检测] 发现 ${listResult.xDebug.length} 张 X 级卡片：`);
    for (const xd of listResult.xDebug) {
      console.log(`  - ${xd.kept ? '保留(X-A)' : '跳过'} ${xd.href} (${xd.reason})${xd.attrs ? ` [${xd.attrs}]` : ''}`);
    }
  }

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

  console.log('[2/3] 开始逐套提取详情页（含 Flex 替换卡与羁绊计数）...');
  const comps = [];

  for (let idx = 0; idx < listResult.collected.length; idx++) {
    const item = listResult.collected[idx];
    const fullUrl = item.href.startsWith('http') ? item.href : `https://tftacademy.com${item.href}`;
    console.log(`  -> [${idx + 1}/${listResult.collected.length}] [${item.tier === 'X' ? 'X-A' : item.tier}] ${fullUrl}`);

    let parsed = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await safeGoto(page, fullUrl, '.bg-surface', attempt === 1 ? 35000 : 45000);

        const raw = await page.evaluate(({ champApiList, itemApiList, augApiList }) => {
          const champApiSet = new Set(champApiList);
          const itemApiSet = new Set(itemApiList);
          const augApiSet = new Set(augApiList);

          const isVis = (el) => {
            if (!el) return false;
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return false;
            const cs = getComputedStyle(el);
            return cs.display !== 'none' && cs.visibility !== 'hidden';
          };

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

          const findCard = (title) => {
            const target = title.toLowerCase();
            for (const el of document.querySelectorAll('div, h2, h3, h4, span, p')) {
              if (!isVis(el) || el.closest('nav, header, footer')) continue;
              if (el.children.length > 2) continue;
              if ((el.innerText || '').trim().toLowerCase() !== target) continue;
              const card = el.closest('.bg-surface');
              if (card && isVis(card)) return card;
            }
            return null;
          };

          const parseUnitTile = (tileEl, captureReplaces = false) => {
            if (!tileEl) return null;
            let bestChamp = null;
            let bestArea = 0;
            const champCands = [];
            const items = [];

            for (const img of tileEl.querySelectorAll('img')) {
              if (!isVis(img) || img.closest('[hidden], [role="tooltip"]')) continue;
              const r = img.getBoundingClientRect();
              if (r.width <= 0 || r.height <= 0) continue;
              const info = classifyImg(img);
              if (!info) continue;
              if (info.kind === 'champion' && r.width >= 14 && r.height >= 14) {
                const cand = {
                  apiName: info.apiName,
                  stem: stemFromSrc(info.src),
                  icon: info.src,
                  rect: r,
                  area: r.width * r.height,
                };
                champCands.push(cand);
                if (r.width >= 30 && r.height >= 30 && cand.area > bestArea) {
                  bestArea = cand.area;
                  bestChamp = cand;
                }
              } else if (info.kind === 'item' && items.length < 3) {
                items.push({ apiName: info.apiName, icon: info.src });
              }
            }
            if (!bestChamp) return null;

            const replaces = [];
            if (captureReplaces) {
              const seenRep = new Set();
              const mainKey = (bestChamp.stem || bestChamp.apiName).toLowerCase();
              for (const c of champCands) {
                const ck = (c.stem || c.apiName).toLowerCase();
                if (ck === mainKey || c.apiName.toLowerCase() === bestChamp.apiName.toLowerCase()) continue;
                if (c.rect.width >= bestChamp.rect.width * 0.85) continue;
                if (seenRep.has(ck)) continue;
                seenRep.add(ck);
                replaces.push({ apiName: c.apiName, stem: c.stem, icon: c.icon });
              }
            }

            let stars = 2;
            const txt = tileEl.innerText || '';
            if (/★{3}|3\*/.test(txt)) {
              stars = 3;
            } else if (tileEl.querySelectorAll('img[src*="star" i], img[alt*="star" i], [class*="three-star" i]').length >= 1) {
              stars = 3;
            } else {
              const topSvgs = Array.from(tileEl.querySelectorAll('svg')).filter((s) => {
                const sr = s.getBoundingClientRect();
                return sr.width >= 4 && sr.width <= 18 && sr.height >= 4 && sr.height <= 18 && sr.top <= bestChamp.rect.top + 16;
              });
              if (topSvgs.length >= 3) stars = 3;
            }

            return { apiName: bestChamp.apiName, stem: bestChamp.stem, icon: bestChamp.icon, stars, items, replaces };
          };

          const extractUnitsFromCard = (card, captureReplaces = false) => {
            if (!card) return [];
            const champImgs = Array.from(card.querySelectorAll('img')).filter((img) => {
              const r = img.getBoundingClientRect();
              return r.width >= 32 && r.height >= 32 && classifyImg(img)?.kind === 'champion';
            });

            const seenTile = new Set();
            const byApi = new Map();
            for (const img of champImgs) {
              let tile = img.parentElement;
              for (let d = 0; d < 7 && tile && tile !== card; d++) {
                const parent = tile.parentElement;
                if (!parent || parent === card) break;
                const pChamps = Array.from(parent.querySelectorAll('img')).filter((im) => {
                  const pr = im.getBoundingClientRect();
                  return pr.width >= 32 && pr.height >= 32 && classifyImg(im)?.kind === 'champion';
                }).length;
                if (pChamps !== 1) break;
                tile = parent;
              }
              if (!tile || seenTile.has(tile)) continue;
              seenTile.add(tile);
              const u = parseUnitTile(tile, captureReplaces);
              if (!u) continue;
              const k = u.apiName.toLowerCase();
              const prev = byApi.get(k);
              if (
                !prev ||
                u.items.length > prev.items.length ||
                u.stars > prev.stars ||
                (u.replaces?.length || 0) > (prev.replaces?.length || 0)
              ) {
                byApi.set(k, u);
              }
            }
            return Array.from(byApi.values());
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

          const sectionRe = /\b(early units|item priority|flex units|alt builds|augments|positioning example|general tips|stage [234])\b/i;
          const topCandidates = Array.from(document.querySelectorAll('.bg-surface'))
            .filter((c) => {
              if (!isVis(c) || namedCards.has(c)) return false;
              if (c.parentElement?.closest('.bg-surface')) return false;
              if (sectionRe.test(c.innerText || '')) return false;
              return c.querySelectorAll('img[src*="/champions/"]').length >= 4;
            })
            .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);

          const topUnits = topCandidates[0] ? extractUnitsFromCard(topCandidates[0]) : [];
          const earlyUnits = extractUnitsFromCard(earlyCard);
          const flexUnits = extractUnitsFromCard(flexCard, true);
          const flexImgs = flexCard ? Array.from(flexCard.querySelectorAll('img')).filter((im) => isVis(im)) : [];
          const flexImgCount = flexImgs.length;
          const flexDbg = flexImgs.map((im) => `${stemFromSrc(im.src)}:${Math.round(im.getBoundingClientRect().width)}`).join(',');
          const altBuilds = extractUnitsFromCard(altCard);

          const itemPriority = [];
          if (itemPrioCard) {
            const imgs = Array.from(itemPrioCard.querySelectorAll('img'))
              .filter((img) => isVis(img))
              .map((img) => ({ info: classifyImg(img), x: img.getBoundingClientRect().x }))
              .filter((x) => x.info?.kind === 'item')
              .sort((a, b) => a.x - b.x);
            for (const x of imgs) itemPriority.push({ apiName: x.info.apiName, icon: x.info.src });
          }

          const augments = [];
          let augmentPriorityEn = [];
          if (augCard) {
            const seenAug = new Set();
            for (const img of augCard.querySelectorAll('img')) {
              if (!isVis(img)) continue;
              const info = classifyImg(img);
              if (info?.kind === 'augment' && !seenAug.has(info.apiName)) {
                seenAug.add(info.apiName);
                augments.push({ apiName: info.apiName, icon: info.src });
              }
            }
            const prioMatches = (augCard.innerText || '').match(/\b(Items|Econ|Combat|Emblems?|Traits)\b/gi) || [];
            augmentPriorityEn = [...new Set(prioMatches.map((s) => s.toLowerCase()))];
          }

          const positioning = [];
          let boardDebug = 'no-posCard';
          if (posCard) {
            const boardEl = Array.from(posCard.querySelectorAll('div')).find((d) => {
              if (!isVis(d)) return false;
              const rows = Array.from(d.children);
              if (rows.length !== 4) return false;
              return rows.every((r) => r.children.length >= 7 && r.children.length <= 9) &&
                d.querySelectorAll('.hexagon').length >= 20;
            });
            if (boardEl) {
              const rowStats = [];
              Array.from(boardEl.children).forEach((rowEl, rIdx) => {
                const hexCells = Array.from(rowEl.children).filter(
                  (cell) => cell.children.length > 0 && cell.getBoundingClientRect().width > 0
                );
                rowStats.push(hexCells.length);
                hexCells.forEach((cellEl, cIdx) => {
                  const unit = parseUnitTile(cellEl);
                  if (unit) {
                    positioning.push({ ...unit, row: rIdx + 1, col: cIdx + 1 });
                  }
                });
              });
              boardDebug = `cols:[${rowStats.join(',')}]`;
            } else {
              boardDebug = 'boardEl-not-found';
            }
          }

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
          const inlineCode = (document.documentElement.innerHTML || '').match(/02[0-9A-Fa-f]{16,}TFTSet\d+/)?.[0] || '';

          return {
            englishName: ldHeadline || (document.title || '').replace(/TFT Comp Guide.*$/i, '').replace(/\|.*$/, '').trim(),
            playstyleEn: styleMatch ? styleMatch[1] : 'Fast 8',
            difficultyEn: diffMatch ? diffMatch[1] : 'MEDIUM',
            topUnits,
            earlyUnits,
            itemPriority,
            flexUnits,
            flexImgCount,
            flexDbg,
            altBuilds,
            augments,
            augmentPriorityEn,
            positioning,
            boardDebug,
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

        let teamCode = raw.inlineCode || '';
        if (!teamCode) {
          await page.evaluate(() => { window.__copiedTeamCode = ''; });
          const btnMeta = await page.evaluate(() => {
            const cands = Array.from(document.querySelectorAll('button')).filter((b) => {
              if (b.closest('nav, header, footer, a')) return false;
              const r = b.getBoundingClientRect();
              if (r.width < 16 || r.width > 64 || r.height < 16 || r.height > 64) return false;
              if (r.top < 40 || r.top > 420 || r.left < 750) return false;
              if (/fa-link|fa-up-right-from-square|close button/i.test(b.innerHTML || '')) return false;
              return true;
            });
            cands.forEach((b, i) => b.setAttribute('data-tft-copy-btn', String(i)));
            return cands.map((b) => (b.textContent || b.innerHTML || '').replace(/\s+/g, ' ').trim().slice(0, 45));
          });

          for (let bi = 0; bi < Math.min(btnMeta.length, 3); bi++) {
            await page.locator(`[data-tft-copy-btn="${bi}"]`).click({ timeout: 1500 }).catch(() => {});
            await sleep(250);
            teamCode = await page.evaluate(() => window.__copiedTeamCode || '');
            if (teamCode) break;
          }
          if (!teamCode && idx === 0) {
            console.log(`     [代码排查] 未捕获云顶码，尝试过的按钮: ${JSON.stringify(btnMeta)}`);
          }
        }

        const lookupChamp = (u) =>
          champByApi[(u.apiName || '').toLowerCase()] ||
          champByApi[(u.stem || '').toLowerCase()] ||
          champByNorm[normKey(u.stem || u.apiName)] ||
          champByNorm[normKey(u.apiName)];

        const translateUnitList = async (list = []) => {
          const out = [];
          for (const u of list) {
            const meta = lookupChamp(u);
            const tu = zhUnit(u.stem || u.apiName, meta?.name || '', meta?.cost || null);
            const itemsZh = [];
            for (const it of u.items || []) {
              const iMeta = itemByApi[it.apiName.toLowerCase()] || itemByNorm[normKey(it.apiName)];
              itemsZh.push({ name: await zhItem(it.apiName, iMeta?.name || ''), icon: it.icon || '' });
            }
            const replacesZh = [];
            for (const rep of u.replaces || []) {
              const rMeta = lookupChamp(rep);
              const rtu = zhUnit(rep.stem || rep.apiName, rMeta?.name || '', rMeta?.cost || null);
              replacesZh.push({
                name: rtu.name,
                en: rMeta?.name || rep.apiName,
                cost: rtu.cost,
                icon: rep.icon || '',
              });
            }
            out.push({
              name: tu.name,
              en: meta?.name || u.apiName,
              cost: tu.cost,
              stars: u.stars || 2,
              icon: u.icon || '',
              items: itemsZh,
              ...(replacesZh.length ? { replaces: replacesZh } : {}),
            });
          }
          return out;
        };

        const finalUnitsRaw = raw.topUnits.length >= 4 ? raw.topUnits : raw.positioning;

        // 计算成型阵容的基础羁绊人数与 Flex 替换卡能提供的羁绊
        const traitCounts = {};
        const seenBoardChamps = new Set();
        for (const u of finalUnitsRaw) {
          const meta = lookupChamp(u);
          if (!meta) continue;
          const ck = (meta.apiName || meta.name || '').toLowerCase();
          if (!ck || seenBoardChamps.has(ck)) continue;
          seenBoardChamps.add(ck);
          const seenT = new Set();
          for (const rt of meta.traits || []) {
            const tObj = traitByApi[rt.toLowerCase()] || traitByNorm[normTraitKey(rt)];
            const tk = tObj ? tObj.key : normTraitKey(rt);
            if (!tk || seenT.has(tk)) continue;
            seenT.add(tk);
            traitCounts[tk] = (traitCounts[tk] || 0) + 1;
          }
        }

        const flexTraitUnits = {};
        for (const u of raw.flexUnits) {
          const meta = lookupChamp(u);
          if (!meta || seenBoardChamps.has((meta.apiName || meta.name || '').toLowerCase())) continue;
          const tu = zhUnit(u.stem || u.apiName, meta.name || '', meta.cost || null);
          const seenT = new Set();
          for (const rt of meta.traits || []) {
            const tObj = traitByApi[rt.toLowerCase()] || traitByNorm[normTraitKey(rt)];
            const tk = tObj ? tObj.key : normTraitKey(rt);
            if (!tk || seenT.has(tk)) continue;
            seenT.add(tk);
            if (!flexTraitUnits[tk]) flexTraitUnits[tk] = [];
            if (!flexTraitUnits[tk].includes(tu.name)) flexTraitUnits[tk].push(tu.name);
          }
        }

        const units = await translateUnitList(finalUnitsRaw);
        const earlyUnits = await translateUnitList(raw.earlyUnits);
        const flexUnits = await translateUnitList(raw.flexUnits);
        const altBuilds = await translateUnitList(raw.altBuilds);

        const positioning = [];
        for (const p of raw.positioning) {
          const meta = lookupChamp(p);
          const tu = zhUnit(p.stem || p.apiName, meta?.name || '', meta?.cost || null);
          const itemsZh = [];
          for (const it of p.items || []) {
            const iMeta = itemByApi[it.apiName.toLowerCase()] || itemByNorm[normKey(it.apiName)];
            itemsZh.push({ name: await zhItem(it.apiName, iMeta?.name || ''), icon: it.icon || '' });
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
          itemPriority.push({ name: await zhItem(ip.apiName, iMeta?.name || ''), icon: ip.icon || '' });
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

        const tipsZh = await translateEnToZh(raw.tipsEn);
        const s2Zh = await translateEnToZh(raw.stage2En);
        const s3Zh = await translateEnToZh(raw.stage3En);
        const s4Zh = await translateEnToZh(raw.stage4En);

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
          traitCounts,
          flexTraitUnits,
          tips: tipsZh,
          gameplan,
        };

        console.log(
          `     [已采] ${parsed.englishName} | 弈子:${units.length} | 站位:${positioning.length}(${raw.boardDebug}) | 海克斯:${augmentList.length} | 羁绊:${Object.keys(traitCounts).length} | Flex:${flexUnits.map((u) => (u.replaces?.length ? `${u.name}(替${u.replaces.map((r) => r.name).join('/')})` : u.name)).join(',') || '无'} | 备选:${altBuilds.length} | 代码:${teamCode ? '有' : '无'}`
        );
        if (flexUnits.some((u) => !u.replaces?.length) && raw.flexImgCount > flexUnits.length) {
          console.log(`     [Flex排查] ${raw.flexDbg}`);
        }
        break;
      } catch (err) {
        console.warn(`  [WARN] 抓取 ${fullUrl} 第 ${attempt} 次失败: ${err.message}`);
        if (attempt === 1) await sleep(1200);
      }
    }

    if (parsed) comps.push(parsed);
    await randDelay(350, 700);
  }

  await context.close();
  return { patch: listResult.patch, traits: traitsList, comps };
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox'],
  });

  try {
    const { patch, traits, comps } = await scrapeTFTAcademy(browser);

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
      source: 'tftacademy_direct_v3_3',
      syncedAt: new Date().toISOString(),
      meta: {
        patch: patch || '19.2',
        updatedAt: nowCn,
        appVersion: 'v3.3',
        totalComps: comps.length,
        totalTraits: traits.length,
      },
      traits,
      comps,
    };

    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(output, null, 2), 'utf-8');
    console.log(`[3/3 完成] 已写入 ${DATA_FILE}，共 ${comps.length} 套 TFTAcademy 阵容、${traits.length} 个羁绊。`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[FATAL] 自动同步失败（旧数据已保护）:', err);
  process.exit(1);
});
