/**
 * FixMyEnglish — Generic Content Script
 *
 * Runs on all websites (except WhatsApp and Gmail) to support any chat or input application.
 * Listens for focus events on inputs, textareas, and contenteditable elements.
 */

/* global FME */

(function () {
  'use strict';

  let currentTarget = null;
  let currentButton = null;
  let repositionTimer = null;

  // Handler references for clean detachment
  let onInput = null;
  let onBlur = null;
  let onResize = null;

  // Check if an element is a valid text input we want to support
  function isValidInput(el) {
    if (!el) return false;
    
    // Ignore if it's our own button or inside our container
    if (el.closest && el.closest('.fme-btn-container')) return false;

    const tagName = el.tagName;
    
    if (tagName === 'TEXTAREA') return true;
    
    if (tagName === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      const supportedTypes = ['text', 'search', 'url', 'email', 'tel'];
      return supportedTypes.includes(type);
    }
    
    // Check for contenteditable
    const isContentEditable = el.contentEditable === 'true' || el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '';
    if (isContentEditable) return true;

    // Check for role="textbox"
    if (el.getAttribute('role') === 'textbox') return true;

    return false;
  }

  function attach(input) {
    if (input === currentTarget) return;
    detach(); // Clean up previous target

    currentTarget = input;
    FME.assignId(input);
    currentButton = FME.createButton(input);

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

    onInput = refresh;
    onBlur = () => setTimeout(refresh, 250);
    onResize = refresh;

    input.addEventListener('input', onInput);
    input.addEventListener('blur', onBlur, true);
    window.addEventListener('resize', onResize);

    // Reposition loop to track scrolling/resizing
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

  function detach() {
    if (currentTarget) {
      if (onInput) currentTarget.removeEventListener('input', onInput);
      if (onBlur) currentTarget.removeEventListener('blur', onBlur, true);
    }
    if (onResize) {
      window.removeEventListener('resize', onResize);
    }
    if (currentButton) {
      currentButton.remove();
    }
    if (repositionTimer) {
      clearInterval(repositionTimer);
    }

    currentTarget = null;
    currentButton = null;
    repositionTimer = null;
    onInput = null;
    onBlur = null;
    onResize = null;
  }

  // Global focus listener (capturing phase) to detect when any input gets focus
  document.addEventListener('focus', (e) => {
    const el = e.target;
    if (isValidInput(el)) {
      attach(el);
    }
  }, true);

  // Fallback: If an input is already focused when the page loads or script runs
  if (isValidInput(document.activeElement)) {
    attach(document.activeElement);
  }

  console.log('[FixMyEnglish] Generic chat/input content script loaded');
})();
