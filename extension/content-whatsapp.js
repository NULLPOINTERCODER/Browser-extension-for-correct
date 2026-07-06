/**
 * FixMyEnglish — WhatsApp Web Content Script
 *
 * Watches for WhatsApp's message-input contenteditable div,
 * injects the "Fix English" button near it, and wires up the click handler.
 *
 * WhatsApp Web uses React with obfuscated class names. We rely on stable
 * attributes: data-testid, role="textbox", and aria-label patterns.
 */

/* global FME */

(function () {
  'use strict';

  // ── Selectors for WhatsApp's message input ─────────────────────────
  // Ordered by reliability. data-testid and data-tab are the most stable.
  const INPUT_SELECTORS = [
    'div[contenteditable="true"][data-tab="10"]',
    'div[data-testid="conversation-compose-box-input"]',
    'div[contenteditable="true"][data-lexical-editor="true"]',
    'div[role="textbox"][aria-label^="Type a message"]',
    'div[contenteditable="true"][role="textbox"]',
  ];

  let currentTarget = null;
  let currentButton = null;
  let repositionTimer = null;

  // Stored handler references so we can removeEventListener on detach
  let onFocus = null;
  let onBlur = null;
  let onInput = null;
  let onResize = null;

  // ── Find the active message input ──────────────────────────────────
  function findInput() {
    for (const sel of INPUT_SELECTORS) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  // ── Attach to a discovered input element ───────────────────────────
  function attach(input) {
    if (input === currentTarget) return;
    detach(); // clean up any previous attachment

    currentTarget = input;
    FME.assignId(input);
    currentButton = FME.createButton(input);

    // -- Visibility logic -------------------------------------------------
    function refresh() {
      if (!document.body.contains(input)) {
        detach();
        return;
      }

      const hasFocus =
        document.activeElement === input ||
        input.contains(document.activeElement);
      const hasText = FME.getText(input).trim().length > 0;

      if (hasFocus || hasText) {
        FME.positionButton(currentButton, input);
        FME.showButton(currentButton);
      } else {
        FME.hideButton(currentButton);
      }
    }

    // Create named handlers so we can remove them later
    onFocus = refresh;
    onInput = refresh;
    onBlur = () => setTimeout(refresh, 200);
    onResize = refresh;

    input.addEventListener('focus', onFocus, true);
    input.addEventListener('input', onInput);
    input.addEventListener('blur', onBlur, true);
    window.addEventListener('resize', onResize);

    // -- Reposition on scroll / resize ------------------------------------
    repositionTimer = setInterval(() => {
      if (!document.body.contains(input)) {
        detach();
        return;
      }
      if (currentButton && currentButton.classList.contains('fme-visible')) {
        FME.positionButton(currentButton, input);
      }
    }, 400);

    refresh();
  }

  // ── Detach / cleanup ───────────────────────────────────────────────
  function detach() {
    if (currentTarget) {
      currentTarget.removeEventListener('focus', onFocus, true);
      currentTarget.removeEventListener('input', onInput);
      currentTarget.removeEventListener('blur', onBlur, true);
    }
    if (onResize) {
      window.removeEventListener('resize', onResize);
    }
    if (currentButton) {
      currentButton.remove();
    }
    clearInterval(repositionTimer);

    currentTarget = null;
    currentButton = null;
    repositionTimer = null;
    onFocus = null;
    onBlur = null;
    onInput = null;
    onResize = null;
  }

  // ── Scan for the input element ─────────────────────────────────────
  function scan() {
    const input = findInput();
    if (input) {
      attach(input);
    } else if (currentTarget && !document.body.contains(currentTarget)) {
      detach();
    }
  }

  // ── MutationObserver (WhatsApp is SPA — DOM mutates constantly) ────
  const observer = new MutationObserver(FME.debounce(scan, 300));
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial + periodic fallback scan
  scan();
  setInterval(scan, 2500);

  console.log('[FixMyEnglish] WhatsApp Web content script loaded');
})();
