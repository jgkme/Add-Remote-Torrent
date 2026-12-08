/**
 * Watches the clipboard on pages this extension can access.
 * Registered only while "auto-add when copied" is enabled.
 */
import { isAutoAddableTorrentLink } from "./js/clipboardText.js";

(function initClipboardWatch() {
  if (globalThis.__artClipboardWatchInstalled) return;
  globalThis.__artClipboardWatchInstalled = true;

  const SAMPLE_INTERVAL_MS = 1500;
  let lastSent = "";

  function sendSample(text, { force = false } = {}) {
    const value = String(text || "").trim();
    if (!value) return;
    if (!force && value === lastSent) return;
    lastSent = value;
    try {
      const maybePromise = chrome.runtime.sendMessage({
        action: "clipboardWatchSample",
        text: value,
      });
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {});
      }
    } catch {
      /* extension context gone */
    }
  }

  async function sampleClipboard({ fallbackText = "", force = false } = {}) {
    if (document.visibilityState !== "visible") return;
    try {
      const text = await navigator.clipboard.readText();
      const trimmed = String(text || "").trim();
      if (trimmed) {
        sendSample(trimmed, { force });
        return;
      }
    } catch {
      /* page not focused, or the browser blocked the read */
    }
    if (fallbackText) {
      sendSample(fallbackText, { force });
    }
  }

  document.addEventListener(
    "copy",
    () => {
      const selected = String(document.getSelection?.() || "").trim();
      lastSent = "";
      setTimeout(() => {
        void sampleClipboard({
          fallbackText: isAutoAddableTorrentLink(selected) ? selected : "",
          force: true,
        });
      }, 100);
    },
    true
  );

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      lastSent = "";
      void sampleClipboard({ force: true });
    }
  });

  window.addEventListener("focus", () => {
    lastSent = "";
  });

  setInterval(() => {
    void sampleClipboard();
  }, SAMPLE_INTERVAL_MS);
  void sampleClipboard({ force: true });
})();
