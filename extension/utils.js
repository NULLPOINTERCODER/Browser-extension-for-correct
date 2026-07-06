/**
 * FixMyEnglish — Shared Utilities
 *
 * Loaded before each content script (WhatsApp / Gmail).
 * Provides helpers for:
 *   - getText / setText  (abstraction over contenteditable & textarea)
 *   - Button creation, positioning, loading/error states
 *   - Communication with backend via background service worker
 *   - Debounce
 */

/* global chrome */

// eslint-disable-next-line no-unused-vars
const FME = (() => {
  'use strict';

  /** Active-request flags keyed by element fme-id */
  const activeRequests = new Map();

  /** Pending state-reset timers keyed by button, so we can cancel stale ones */
  const stateTimers = new Map();

  /** Original texts before correction, keyed by element fme-id */
  const originalTexts = new Map();

  /** Auto-incrementing id counter */
  let nextId = 0;

  // ─── Text helpers ──────────────────────────────────────────────────

  /**
   * Get the plain text from a textarea, input, or contenteditable div.
   */
  function getText(element) {
    if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT') {
      return element.value;
    }
    // contenteditable — innerText preserves line-breaks
    return (element.innerText || element.textContent || '').replace(/\n$/, '');
  }

  async function setText(element, text) {
    element.focus();

    if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT') {
      // For React-controlled textareas we need the native setter
      const proto =
        element.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

      if (nativeSetter) {
        nativeSetter.call(element, text);
      } else {
        element.value = text;
      }
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    // contenteditable (e.g. WhatsApp Lexical, Gmail compose box)
    element.focus();

    // 1. Highlight the entire editor contents using standard Selection API
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(element);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    // 2. Wait a tiny bit for the browser to register the selection
    await new Promise((resolve) => setTimeout(resolve, 20));

    // 3. Try to overwrite the selection with the corrected version in one step
    let updated = false;
    try {
      updated = document.execCommand('insertText', false, text);
    } catch (e) {
      console.warn('[FixMyEnglish] execCommand insertText failed:', e);
    }

    // 4. Fallback 1: Clipboard/Paste event on selection
    if (!updated) {
      try {
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('text/plain', text);
        const pasteEvent = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: dataTransfer,
        });
        element.dispatchEvent(pasteEvent);
        updated = true;
      } catch (e) {
        console.warn('[FixMyEnglish] Paste event fallback failed:', e);
      }
    }

    // 5. Fallback 2: Direct textContent modification
    if (!updated) {
      try {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, 'textContent').set;
        if (nativeSetter) {
          nativeSetter.call(element, text);
        } else {
          element.textContent = text;
        }
      } catch (err) {
        element.textContent = text;
      }
    }

    // 6. Move cursor to the end
    try {
      if (selection) {
        const endRange = document.createRange();
        endRange.selectNodeContents(element);
        endRange.collapse(false); // collapse to end
        selection.removeAllRanges();
        selection.addRange(endRange);
      }
    } catch (e) {}

    // Extra event to ensure framework state sync
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ─── Button helpers ────────────────────────────────────────────────

  const ICON_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2.5" stroke-linecap="round"
      stroke-linejoin="round">
      <path d="M12 20h9"/>
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
    </svg>`;

  const ICON_SVG_HINDI = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2.5" stroke-linecap="round"
      stroke-linejoin="round">
      <path d="m5 8 6 6"/>
      <path d="m4 14 6-6 2-3"/>
      <path d="M2 5h12"/>
      <path d="M7 2h1"/>
      <path d="m22 22-5-10-5 10"/>
      <path d="M14 18h6"/>
    </svg>`;

  /**
   * Create a floating button container with "Fix English" and "Fix Hindi"
   * and append it to the document body. Sets up click handlers internally.
   */
  function createButton(element) {
    const container = document.createElement('div');
    container.className = 'fme-btn-container';

    const btnEn = document.createElement('button');
    btnEn.className = 'fme-fix-btn fme-btn-en';
    btnEn.type = 'button';
    btnEn.innerHTML = `${ICON_SVG}<span class="fme-btn-text">Fix English</span>`;

    const btnHi = document.createElement('button');
    btnHi.className = 'fme-fix-btn fme-btn-hi';
    btnHi.type = 'button';
    btnHi.innerHTML = `${ICON_SVG_HINDI}<span class="fme-btn-text">Fix Hinglish</span>`;

    container.appendChild(btnEn);
    container.appendChild(btnHi);

    // Prevent focus loss from compose input
    const preventFocus = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    btnEn.addEventListener('mousedown', preventFocus);
    btnHi.addEventListener('mousedown', preventFocus);

    // Click handlers
    btnEn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleFix(element, btnEn, 'en');
    });

    btnHi.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleFix(element, btnHi, 'hi');
    });

    document.body.appendChild(container);
    return container;
  }

  /**
   * Reposition the button container relative to the target element.
   */
  function positionButton(container, target, offset = { x: -8, y: -6 }) {
    const rect = target.getBoundingClientRect();
    const btnW = container.offsetWidth || 220;
    const btnH = container.offsetHeight || 28;

    let left = rect.right - btnW + offset.x;
    let top = rect.top - btnH + offset.y;

    // Keep within viewport
    if (left < 4) left = 4;
    if (top < 4) top = rect.bottom + 4;

    container.style.left = `${left}px`;
    container.style.top = `${top}px`;
  }

  function showButton(container) {
    container.classList.add('fme-visible');
  }

  function hideButton(btn) {
    btn.classList.remove('fme-visible', 'fme-error', 'fme-success');
  }

  // ─── Loading / Error / Success states ──────────────────────────────

  /**
   * Cancel any pending state-reset timer for this button so that
   * a new state transition doesn't get clobbered by a stale timeout.
   */
  function cancelStateTimer(btn) {
    const existing = stateTimers.get(btn);
    if (existing) {
      clearTimeout(existing);
      stateTimers.delete(btn);
    }
  }

  function setLoading(btn, loading) {
    const textEl = btn.querySelector('.fme-btn-text');
    if (loading) {
      cancelStateTimer(btn);
      btn.classList.remove('fme-error', 'fme-success');
      btn.classList.add('fme-loading');
      textEl.textContent = 'Fixing…';
      if (!btn.querySelector('.fme-spinner')) {
        const spinner = document.createElement('span');
        spinner.className = 'fme-spinner';
        btn.insertBefore(spinner, btn.firstChild);
      }
    } else {
      btn.classList.remove('fme-loading');
      btn.querySelector('.fme-spinner')?.remove();
      // Don't reset text here — let flashSuccess / showError own it
    }
  }

  function resetButtonText(btn) {
    cancelStateTimer(btn);
    const textEl = btn.querySelector('.fme-btn-text');
    btn.classList.remove('fme-error', 'fme-success', 'fme-undo');
    if (btn.classList.contains('fme-btn-hi')) {
      textEl.textContent = 'Fix Hinglish';
    } else {
      textEl.textContent = 'Fix English';
    }
  }

  function showError(btn, msg = 'Error!') {
    cancelStateTimer(btn);
    const textEl = btn.querySelector('.fme-btn-text');
    btn.classList.remove('fme-success', 'fme-undo');
    btn.classList.add('fme-error');
    textEl.textContent = msg;
    stateTimers.set(
      btn,
      setTimeout(() => resetButtonText(btn), 2500)
    );
  }

  function flashSuccess(btn) {
    cancelStateTimer(btn);
    const textEl = btn.querySelector('.fme-btn-text');
    btn.classList.remove('fme-error', 'fme-undo');
    btn.classList.add('fme-success');
    textEl.textContent = 'Fixed ✓';
    stateTimers.set(
      btn,
      setTimeout(() => resetButtonText(btn), 1500)
    );
  }

  function showUndo(btn) {
    cancelStateTimer(btn);
    const textEl = btn.querySelector('.fme-btn-text');
    btn.classList.remove('fme-error', 'fme-success', 'fme-loading');
    btn.classList.add('fme-undo');
    textEl.textContent = 'Undo Fix';
    stateTimers.set(
      btn,
      setTimeout(() => resetButtonText(btn), 7000)
    );
  }

  // ─── Backend communication ─────────────────────────────────────────

  /**
   * Send text to the background service worker → backend → AI.
   * Content scripts cannot fetch localhost directly (CORS/PNA),
   * so we relay through the background service worker.
   */
  function requestCorrection(text, lang) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(
          { type: 'FME_CORRECT', text, lang },
          (response) => {
            if (chrome.runtime.lastError) {
              const msg = chrome.runtime.lastError.message || '';
              console.error('[FixMyEnglish] runtime error:', msg);
              if (msg.includes('Extension context invalidated')) {
                reject(new Error('Extension was reloaded — please refresh this page'));
              } else {
                reject(new Error(msg || 'Message sending failed'));
              }
              return;
            }
            if (!response) {
              reject(new Error('No response from background worker'));
              return;
            }
            if (response.error) {
              reject(new Error(response.error));
              return;
            }
            resolve(response.corrected);
          }
        );
      } catch (err) {
        console.error('[FixMyEnglish] sendMessage threw:', err);
        reject(new Error('Extension context lost — please refresh this page'));
      }
    });
  }

  // ─── Core fix handler ─────────────────────────────────────────────

  /**
   * End-to-end "fix" action:
   *  1. Read text  2. Call AI  3. Replace text  4. Show feedback
   * Guarded per element so overlapping clicks are ignored.
   */
  async function handleFix(element, btn, lang) {
    const id = assignId(element);

    // If button is in Undo state, perform the undo action instead of correcting
    if (btn.classList.contains('fme-undo')) {
      const originalText = originalTexts.get(id);
      if (originalText !== undefined) {
        await setText(element, originalText);
      }
      resetButtonText(btn);
      return;
    }

    if (activeRequests.get(id)) return; // already in-flight

    const text = getText(element).trim();
    if (!text) return;

    // Save the current text (including line breaks/formatting) for potential undo
    originalTexts.set(id, getText(element));

    activeRequests.set(id, true);
    setLoading(btn, true);

    const maxAttempts = 5;
    let attempt = 0;
    let success = false;
    let corrected = '';
    let lastError = null;

    while (attempt < maxAttempts && !success) {
      attempt++;
      try {
        if (attempt > 1) {
          // Update button text to show retrying status
          const textEl = btn.querySelector('.fme-btn-text');
          if (textEl) {
            textEl.textContent = `Retrying (${attempt}/${maxAttempts})…`;
          }
        }
        corrected = await requestCorrection(text, lang);
        success = true;
      } catch (err) {
        lastError = err;
        console.warn(`[FixMyEnglish] Attempt ${attempt} failed:`, err.message || err);
        
        const errMsg = err.message || '';
        // If it's a context invalidation/refresh error, don't bother retrying
        if (errMsg.includes('refresh') || errMsg.includes('context')) {
          break;
        }
        // If it's a server/API error or unreachable backend, fail fast and don't retry.
        if (errMsg.includes('Backend error') || errMsg.includes('Cannot reach backend')) {
          break;
        }

        // Wait before retrying (backoff: 1s, 2s, 3s, etc.)
        if (attempt < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, attempt * 1000));
        }
      }
    }

    setLoading(btn, false);
    if (success) {
      let cleanCorrected = (corrected || '').trim();
      const cleanOriginal = text.trim();

      // Strip wrapping double quotes if they weren't in the original text
      if (cleanCorrected.startsWith('"') && cleanCorrected.endsWith('"') && !cleanOriginal.startsWith('"')) {
        cleanCorrected = cleanCorrected.slice(1, -1).trim();
      }
      // Strip wrapping single quotes if they weren't in the original text
      if (cleanCorrected.startsWith("'") && cleanCorrected.endsWith("'") && !cleanOriginal.startsWith("'")) {
        cleanCorrected = cleanCorrected.slice(1, -1).trim();
      }
      // Strip markdown bold tags if they weren't in the original text
      if (cleanCorrected.startsWith('**') && cleanCorrected.endsWith('**') && !cleanOriginal.startsWith('**')) {
        cleanCorrected = cleanCorrected.slice(2, -2).trim();
      }

      if (cleanCorrected && cleanCorrected !== cleanOriginal) {
        await setText(element, cleanCorrected);
        showUndo(btn);
      } else {
        flashSuccess(btn);
      }
    } else {
      console.error('[FixMyEnglish] All correction attempts failed:', lastError);
      let msg = 'Failed';
      const errMsg = lastError && lastError.message || '';
      if (errMsg.includes('refresh')) {
        msg = 'Refresh page';
      } else if (errMsg.includes('Cannot reach backend')) {
        msg = 'No Server';
      } else if (errMsg.includes('API key') || errMsg.includes('API Key') || errMsg.includes('key')) {
        msg = 'Bad API Key';
      } else if (errMsg.includes('rate limit') || errMsg.includes('Rate limit')) {
        msg = 'Rate Limit';
      } else if (errMsg.includes('limit') || errMsg.includes('Limit')) {
        msg = 'Limit Exceeded';
      } else if (errMsg.includes('Backend error')) {
        msg = 'API Error';
      } else {
        // If the error message is short, display it directly, otherwise fallback to 'Failed'
        msg = (errMsg && errMsg.length <= 15) ? errMsg : 'Failed';
      }
      showError(btn, msg);
    }

    activeRequests.set(id, false);
  }

  // ─── Utilities ─────────────────────────────────────────────────────

  function assignId(element) {
    if (!element.dataset.fmeId) {
      element.dataset.fmeId = `fme-${nextId++}`;
    }
    return element.dataset.fmeId;
  }

  function debounce(fn, delay) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  // ─── Public API ────────────────────────────────────────────────────
  // Only expose what content scripts actually need.

  return {
    getText,
    setText,
    createButton,
    positionButton,
    showButton,
    hideButton,
    handleFix,
    assignId,
    debounce,
  };
})();
