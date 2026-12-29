/**
 * Popup clipboard reads. Chromium (including Brave) rejects
 * navigator.clipboard.readText() in an extension popup unless the extension
 * has the clipboardRead permission, even when the site clipboard setting is Allow.
 * document.execCommand('paste') is the fallback that permission unlocks.
 */

export function isSupportedClipboardLink(value) {
  const text = String(value || "").trim();
  return text.startsWith("magnet:") || /^https?:\/\//i.test(text);
}

const AUTO_TORRENT_URL_HINT =
  /(?:torrents?\.php\?[^\s]*action=download|download_torrent\b|\/torrents?\/download\b|\/torrent\/genDlToken\b|\/api\/rss\/dlv2\b)/i;

const AUTO_TORRENT_QUERY_PARAM =
  /(?:^|[?&])(?:file|filename|name|torrent|download|f)=[^&]*\.torrent(?:$|[&#])/i;

// The legacy loose .torrent regex (default-1) meant for on-page <a> links.
// Strict pathname/download-param checks handle .torrent URLs without matching
// search URLs like https://www.google.com/search?q=ubuntu.torrent. Compared by
// content because migrated `linkmatches` copies carry a generated id and users
// can rewrite the default-1 entry.
const LEGACY_DEFAULT_TORRENT_PATTERN =
  "([\\\\\\]\\\\[]|\\b|\\.)\\.torrent\\b([^\\-]|$$)";

function compileCustomTorrentPatterns(customPatterns) {
  if (!Array.isArray(customPatterns) || customPatterns.length === 0) return [];
  const regexes = [];
  for (const entry of customPatterns) {
    const source = typeof entry === "string" ? entry : entry?.pattern;
    if (!source || typeof source !== "string") continue;
    if (source.trim() === LEGACY_DEFAULT_TORRENT_PATTERN) continue;
    try {
      regexes.push(new RegExp(source, "i"));
    } catch {
      /* ignore invalid user regex */
    }
  }
  return regexes;
}

/**
 * Strict check for automatic clipboard adding (copy-watch and popup auto-add).
 * Only matches magnet links, .torrent URLs, known torrent download endpoints,
 * or URLs matching user-configured link-catching patterns. Regular web URLs
 * (YouTube, Google search, articles, etc.) are rejected.
 * @param {string} value
 * @param {Array<string | { id?: string, pattern?: string }>} [customPatterns]
 * @returns {boolean}
 */
export function isAutoAddableTorrentLink(value, customPatterns = []) {
  const text = String(value || "").trim();
  if (!text || /\s/.test(text)) return false;

  if (/^magnet:\?/i.test(text)) {
    return text.length > "magnet:?".length;
  }

  if (!/^https?:\/\//i.test(text)) return false;

  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }

  if (/\.torrent$/i.test(parsed.pathname)) {
    return true;
  }

  if (AUTO_TORRENT_QUERY_PARAM.test(parsed.search)) {
    return true;
  }

  if (AUTO_TORRENT_URL_HINT.test(text)) {
    return true;
  }

  for (const regex of compileCustomTorrentPatterns(customPatterns)) {
    if (regex.test(text)) {
      return true;
    }
  }

  return false;
}

export const CLIPBOARD_WATCH_DEDUPE_WINDOW_MS = 10_000;

/**
 * Decide whether a clipboard sample should be added.
 * The first sample after the option is turned on is only remembered, so a
 * link that was already copied is not added until the clipboard changes.
 * Only magnet links and torrent URLs are auto-added; regular web URLs are ignored.
 * @param {{
 *   primed?: boolean,
 *   previous?: string,
 *   next?: string,
 *   customPatterns?: Array<string | { id?: string, pattern?: string }>,
 *   recentAdded?: Record<string, number>,
 *   now?: number,
 *   dedupeWindowMs?: number
 * }} state
 * @returns {{ primed: true, seen: string, add: boolean, recentAdded: Record<string, number> }}
 */
export function clipboardWatchDecision(state) {
  const seen = String(state?.next || "").trim();
  const now = typeof state?.now === "number" ? state.now : Date.now();
  const dedupeWindowMs =
    typeof state?.dedupeWindowMs === "number"
      ? state.dedupeWindowMs
      : CLIPBOARD_WATCH_DEDUPE_WINDOW_MS;

  const recentAdded = {};
  if (state?.recentAdded && typeof state.recentAdded === "object") {
    for (const [url, ts] of Object.entries(state.recentAdded)) {
      if (typeof ts === "number" && now - ts < dedupeWindowMs) {
        recentAdded[url] = ts;
      }
    }
  }

  if (!state?.primed) {
    return { primed: true, seen, add: false, recentAdded };
  }
  if (seen === String(state.previous || "")) {
    return { primed: true, seen, add: false, recentAdded };
  }
  if (!isAutoAddableTorrentLink(seen, state?.customPatterns)) {
    return { primed: true, seen, add: false, recentAdded };
  }
  if (recentAdded[seen] != null) {
    return { primed: true, seen, add: false, recentAdded };
  }
  recentAdded[seen] = now;
  return { primed: true, seen, add: true, recentAdded };
}

function pasteWithExecCommand() {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") {
    return "";
  }
  const textarea = document.createElement("textarea");
  textarea.setAttribute("aria-hidden", "true");
  textarea.tabIndex = -1;
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.focus();
  let value = "";
  try {
    const ok = document.execCommand("paste");
    value = ok ? String(textarea.value || "") : "";
  } catch {
    value = "";
  } finally {
    textarea.remove();
  }
  return value;
}

export async function readClipboardText() {
  let asyncError = null;
  try {
    if (navigator.clipboard?.readText) {
      return String((await navigator.clipboard.readText()) || "");
    }
  } catch (error) {
    asyncError = error;
  }
  const pasted = pasteWithExecCommand();
  if (pasted) return pasted;
  if (asyncError) throw asyncError;
  throw new DOMException("Clipboard read failed", "NotAllowedError");
}
