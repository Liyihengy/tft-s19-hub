import { DEFAULT_SHEET_ID } from '../../lib/sheets.mjs';
import { renderHotUpdateHtml } from '../../lib/driveHtml.mjs';

export const handler = async (event) => {
  const sheetId = process.env.SHEET_ID || DEFAULT_SHEET_ID;
  const forceReload = event?.queryStringParameters?.reload_ui === '1';

  const { html, fromCloud } = await renderHotUpdateHtml(sheetId);

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-UI-Source': fromCloud ? 'cloud_drive' : 'fallback_shell',
      'Cache-Control': forceReload
        ? 'no-store, max-age=0'
        : 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': forceReload
        ? 'no-store'
        : 'public, s-maxage=15, stale-while-revalidate=60',
    },
    body: html,
  };
};
