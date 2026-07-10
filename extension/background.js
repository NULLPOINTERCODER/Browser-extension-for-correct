/**
 * FixMyEnglish — Background Service Worker
 *
 * Relays correction requests from content scripts to the local backend
 * so content scripts don't need CORS workarounds.
 *
 * In Manifest V3, only the background service worker (not content scripts)
 * can make cross-origin requests to localhost via host_permissions.
 */

const BACKEND_URLS = [
  'https://browser-extension-for-correct.onrender.com/correct',
  'http://localhost:3000/correct',
  'http://127.0.0.1:3000/correct'
];

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Guard against null/undefined messages or incorrect message types
  if (!message || message.type !== 'FME_CORRECT') {
    return;
  }

  console.log('[FixMyEnglish] Received correction request, text length:', message.text?.length);

  handleCorrection(message, sendResponse);

  // Return true to keep the message channel open for the async response
  return true;
});

async function handleCorrection(message, sendResponse) {
  let lastError = null;

  for (const url of BACKEND_URLS) {
    try {
      console.log('[FixMyEnglish] Relaying correction request to:', url);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message.text, lang: message.lang }),
      });

      if (!res.ok) {
        let errMsg = `Backend error (${res.status})`;
        try {
          const bodyJson = await res.json();
          if (bodyJson && bodyJson.error) {
            errMsg = bodyJson.error;
          }
        } catch (e) {
          // not JSON, read as text
          try {
            const bodyText = await res.text();
            if (bodyText && bodyText.trim()) {
              errMsg = bodyText.trim().substring(0, 100);
            }
          } catch (e2) {}
        }
        console.error('[FixMyEnglish] Backend error:', res.status, errMsg);
        sendResponse({ error: errMsg });
        return;
      }

      const data = await res.json();
      console.log('[FixMyEnglish] Correction successful via:', url);
      sendResponse({ corrected: data.corrected });
      return; // Successfully completed the request, so return
    } catch (err) {
      console.warn(`[FixMyEnglish] Connection failed for URL ${url}:`, err.message);
      lastError = err;
    }
  }

  // If all backend URLs failed
  console.error('[FixMyEnglish] All backend URLs failed to respond.');
  sendResponse({ error: 'Cannot reach backend – please verify that the backend server is running and online.' });
}

// Log when service worker starts
console.log('[FixMyEnglish] Background service worker started');
