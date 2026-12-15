import { DEFAULT_SHEET_ID } from '../lib/sheets.mjs';
import { renderHotUpdateHtml } from '../lib/driveHtml.mjs';

export default async function handler(req, res) {
  const sheetId = process.env.SHEET_ID || DEFAULT_SHEET_ID;
  const forceReload = req.query?.reload_ui === '1';

  const { html, fromCloud } = await renderHotUpdateHtml(sheetId);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-UI-Source', fromCloud ? 'cloud_drive' : 'fallback_shell');
  res.setHeader(
    'Cache-Control',
    forceReload ? 'no-store, max-age=0' : 'public, s-maxage=15, stale-while-revalidate=60'
  );

  return res.status(200).send(html);
}
