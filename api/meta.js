import { DEFAULT_SHEET_ID, buildFullMetaPayload } from '../lib/sheets.mjs';

export default async function handler(req, res) {
  const sheetId = process.env.SHEET_ID || DEFAULT_SHEET_ID;
  const forceRefresh = req.query?.refresh === '1';

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Cache-Control',
    forceRefresh ? 'no-store, max-age=0' : 'public, s-maxage=30, stale-while-revalidate=120'
  );

  try {
    const payload = await buildFullMetaPayload(sheetId);
    return res.status(200).json(payload);
  } catch (err) {
    return res.status(502).json({
      error: 'Cloud sheet fetch failed',
      message: err?.message || 'Unknown error',
    });
  }
}
