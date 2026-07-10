/**
 * FixMyEnglish — Gmail Content Script
 *
 * Gmail can have multiple compose windows open simultaneously.
 * This script tracks each compose body (contenteditable div) independently,
 * creating and managing a separate "Fix English" button for each.
 */

/* global FME */

(function () {
  'use strict';

  // ── Selectors for Gmail compose body ───────────────────────────────
  const COMPOSE_SELECTORS = [
    'div[role="textbox"][aria-label*="Message Body"]',
    'div[role="textbox"][aria-label*="Message body"]',
    'div[role="textbox"][g_editable="true"]',
    'div.Am.Al.editable[contenteditable="true"]',
    'div.Am.editable[contenteditable="true"]',
    // Fallback/Locale-independent/Obfuscated-class selectors
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"][g_editable="true"]',
    'div[contenteditable="true"].editable',
    'div[contenteditable="true"]',
  ];

  /** Map<Element, { button, interval, handlers }> — one entry per compose box */
  const tracked = new Map();

  // ── Find all currently visible compose bodies ──────────────────────
  function findComposeBoxes() {
    const found = new Set();
    for (const sel of COMPOSE_SELECTORS) {
      document.querySelectorAll(sel).forEach((el) => found.add(el));
    }
    return [...found];
  }

  // ── Attach to a single compose box ────────────────────────────────
  function attach(box) {
    if (tracked.has(box)) return;

    FME.assignId(box);
    const btn = FME.createButton(box);

    function refresh() {
      if (!document.body.contains(box)) {
        detach(box);
        return;
      }

      const isVisible = box.offsetWidth > 0 && box.offsetHeight > 0;
      const hasFocus =
        document.activeElement === box || box.contains(document.activeElement);
      const hasText = FME.getText(box).trim().length > 0;

      if (isVisible && (hasFocus || hasText)) {
        FME.positionButton(btn, box);
        FME.showButton(btn);
      } else {
        FME.hideButton(btn);
      }
    }

    // Named handlers for clean removal
    const onFocus = refresh;
    const onInput = refresh;
    const onBlur = () => setTimeout(refresh, 200);
    const onResize = refresh;

    box.addEventListener('focus', onFocus, true);
    box.addEventListener('input', onInput);
    box.addEventListener('blur', onBlur, true);
    window.addEventListener('resize', onResize);

    // -- Reposition loop --------------------------------------------------
    const interval = setInterval(() => {
      if (!document.body.contains(box)) {
        detach(box);
        return;
      }
      if (btn.classList.contains('fme-visible')) {
        FME.positionButton(btn, box);
      }
    }, 400);

    tracked.set(box, {
      button: btn,
      interval,
      handlers: { onFocus, onInput, onBlur, onResize },
    });
    refresh();
  }

  // ── Detach / cleanup one compose box ───────────────────────────────
  function detach(box) {
    const entry = tracked.get(box);
    if (!entry) return;

    const { button, interval, handlers } = entry;

    box.removeEventListener('focus', handlers.onFocus, true);
    box.removeEventListener('input', handlers.onInput);
    box.removeEventListener('blur', handlers.onBlur, true);
    if (handlers.onResize) {
      window.removeEventListener('resize', handlers.onResize);
    }

    button.remove();
    clearInterval(interval);
    tracked.delete(box);
  }

  // ── Scan for compose boxes ---------------------------------->
  function scan() {
    const boxes = findComposeBoxes();

    // Attach to new ones
    boxes.forEach(attach);

    // Clean up stale entries
    for (const [box] of tracked) {
      if (!document.body.contains(box)) {
        detach(box);
      }
    }
  }

  // ── MutationObserver ───────────────────────────────────────────────
  const observer = new MutationObserver(FME.debounce(scan, 100));
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial + periodic fallback
  scan();
  setInterval(scan, 2500);

  console.log('[FixMyEnglish] Gmail content script loaded');
})();
