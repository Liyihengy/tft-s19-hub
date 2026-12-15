import { DEFAULT_SHEET_ID, fetchMetaMap } from './sheets.mjs';
import { FALLBACK_HTML } from './fallbackHtml.mjs';

function isValidAppHtml(text) {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  const lowerStart = trimmed.slice(0, 200).toLowerCase();
  const hasDocStart = lowerStart.startsWith('<!doctype html') || lowerStart.startsWith('<html');
  const hasEnd = trimmed.toLowerCase().includes('</html>');
  const isGoogleLogin =
    trimmed.includes('accounts.google.com/ServiceLogin') ||
    trimmed.includes('ServiceLogin?service=wise');
  return hasDocStart && hasEnd && !isGoogleLogin;
}

function injectShellInfo(html, info) {
  const scriptTag = `<script>window.__SHELL_INFO__=${JSON.stringify(info)};</script>`;
  if (html.includes('</head>')) {
    return html.replace('</head>', `${scriptTag}
</head>`);
  }
  return `${scriptTag}
${html}`;
}

async function downloadDriveFile(fileId) {
  const endpoints = [
    `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download`,
    `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
  ];

  let lastErr = null;
  for (const url of endpoints) {
    try {
      const resp = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'TFT-S19-HotUpdate-Shell/1.0' },
      });
      if (!resp.ok) {
        lastErr = new Error(`HTTP ${resp.status}`);
        continue;
      }
      const html = await resp.text();
      if (isValidAppHtml(html)) {
        return html;
      }
      lastErr = new Error('Drive file not public or invalid HTML');
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Drive fetch failed');
}

export async function renderHotUpdateHtml(sheetId = DEFAULT_SHEET_ID) {
  try {
    const meta = await fetchMetaMap(sheetId);
    const appFileId = (meta.appFileId || '').trim();
    const appVersion = (meta.appVersion || 'v1.0').trim();

    if (!appFileId) {
      return {
        html: injectShellInfo(FALLBACK_HTML, {
          uiSource: 'fallback_shell',
          uiVersion: appVersion,
          uiNotice: 'Meta 表中未配置云端界面文件',
        }),
        fromCloud: false,
      };
    }

    const cloudHtml = await downloadDriveFile(appFileId);
    return {
      html: injectShellInfo(cloudHtml, {
        uiSource: 'cloud_drive',
        uiVersion: appVersion,
        uiNotice: '',
      }),
      fromCloud: true,
    };
  } catch (err) {
    return {
      html: injectShellInfo(FALLBACK_HTML, {
        uiSource: 'fallback_shell',
        uiVersion: 'v1.0',
        uiNotice: err?.message || '等待发布文件夹开启公开只读',
      }),
      fromCloud: false,
    };
  }
}
