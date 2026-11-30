// Which browser this is, and whether it can keep a library in a local folder
// (the File System Access API: Chromium browsers on a computer).

export async function detectBrowser() {
  const ua = navigator.userAgent;
  const data = navigator.userAgentData;
  const brands = (data?.brands || []).map((b) => b.brand);
  const mobile = data?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const brave = Boolean(navigator.brave && (await navigator.brave.isBrave().catch(() => false)));

  let name = 'your browser';
  if (brave) name = 'Brave';
  else if (brands.includes('Microsoft Edge') || /Edg\//.test(ua)) name = 'Edge';
  else if (brands.includes('Opera') || /OPR\//.test(ua)) name = 'Opera';
  else if (/Firefox\//.test(ua)) name = 'Firefox';
  else if (/Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR/.test(ua)) name = 'Safari';
  else if (brands.includes('Google Chrome') || /Chrome\//.test(ua)) name = 'Chrome';
  else if (brands.includes('Chromium')) name = 'Chromium';

  const supported = 'showDirectoryPicker' in window && window.isSecureContext;
  // Brave is Chromium but ships the API switched off: the fix is a flag, not another browser.
  const kind = supported ? 'ready' : mobile ? 'mobile' : brave ? 'brave' : 'other';
  const mac = /Mac/i.test(data?.platform || navigator.platform || ua);
  return { name, kind, supported, mac };
}

export const BRAVE_FLAG = 'brave://flags/#file-system-access-api';
