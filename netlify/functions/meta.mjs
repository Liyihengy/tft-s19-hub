import { DEFAULT_SHEET_ID, buildFullMetaPayload } from '../../lib/sheets.mjs';

export const handler = async (event) => {
  const sheetId = process.env.SHEET_ID || DEFAULT_SHEET_ID;
  const forceRefresh = event?.queryStringParameters?.refresh === '1';

  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': forceRefresh
      ? 'no-store, max-age=0'
      : 'public, max-age=10, must-revalidate',
    'Netlify-CDN-Cache-Control': forceRefresh
      ? 'no-store'
      : 'public, s-maxage=30, stale-while-revalidate=120',
  };

  try {
    const payload = await buildFullMetaPayload(sheetId);
    return { statusCode: 200, headers, body: JSON.stringify(payload) };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { ...headers, 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': 'no-store' },
      body: JSON.stringify({ error: 'Cloud sheet fetch failed', message: err?.message || 'Unknown error' }),
    };
  }
};
