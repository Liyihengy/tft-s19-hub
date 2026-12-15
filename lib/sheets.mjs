export const DEFAULT_SHEET_ID = '1tN2eoy0IkA6a51tb7L9UqEUjy7fI6LcxniZC-1TTGCM';

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const cleanText = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const objects = [];
  for (let r = 1; r < rows.length; r++) {
    const current = rows[r];
    if (current.every((cell) => !cell || !cell.trim())) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (current[idx] ?? '').trim();
    });
    objects.push(obj);
  }
  return objects;
}

function parseUnits(unitsStr = '') {
  return unitsStr
    .split(/\s+\|\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((token) => {
      const m = token.match(/^(.+?)\((\d+)\|(.+?)\)$/);
      if (m) return { name: m[1].trim(), cost: Number(m[2]), role: m[3].trim() };
      return { name: token, cost: 3, role: '' };
    });
}

function parseItems(itemsStr = '') {
  return itemsStr
    .split(/\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((group) => {
      const idx = group.indexOf(':');
      if (idx !== -1) {
        const unit = group.slice(0, idx).trim();
        const items = group
          .slice(idx + 1)
          .split('+')
          .map((x) => x.trim())
          .filter(Boolean);
        return { unit, items };
      }
      return { unit: '核心', items: [group] };
    });
}

function parseStages(stageStr = '') {
  return stageStr
    .split(/\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf(':');
      if (idx !== -1) {
        return { stage: part.slice(0, idx).trim(), text: part.slice(idx + 1).trim() };
      }
      return { stage: '要点', text: part };
    });
}

function parsePositioning(posStr = '', units = []) {
  const costMap = Object.fromEntries(units.map((u) => [u.name, u.cost]));
  return posStr
    .split(/\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((token) => {
      const m = token.match(/^(\d+)-(\d+)\s*:\s*(.+)$/);
      if (!m) return null;
      const row = Number(m[1]);
      const col = Number(m[2]);
      const raw = m[3].trim();
      const m2 = raw.match(/^(.+?)\((.+?)\)$/);
      const name = m2 ? m2[1].trim() : raw;
      const tag = m2 ? m2[2].trim() : '';
      return { row, col, name, tag, cost: costMap[name] ?? 3 };
    })
    .filter(Boolean);
}

function splitList(str = '') {
  return str
    .split(/[、,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function fetchSheetCSV(sheetId, sheetName) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?headers=1&tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
  const resp = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'TFT-S19-HotUpdate-Shell/1.0' },
  });
  if (!resp.ok) {
    throw new Error(`Sheet "${sheetName}" HTTP ${resp.status}`);
  }
  return resp.text();
}

export async function fetchMetaMap(sheetId = DEFAULT_SHEET_ID) {
  const metaCsv = await fetchSheetCSV(sheetId, 'Meta');
  const rows = parseCSV(metaCsv);
  const meta = {};
  for (const r of rows) {
    if (r.key) meta[r.key] = r.value ?? '';
  }
  return meta;
}

export async function buildFullMetaPayload(sheetId = DEFAULT_SHEET_ID) {
  const [metaCsv, compsCsv, augsCsv] = await Promise.all([
    fetchSheetCSV(sheetId, 'Meta'),
    fetchSheetCSV(sheetId, 'Comps'),
    fetchSheetCSV(sheetId, 'Augments'),
  ]);

  const meta = {};
  for (const r of parseCSV(metaCsv)) {
    if (r.key) meta[r.key] = r.value ?? '';
  }

  const comps = parseCSV(compsCsv)
    .filter((r) => r.id && r.name)
    .map((r) => {
      const units = parseUnits(r.units);
      return {
        id: r.id,
        name: r.name,
        englishName: r.englishName || '',
        tier: r.tier || 'A',
        playstyle: r.playstyle || '',
        difficulty: r.difficulty || '',
        roleTag: r.roleTag || '',
        avpMaster: Number.parseFloat(r.avpMaster) || 4.3,
        top4Rate: r.top4Rate || '-',
        winRate: r.winRate || '-',
        contestLevel: r.contestLevel || '',
        matchupGood: splitList(r.matchupGood),
        matchupBad: splitList(r.matchupBad),
        triggerSignals: r.triggerSignals || '',
        units,
        items: parseItems(r.items),
        itemPitfalls: r.itemPitfalls || '',
        augmentPriority: r.augmentPriority || '',
        recommendedAugments: splitList(r.recommendedAugments),
        unlockSteps: parseStages(r.unlockSteps),
        gameplan: parseStages(r.gameplan),
        positioning: parsePositioning(r.positioning, units),
      };
    });

  const augments = parseCSV(augsCsv)
    .filter((r) => r.id && r.name)
    .map((r) => ({
      id: r.id,
      name: r.name,
      tier: r.tier || '金',
      category: r.category || '战力',
      effect: r.effect || '',
      masterNote: r.masterNote || '',
      compIds: splitList(r.compIds),
    }));

  // Strip internal appFileId from public API response if desired while keeping appVersion
  const publicMeta = { ...meta };
  delete publicMeta.appFileId;

  return {
    source: 'cloud_sheets',
    syncedAt: new Date().toISOString(),
    meta: publicMeta,
    comps,
    augments,
  };
}
