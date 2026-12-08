// console.log("[ART Background] Service worker script loaded and running! (Minimal test)");
// const ART_BACKGROUND_LOADED = true; // Add a non-console statement

import bencode from "bencode";
import { debug } from "./debug";
import { getClientApi } from "./api_handlers/api_client_factory.js";
import { parseCategoriesJson } from "./api_handlers/qbittorrent_handler.js";
import {
  syncLinkCatchingContentScript,
  syncLinkCatchingFromStorage,
  syncClipboardWatchFromStorage,
  injectLinkCatchingIntoFocusedWindowTabs,
  ensureLinkCatchingHostPermissions,
} from "./content_script_registration.js";
import {
  initReviewPromptListeners,
  recordSuccessfulAddAndMaybePrompt,
} from "./review_prompt.js";
import {
  parseLabelDirectoryMap,
  buildLastUsedServerPatch,
} from "./js/confirmAddDefaults.js";
import {
  classifyTorrentDownloadFailure,
  formatTorrentDownloadHistoryMessage,
} from "./js/torrentDownloadErrors.js";
import { fetchTorrentBytesWithSession } from "./js/sessionTorrentFetch.js";
import {
  createExtensionNotification,
  isFirefox,
} from "./browser_compat.js";
import { installFirefoxOriginHeaderRewrite } from "./js/rewriteExtensionOriginHeaders.js";
import { selectionToTorrentUrl } from "./js/contextTargetUrl.js";
import { clipboardWatchDecision } from "./js/clipboardText.js";
import "./js/torrent-list.js";

installFirefoxOriginHeaderRewrite();

const { applyTorrentListMode } = globalThis.TorrentList;

initReviewPromptListeners();

async function enrichTorrentsWithTrackedAdds(torrents, serverId) {
  const { trackedTorrents = [] } = await chrome.storage.local.get("trackedTorrents");
  return torrents.map((t) => {
    const addedOn = Number(t.added_on || 0);
    if (addedOn > 0) return t;
    const tracked = trackedTorrents.find(
      (x) => x.hash === t.hash && x.serverId === serverId
    );
    if (tracked?.added) {
      return {
        ...t,
        added_on: Math.floor(new Date(tracked.added).getTime() / 1000),
      };
    }
    return t;
  });
}

function getBencode() {
  return bencode.default || bencode;
}

// Global manager for the offscreen document
const offscreenDocumentManager = {
  creatingPromise: null,
  isReady: false,
  readyPromise: null,
  resolveReadyPromise: null,
  _setupReadyPromise: function () {
    this.readyPromise = new Promise((resolve) => {
      this.resolveReadyPromise = resolve;
    });
  },
  ensureReady: async function () {
    if (this.isReady) return;
    if (this.readyPromise) {
      debug.log(
        "[ART Background] Offscreen Manager: Waiting on existing readyPromise."
      );
      await this.readyPromise;
    }
  },
  markAsCreating: function () {
    this._setupReadyPromise();
    this.isReady = false;
  },
  markAsReady: function () {
    this.isReady = true;
    if (this.resolveReadyPromise) {
      this.resolveReadyPromise();
    }
  },
  setCreatingPromise: function (promise) {
    this.creatingPromise = promise;
  },
  clearCreatingPromise: function () {
    this.creatingPromise = null;
  },
};
offscreenDocumentManager._setupReadyPromise(); // Initial setup

let dialogWindow = null;
const popAdvancedDialog = async (url, targetServer) => {
  debug.log(
    "[ART Background] Creating advanced dialog. Link URL:",
    url,
    "Server ID:",
    targetServer.id,
    "Server Name:",
    targetServer.name
  );

  if (dialogWindow?.id) {
    try {
      await chrome.windows.get(dialogWindow.id);
      await chrome.windows.remove(dialogWindow.id);
    } catch {
      // Window already closed (e.g. service worker restarted)
    }
    dialogWindow = null;
  }

  const dialogUrl =
    chrome.runtime.getURL("confirmAdd/confirmAdd.html") +
    `?url=${encodeURIComponent(url || "")}&serverId=${encodeURIComponent(
      targetServer.id || ""
    )}`;

  dialogWindow = await chrome.windows.create({
    url: dialogUrl,
    type: "popup",
    width: 600,
    height: 580,
  });
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  debug.log("[ART Background] Received message:", request);

  if (request.action === "clipboardWatchSample") {
    void handleClipboardWatchSample(request.text);
    return false;
  }

  if (request.action === "offscreenReady") {
    debug.log(
      "[ART Background] Received offscreenReady message from offscreen document."
    );
    offscreenDocumentManager.markAsReady();
    sendResponse({
      status: "Offscreen document ready acknowledged by service worker.",
    });
    return false;
  }

  if (request.action === "getStorageData") {
    chrome.storage.local.get(
      [
        "servers",
        "activeServerId",
        "linkCatchingPatterns",
        "catchfrompage",
        "registerDelay",
        "linksfoundindicator",
        "contentDebugEnabled",
        "bgDebugEnabled",
      ],
      (result) => {
        if (chrome.runtime.lastError) {
          debug.error(
            "Error in getStorageData:",
            chrome.runtime.lastError.message
          );
          sendResponse({ error: chrome.runtime.lastError.message });
          return;
        }

        // Also update debug state (in background-script) when content_script reloads
        debug.setEnabled(result.bgDebugEnabled);

        const responsePayload = {
          ...result,
          servers: JSON.stringify(result.servers || []),
        };
        sendResponse(responsePayload);
      }
    );
    return true;
  } else if (request.action === "setStorageData") {
    let dataToStore = { ...request.data };
    if (dataToStore.servers && typeof dataToStore.servers === "string") {
      try {
        dataToStore.servers = JSON.parse(dataToStore.servers);
      } catch (e) {
        debug.error("Error parsing servers string in setStorageData:", e);
        sendResponse({ success: false, error: "Invalid servers data format." });
        return true;
      }
    }
    chrome.storage.local.set(dataToStore, () => {
      if (chrome.runtime.lastError) {
        debug.error(
          "Error in setStorageData:",
          chrome.runtime.lastError.message
        );
        sendResponse({
          success: false,
          error: chrome.runtime.lastError.message,
        });
      } else {
        sendResponse({ success: true });
      }
    });
    return true;
  } else if (request.action === "updateBadge") {
    const { count } = request;
    const text = count > 0 ? count.toString() : "";
    chrome.action.setBadgeText({ text: text, tabId: sender.tab.id });
    chrome.action.setBadgeBackgroundColor({
      color: "#4CAF50",
      tabId: sender.tab.id,
    });
    sendResponse({ status: "Badge updated." });
    return false;
  } else if (request.action === "testConnection") {
    const serverConfig = request.config;
    if (!serverConfig || !serverConfig.clientType || !serverConfig.url) {
      sendResponse({
        success: false,
        message: "Server configuration is incomplete for testing connection.",
      });
      return true;
    }
    (async () => {
      try {
        const apiClient = await getClientApi(serverConfig.clientType);
        const response = await apiClient.testConnection(serverConfig);
        sendResponse(response);
      } catch (error) {
        debug.error(
          `Error during testConnection for ${serverConfig.clientType}:`,
          error
        );
        sendResponse({
          success: false,
          message: `Failed to test connection: ${error.message}`,
        });
      }
    })();
    return true;
  } else if (request.action === "addTorrentManually" && request.url) {
    addTorrentToClient(request.url);
    return false;
  } else if (
    request.action === "addTorrentWithCustomParams" &&
    request.params
  ) {
    const {
      url,
      serverId,
      tags,
      category,
      addPaused,
      selectedFileIndices,
      totalFileCount,
      downloadDir,
      contentLayout,
      bandwidthPriority,
      moveCompleted,
      moveCompletedPath,
      forceStart,
      skipChecking,
      sequentialDownload,
      firstLastPiecePrio,
      rename: renameParam,
    } = request.params;
    // Asynchronously find the server config from the ID
    (async () => {
      const { servers = [] } = await chrome.storage.local.get("servers");
      const server = servers.find((s) => s.id === serverId);
      if (server) {
        await addTorrentToClient(
          url,
          server,
          tags,
          category,
          addPaused,
          null,
          null,
          downloadDir,
          selectedFileIndices,
          totalFileCount,
          contentLayout,
          bandwidthPriority,
          moveCompleted,
          moveCompletedPath,
          forceStart,
          null,
          null,
          skipChecking,
          sequentialDownload,
          firstLastPiecePrio,
          renameParam,
          true
        );
      } else {
        debug.error(
          `[ART Background] addTorrentWithCustomParams failed: Could not find server with ID ${serverId}`
        );
        // Optionally, create a notification for this failure
        createExtensionNotification({
          type: "basic",
          iconUrl: "icons/icon-48x48.png",
          title: "Add Remote Torrent Error",
          message: `Failed to add torrent because the specified server could not be found.`,
        });
      }
    })();
    return false;
  } else if (request.action === "addTorrentWithContent" && request.payload) {
    (async () => {
      const { payload } = request;
      const {
        contentBase64,
        fileName,
        serverId,
        tags,
        category,
        downloadDir,
        addPaused,
      } = payload;
      const { servers = [] } = await chrome.storage.local.get("servers");
      const server = servers.find((s) => s.id === serverId) || null;
      await addTorrentToClient(
        `local-file://${fileName || "file.torrent"}`,
        server,
        tags ?? null,
        category ?? null,
        typeof addPaused === "boolean" ? addPaused : null,
        null,
        null,
        downloadDir ?? null,
        undefined,
        undefined,
        null,
        null,
        null,
        null,
        null,
        contentBase64 || null,
        fileName || null
      );
      sendResponse({ status: "queued" });
    })();
    return true;
  } else if (request.action === "addTorrentBatch" && Array.isArray(request.urls)) {
    (async () => {
      const urls = request.urls
        .map((u) => String(u || "").trim())
        .filter((u) => u.length > 0);
      for (const url of urls) {
        await addTorrentToClient(url);
      }
      sendResponse({ status: `Queued ${urls.length} torrent(s).` });
    })();
    return true;
  } else if (request.action === "getPopupServerStats") {
    (async () => {
      const { servers = [], activeServerId } = await chrome.storage.local.get([
        "servers",
        "activeServerId",
      ]);
      const activeServer = servers.find((s) => s.id === activeServerId) || null;
      sendResponse({ server: activeServer });
    })();
    return true;
  } else if (
    request.action === "getPopupTorrents" ||
    (request.action === "getServerTorrents" && request.serverId)
  ) {
    (async () => {
      const { servers = [], activeServerId } = await chrome.storage.local.get([
        "servers",
        "activeServerId",
      ]);
      const targetId =
        request.action === "getServerTorrents"
          ? request.serverId
          : activeServerId;
      const server = servers.find((s) => s.id === targetId);
      if (!server) {
        sendResponse({
          torrents: [],
          error:
            request.action === "getServerTorrents"
              ? "Server not found."
              : "No active server configured.",
        });
        return;
      }
      const apiClient = await getClientApi(server.clientType);
      if (!apiClient || typeof apiClient.getActiveTorrents !== "function") {
        sendResponse({
          torrents: [],
          error: "Client does not support torrent listing.",
          supportsActions: false,
        });
        return;
      }
      try {
        const rawTorrents = await apiClient.getActiveTorrents(server);
        const enriched = await enrichTorrentsWithTrackedAdds(rawTorrents, server.id);
        const listMode = request.listMode || "recent";
        const { torrents, total, mode, limit } = applyTorrentListMode(
          enriched,
          listMode,
          request.limit
        );
        sendResponse({
          torrents,
          total,
          listMode: mode,
          listLimit: limit,
          supportsActions: typeof apiClient.torrentAction === "function",
        });
      } catch (error) {
        sendResponse({ torrents: [], error: error.message });
      }
    })();
    return true;
  } else if (request.action === "torrentAction" && request.payload) {
    (async () => {
      const { actionType, hash, serverId: payloadServerId } = request.payload;
      const { servers = [], activeServerId } = await chrome.storage.local.get([
        "servers",
        "activeServerId",
      ]);
      const server = servers.find(
        (s) => s.id === (payloadServerId || activeServerId)
      );
      const apiClient = await getClientApi(server?.clientType);
      if (!server || !apiClient || typeof apiClient.torrentAction !== "function") {
        sendResponse({ success: false, error: "Torrent actions unsupported for active server." });
        return;
      }
      const result = await apiClient.torrentAction(server, actionType, hash);
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "syncQbitCategories" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, async (api, server) => {
        const r = await api.getCategories(server);
        if (!r.success) return r;
        return {
          ...r,
          profileFields: api.profileFieldsFromCategories(r.categories),
        };
      });
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "importQbitCategories" && request.serverId) {
    (async () => {
      const { servers = [] } = await chrome.storage.local.get("servers");
      const server = servers.find((s) => s.id === request.serverId);
      if (!server || server.clientType !== "qbittorrent") {
        sendResponse({
          success: false,
          error: { userMessage: "qBittorrent server not found." },
        });
        return;
      }
      try {
        const entries = parseCategoriesJson(request.jsonText || "");
        const api = await getClientApi("qbittorrent");
        const result = await api.importCategories(server, entries, {
          pushToServer: request.pushToServer !== false,
          merge: request.merge !== false,
        });
        sendResponse(result);
      } catch (e) {
        sendResponse({ success: false, error: { userMessage: e.message } });
      }
    })();
    return true;
  } else if (request.action === "syncQbitTags" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.getTags(server).then((r) =>
          r.success
            ? { success: true, tags: r.tags, defaultTags: r.tags.join(", ") }
            : r
        )
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "syncQbitDefaultSavePath" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.getDefaultSavePath(server)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "syncQbitRssFeeds" && request.serverId) {
    (async () => {
      const { rssFeeds = [] } = await chrome.storage.local.get("rssFeeds");
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.importRssFeedsFromQbit(server, rssFeeds, {
          merge: request.merge !== false,
          assignServerId: request.serverId,
        })
      );
      if (result?.success && Array.isArray(result.feeds)) {
        await chrome.storage.local.set({ rssFeeds: result.feeds });
      }
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "getQbitRssViewerData" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.getRssViewerData(server)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "refreshQbitRssItem" && request.serverId && request.itemPath) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.refreshRssItem(server, request.itemPath)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "markQbitRssRead" && request.serverId && request.itemPath) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.markRssAsRead(server, request.itemPath, request.articleId)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "setQbitRssRule" && request.serverId && request.ruleName) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.setRssRule(server, request.ruleName, request.ruleDef)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "removeQbitRssRule" && request.serverId && request.ruleName) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.removeRssRule(server, request.ruleName)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "addTorrentFromRss" && request.serverId && request.url) {
    (async () => {
      try {
        const { servers = [] } = await chrome.storage.local.get("servers");
        const server = servers.find((s) => s.id === request.serverId);
        if (!server) {
          sendResponse({ success: false, error: "Server not found." });
          return;
        }
        await addTorrentToClient(request.url, server);
        if (request.itemPath && request.articleId) {
          const api = await getClientApi("qbittorrent");
          if (api?.markRssAsRead) {
            await api.markRssAsRead(server, request.itemPath, request.articleId);
          }
        }
        sendResponse({ success: true });
      } catch (error) {
        sendResponse({ success: false, error: error?.message || String(error) });
      }
    })();
    return true;
  } else if (request.action === "fetchQbitTorrentMetadata" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, async (api, server) => {
        if (request.base64) {
          return api.parseTorrentMetadata(
            server,
            request.base64,
            request.fileName || "file.torrent"
          );
        }
        if (request.url) {
          return api.fetchTorrentMetadataFromUrl(server, request.url);
        }
        return { success: false, error: { userMessage: "Missing url or base64." } };
      });
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "getQbitFreeSpace" && request.serverId && request.path) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.getFreeSpaceAtPath(server, request.path)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "getQbitSearchPlugins" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.getSearchPlugins(server)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "qbitRotateApiKey" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.rotateWebApiKey(server)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "qbitDeleteApiKeyOnServer" && request.serverId) {
    (async () => {
      const result = await runQbitServerAction(request.serverId, (api, server) =>
        api.deleteWebApiKeyOnServer(server)
      );
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "searchTorrents" && request.query) {
    (async () => {
      const result = await searchTorrents(request.query, request.limit || 20, {
        serverId: request.serverId,
        plugins: request.plugins,
        category: request.category,
      });
      sendResponse(result);
    })();
    return true;
  } else if (request.action === "addTorrent" && request.url) {
    const { url, pageUrl } = request;
    (async () => {
      try {
        const targetServer = await determineTargetServer(pageUrl);
        if (targetServer) {
          const { advancedAddDialog } = await chrome.storage.local.get(
            "advancedAddDialog"
          );
          const showAdvancedDialog = ["always", "catch"].includes(
            advancedAddDialog
          );
          if (showAdvancedDialog) {
            popAdvancedDialog(url, targetServer);
          } else {
            addTorrentToClient(
              url,
              targetServer,
              null,
              null,
              null,
              pageUrl,
              sender.tab?.id ?? null
            );
          }
          sendResponse({ status: "Torrent add request sent to background." });
        } else {
          const msg =
            "No target server could be determined. Please configure servers in options and select an active one in the popup.";
          debug.log(
            "[ART Background] Creating error notification (no target server):",
            msg
          );
          createExtensionNotification({
            type: "basic",
            iconUrl: "icons/icon-48x48.png",
            title: "Add Remote Torrent Error",
            message: msg,
          });
          updateActionHistory(msg);
          sendResponse({ error: msg });
        }
      } catch (error) {
        debug.error("Error in addTorrent action:", error);
        const errorMsg = `Error processing torrent link: ${error.message}`;
        createExtensionNotification({
          type: "basic",
          iconUrl: "icons/icon-48x48.png",
          title: "Add Remote Torrent Error",
          message: errorMsg,
        });
        updateActionHistory(errorMsg);
        sendResponse({ error: errorMsg });
      }
    })();
    return true;
  } else if (request.action === "triggerServerStatusCheck") {
    void runServerStatusCheck().catch((e) =>
      debug.error("[ART Background] Manual server status check failed:", e)
    );
    sendResponse({ status: "Server status check triggered." });
    return false;
  }
});

const CLIPBOARD_SHORTCUT_CONFLICT_KEYS = new Set([
  "Ctrl+Shift+V",
  "Command+Shift+V",
  "MacCtrl+Shift+V",
]);

async function maybeNotifyClipboardShortcutConflict(details) {
  // Chrome-only: Ctrl+Shift+V conflicts with paste-without-formatting.
  if (isFirefox()) {
    return;
  }
  if (details?.reason !== "update") {
    return;
  }
  const { clipboardShortcutConflictNudgeShown } = await chrome.storage.local.get(
    "clipboardShortcutConflictNudgeShown"
  );
  if (clipboardShortcutConflictNudgeShown) {
    return;
  }

  const commands = await chrome.commands.getAll();
  const clipboardCommand = commands.find((c) => c.name === "quick_add_clipboard");
  const shortcut = clipboardCommand?.shortcut?.trim() || "";
  if (!CLIPBOARD_SHORTCUT_CONFLICT_KEYS.has(shortcut)) {
    return;
  }

  await chrome.storage.local.set({ clipboardShortcutConflictNudgeShown: true });
  createExtensionNotification(`clipboard-shortcut-${Date.now()}`, {
    type: "basic",
    iconUrl: "icons/icon-128x128.png",
    title: "Add Remote Torrent — keyboard shortcut",
    message:
      "Quick add from clipboard was using Ctrl+Shift+V, which blocks Chrome paste-without-formatting. Open chrome://extensions/shortcuts to clear or remap it.",
    priority: 1,
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  void maybeNotifyClipboardShortcutConflict(details);
  // Check and add default debug settings if missing
  let { contentDebugEnabled, bgDebugEnabled } = await chrome.storage.local.get([
    "contentDebugEnabled",
    "bgDebugEnabled",
  ]);
  if (!Array.isArray(contentDebugEnabled)) {
    contentDebugEnabled = ["error"];
    chrome.storage.local.set({ contentDebugEnabled }, () => {});
  }
  if (!Array.isArray(bgDebugEnabled)) {
    bgDebugEnabled = ["log", "warn", "error"];
    chrome.storage.local.set({ bgDebugEnabled }, () => {});
  }
  debug.setEnabled(bgDebugEnabled);

  debug.log("[ART Background] onInstalled event triggered.");
  createContextMenus();
  // Setup the periodic server status check alarm
  chrome.alarms.create("serverStatusCheck", {
    delayInMinutes: 1, // Check 1 minute after startup
    periodInMinutes: 15, // Then check every 15 minutes
  });

  chrome.alarms.create("torrentStatusCheck", {
    delayInMinutes: 1, // Check 1 minute after startup
    periodInMinutes: 1, // Then check every 1 minute
  });
  chrome.alarms.create("rssFeedCheck", {
    delayInMinutes: 2,
    periodInMinutes: 10,
  });

  void runServerStatusCheck().catch((e) =>
    debug.error("[ART Background] Initial server status check failed:", e)
  );
  void syncLinkCatchingFromStorage().catch((e) =>
    debug.error("[ART Background] Link-catching content script sync failed:", e)
  );
});

async function runServerStatusCheck() {
  debug.log("[ART Background] Running server status check...");
  const { servers } = await chrome.storage.local.get("servers");
  if (!servers || servers.length === 0) {
    debug.log(
      "[ART Background] No servers configured, skipping status check."
    );
    return;
  }

  const queue = [...servers];
  const updatedServers = [];
  const concurrency = 4;

  async function processQueue() {
    const server = queue.shift();
    if (!server) return;

    const apiClient = await getClientApi(server.clientType);
    let updatedServer;
    if (!apiClient) {
      updatedServer = {
        ...server,
        status: "offline",
        lastChecked: new Date().toISOString(),
      };
    } else {
      try {
        const result = await apiClient.testConnection(server);
        let activeTorrents = server.activeTorrents || [];
        let activeTorrentsCount = server.activeTorrentsCount || 0;
        if (typeof apiClient.getActiveTorrents === "function") {
          try {
            activeTorrents = await apiClient.getActiveTorrents(server);
            activeTorrentsCount = activeTorrents.filter(
              (torrent) => Number(torrent.progress || 0) < 1
            ).length;
          } catch (error) {
            debug.warn("[ART Background] Failed to fetch active torrents:", error);
          }
        }
        updatedServer = {
          ...server,
          status: result.success ? "online" : "offline",
          lastChecked: new Date().toISOString(),
          lastError: result.success
            ? null
            : {
                userMessage:
                  result?.error?.userMessage ||
                  result?.message ||
                  "Connection failed.",
                technicalDetail: result?.error?.technicalDetail || "",
                errorCode: result?.error?.errorCode || "",
                at: new Date().toISOString(),
              },
          version: result.success
            ? (result.data?.version ?? server.version)
            : server.version,
          webApiVersion: result.success
            ? (result.data?.webApiVersion ?? server.webApiVersion)
            : server.webApiVersion,
          freeSpace: result.success
            ? (result.data?.freeSpace ?? server.freeSpace)
            : server.freeSpace,
          globalSpeedLimits: result.success
            ? (result.data?.globalSpeedLimits ?? server.globalSpeedLimits)
            : server.globalSpeedLimits,
          torrents: result.data?.torrentsInfo?.total,
          uploadSpeed: result.data?.torrentsInfo?.uploadSpeed,
          downloadSpeed: result.data?.torrentsInfo?.downloadSpeed,
          activeTorrents,
          activeTorrentsCount,
        };
      } catch (e) {
        updatedServer = {
          ...server,
          status: "offline",
          lastChecked: new Date().toISOString(),
          lastError: {
            userMessage: "Connection check threw an error.",
            technicalDetail: e?.message ? String(e.message) : String(e),
            errorCode: "STATUS_CHECK_EXCEPTION",
            at: new Date().toISOString(),
          },
        };
      }
    }
    updatedServers.push(updatedServer);
  }

  const workers = Array(concurrency).fill(Promise.resolve());
  await Promise.all(
    workers.map(async () => {
      while (queue.length > 0) {
        await processQueue();
      }
    })
  );

  const finalUpdatedServers = servers.map(
    (originalServer) =>
      updatedServers.find((updated) => updated.id === originalServer.id) ||
      originalServer
  );

  await chrome.storage.local.set({ servers: finalUpdatedServers });
  await updateGlobalBadge();
  debug.log(
    "[ART Background] Server status check complete. Updated server statuses in storage."
  );
}

async function onAlarm(alarm) {
  if (alarm.name === "serverStatusCheck") {
    await runServerStatusCheck();
  } else if (alarm.name === "torrentStatusCheck") {
    debug.log("[ART Background] Running periodic torrent status check...");
    const {
      servers,
      trackedTorrents = [],
      enableCompletionNotifications,
    } = await chrome.storage.local.get([
      "servers",
      "trackedTorrents",
      "enableCompletionNotifications",
    ]);

    if (enableCompletionNotifications === false) {
      debug.log(
        "[ART Background] Torrent completion notifications are disabled. Skipping check."
      );
      return;
    }

    if (
      !servers ||
      servers.length === 0 ||
      !trackedTorrents ||
      trackedTorrents.length === 0
    ) {
      debug.log(
        "[ART Background] No servers or no tracked torrents, skipping torrent status check."
      );
      return;
    }

    let completedHashes = [];

    for (const server of servers) {
      if (server.status !== "online") continue;

      const torrentsOnThisServer = trackedTorrents.filter(
        (t) => t.serverId === server.id
      );
      if (torrentsOnThisServer.length === 0) continue;

      const apiClient = await getClientApi(server.clientType);
      if (!apiClient || typeof apiClient.getTorrentsInfo !== "function") {
        continue;
      }

      try {
        const hashes = torrentsOnThisServer.map((t) => t.hash);
        const torrentsInfo = await apiClient.getTorrentsInfo(server, hashes);

        for (const torrent of torrentsInfo) {
          // Check if torrent is complete (progress is 1 or state indicates completion)
          if (torrent.progress >= 1 || torrent.isCompleted) {
            const notificationId = `downloadComplete-${torrent.hash}`;
            createExtensionNotification(notificationId, {
              type: "basic",
              iconUrl: "icons/icon-48x48.png",
              title: "Download Complete",
              message: `"${torrent.name}" has finished downloading on ${server.name}.`,
            });
            completedHashes.push(torrent.hash);
          }
        }
      } catch (e) {
        debug.error(
          `[ART Background] Error checking torrent status for ${server.name}:`,
          e
        );
      }
    }

    if (completedHashes.length > 0) {
      const updatedTrackedTorrents = trackedTorrents.filter(
        (t) => !completedHashes.includes(t.hash)
      );
      await chrome.storage.local.set({
        trackedTorrents: updatedTrackedTorrents,
      });
      debug.log(
        "[ART Background] Notified and removed completed torrents from tracking:",
        completedHashes
      );
    }
    await updateGlobalBadge();
  } else if (alarm.name === "rssFeedCheck") {
    await processRssFeeds();
  }
}

chrome.alarms.onAlarm.addListener(onAlarm);

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("serverStatusCheck", {
    delayInMinutes: 1,
    periodInMinutes: 15,
  });
  chrome.alarms.create("torrentStatusCheck", {
    delayInMinutes: 1,
    periodInMinutes: 1,
  });
  chrome.alarms.create("rssFeedCheck", {
    delayInMinutes: 2,
    periodInMinutes: 10,
  });
  void runServerStatusCheck().catch((e) =>
    debug.error("[ART Background] Startup server status check failed:", e)
  );
  updateGlobalBadge();
  void syncLinkCatchingFromStorage().catch((e) =>
    debug.error("[ART Background] Startup link-catching sync failed:", e)
  );
});

function resyncLinkCatchingAfterPermissionChange() {
  void syncLinkCatchingFromStorage().catch((e) =>
    debug.error("[ART Background] Link-catching sync after permission change failed:", e)
  );
}

if (chrome.permissions?.onAdded) {
  chrome.permissions.onAdded.addListener(resyncLinkCatchingAfterPermissionChange);
}
if (chrome.permissions?.onRemoved) {
  chrome.permissions.onRemoved.addListener(resyncLinkCatchingAfterPermissionChange);
}

// Listen for storage changes to update context menu when servers are modified
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (
    namespace === "local" &&
    (changes.servers ||
      changes.enableServerSpecificContextMenu ||
      changes.showDownloadDirInContextMenu)
  ) {
    debug.log(
      "[ART Background] Servers or context menu setting changed, updating context menu."
    );
    createContextMenus();
  }
  if (
    namespace === "local" &&
    (changes.servers ||
      changes.badgeMode ||
      changes.badgeShowServerHealth ||
      changes.activeServerId)
  ) {
    updateGlobalBadge();
  }
  if (namespace === "local" && changes.autoAddClipboardOnCopy) {
    void (async () => {
      if (changes.autoAddClipboardOnCopy.newValue === true) {
        await resetClipboardWatchBaseline();
      }
      await syncClipboardWatchFromStorage();
    })().catch((e) =>
      debug.error("[ART Background] Clipboard-watch sync failed:", e)
    );
  }
  if (namespace === "local" && changes.catchfrompage) {
    const enabled = changes.catchfrompage.newValue === true;
    void (async () => {
      await syncLinkCatchingContentScript(enabled);
      if (enabled) {
        await injectLinkCatchingIntoFocusedWindowTabs();
      }
    })().catch((e) =>
      debug.error("[ART Background] Link-catching sync after setting change failed:", e)
    );
  }
});

// Function to create context menus dynamically based on registered servers
async function createContextMenus() {
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) {
      debug.error(
        "Error removing context menus:",
        chrome.runtime.lastError.message
      );
      return; // Stop execution if removing menus failed
    }

    chrome.storage.local.get(
      [
        "servers",
        "activeServerId",
        "enableServerSpecificContextMenu",
        "showDownloadDirInContextMenu",
      ],
      (result) => {
        const servers = result.servers || [];
        const activeServerId = result.activeServerId;
        const enableServerSpecificContextMenu =
          result.enableServerSpecificContextMenu || false;
        const showDownloadDirInContextMenu =
          result.showDownloadDirInContextMenu || false;

        if (servers.length === 0) {
          chrome.contextMenus.create({
            id: "addTorrentSubmenu",
            title: "Add Torrent to Remote WebUI (No servers configured)",
            contexts: ["link", "page", "image", "selection"],
            enabled: false,
          });
          return;
        }

        const parentId = chrome.contextMenus.create({
          id: "addTorrentParent",
          title: "Add Torrent to Remote WebUI",
          contexts: ["link", "page", "image", "selection"],
        });

        if (enableServerSpecificContextMenu) {
          // Show all servers, each with its own directory submenu
          servers.forEach((server) => {
            const serverMenuId = `server_${server.id}`;
            chrome.contextMenus.create({
              id: serverMenuId,
              parentId: parentId,
              title: server.name,
              contexts: ["link", "page", "image", "selection"],
            });

            if (showDownloadDirInContextMenu) {
              const directories = server.downloadDirectories
                ? server.downloadDirectories
                    .split(",")
                    .map((d) => d.trim())
                    .filter((d) => d)
                : [];
              if (directories.length > 0) {
                directories.forEach((dir) => {
                  chrome.contextMenus.create({
                    id: `${server.id}|${dir}`,
                    parentId: serverMenuId,
                    title: dir,
                    contexts: ["link", "page", "image", "selection"],
                  });
                });
              }
            }
          });
        } else {
          // Show only the active server with its directory submenu
          const activeServer = servers.find((s) => s.id === activeServerId);
          if (activeServer) {
            if (showDownloadDirInContextMenu) {
              const directories = activeServer.downloadDirectories
                ? activeServer.downloadDirectories
                    .split(",")
                    .map((d) => d.trim())
                    .filter((d) => d)
                : [];
              if (directories.length > 0) {
                const serverMenuId = `server_${activeServer.id}`;
                chrome.contextMenus.create({
                  id: serverMenuId,
                  parentId: parentId,
                  title: `Add to ${activeServer.name}`,
                  contexts: ["link", "page", "image", "selection"],
                });
                directories.forEach((dir) => {
                  chrome.contextMenus.create({
                    id: `${activeServer.id}|${dir}`,
                    parentId: serverMenuId,
                    title: dir,
                    contexts: ["link", "page", "image", "selection"],
                  });
                });
              } else {
                // If no directories, make the parent menu item clickable
                chrome.contextMenus.create({
                  id: `server_${activeServer.id}`,
                  parentId: parentId,
                  title: `Add to ${activeServer.name}`,
                  contexts: ["link", "page", "image", "selection"],
                });
              }
            } else {
              chrome.contextMenus.create({
                id: `server_${activeServer.id}`,
                parentId: parentId,
                title: `Add to ${activeServer.name}`,
                contexts: ["link", "page", "image", "selection"],
              });
            }
          }
        }
      }
    );
  });
}

async function getActiveServerSettings() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(["servers", "activeServerId"], (result) => {
      if (chrome.runtime.lastError) {
        return reject(chrome.runtime.lastError);
      }
      const servers = result.servers || [];
      const activeId = result.activeServerId;
      if (!activeId || servers.length === 0) {
        return resolve(null);
      }
      const activeServer = servers.find((s) => s.id === activeId);
      resolve(activeServer || null);
    });
  });
}

async function determineTargetServer(pageUrl) {
  const settings = await chrome.storage.local.get([
    "servers",
    "activeServerId",
    "urlToServerMappings",
    "enableUrlBasedServerSelection",
  ]);
  const servers = settings.servers || [];
  if (servers.length === 0) return null;
  let targetServerId = settings.activeServerId;
  if (
    settings.enableUrlBasedServerSelection &&
    settings.urlToServerMappings &&
    settings.urlToServerMappings.length > 0 &&
    pageUrl
  ) {
    const mappings = settings.urlToServerMappings;
    try {
      const currentHostname = new URL(pageUrl).hostname;
      for (const mapping of mappings) {
        const pattern = mapping.websitePattern;
        let matched = false;
        if (pattern.startsWith("http://") || pattern.startsWith("https://")) {
          if (pageUrl.startsWith(pattern)) {
            matched = true;
          }
        } else {
          if (
            currentHostname === pattern ||
            currentHostname.endsWith(`.${pattern}`)
          ) {
            matched = true;
          }
        }
        if (matched) {
          targetServerId = mapping.serverId;
          break;
        }
      }
    } catch (e) {
      debug.error("[TorrentAdder] Error parsing pageUrl for rule matching:", e);
    }
  }
  const targetServer = servers.find((s) => s.id === targetServerId);
  if (!targetServer && servers.length > 0) {
    debug.warn(
      `[TorrentAdder] Target server ID "${targetServerId}" not found or invalid, falling back to first available server.`
    );
    return servers[0];
  }
  return targetServer || null;
}

function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function findUniqueCategoryForDirectory(labelDirectoryMap, downloadDir) {
  if (
    !labelDirectoryMap ||
    typeof labelDirectoryMap !== "object" ||
    downloadDir === null ||
    downloadDir === undefined
  ) {
    return null;
  }

  const normalizedDownloadDir = String(downloadDir).trim();
  if (!normalizedDownloadDir) {
    return null;
  }

  const matchingCategories = Object.entries(labelDirectoryMap)
    .filter(
      ([, directory]) =>
        typeof directory === "string" &&
        directory.trim() === normalizedDownloadDir
    )
    .map(([category]) => category);

  return matchingCategories.length === 1 ? matchingCategories[0] : null;
}

function looksLikeTorrentUrl(url) {
  if (!url) return false;
  const lower = String(url).toLowerCase();
  return lower.includes(".torrent") || lower.includes("download_torrent") || lower.includes("action=download");
}

const OFFSCREEN_DOCUMENT_PATH = "offscreen_audio.html";

function supportsOffscreenDocuments() {
  return Boolean(chrome.offscreen?.createDocument);
}

async function hasOffscreenDocument() {
  if (!supportsOffscreenDocuments()) {
    return false;
  }
  if (chrome.runtime.getContexts) {
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)],
    });
    return existingContexts.length > 0;
  }
  return false;
}

async function setupOffscreenDocument() {
  if (!supportsOffscreenDocuments()) {
    debug.log(
      "[ART Background] setupOffscreenDocument: chrome.offscreen unavailable (e.g. Firefox); skipping."
    );
    return;
  }

  debug.log(
    "[ART Background] setupOffscreenDocument: Checking status. isReady:",
    offscreenDocumentManager.isReady
  );
  if (await hasOffscreenDocument()) {
    debug.log(
      "[ART Background] setupOffscreenDocument: Document already exists."
    );
    if (!offscreenDocumentManager.isReady) {
      debug.log(
        "[ART Background] setupOffscreenDocument: Document exists but not marked ready. Waiting for readyPromise."
      );
      await offscreenDocumentManager.readyPromise;
    }
    debug.log(
      "[ART Background] setupOffscreenDocument: Document confirmed ready or became ready."
    );
    return;
  }

  if (offscreenDocumentManager.creatingPromise) {
    debug.log(
      "[ART Background] setupOffscreenDocument: Creation already in progress. Waiting."
    );
    await offscreenDocumentManager.creatingPromise;
    if (!offscreenDocumentManager.isReady) {
      debug.log(
        "[ART Background] setupOffscreenDocument: Waited for creation, now waiting for readyPromise again."
      );
      await offscreenDocumentManager.readyPromise;
    }
    return;
  }

  debug.log(
    "[ART Background] setupOffscreenDocument: Creating new offscreen document."
  );
  offscreenDocumentManager.markAsCreating();

  const promise = chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
    justification: "Play notification sounds for torrent additions.",
  });
  offscreenDocumentManager.setCreatingPromise(promise);

  try {
    await promise;
    debug.log(
      "[ART Background] setupOffscreenDocument: chrome.offscreen.createDocument resolved. Waiting for readyPromise (offscreenReady message)."
    );
    await offscreenDocumentManager.readyPromise;
    debug.log(
      "[ART Background] setupOffscreenDocument: Offscreen document is now fully ready."
    );
  } catch (error) {
    if (
      error.message.startsWith(
        "Only a single offscreen document may be created"
      )
    ) {
      debug.warn(
        "[ART Background] setupOffscreenDocument: Race condition - document created by another call. Waiting for its readyPromise."
      );
      if (!offscreenDocumentManager.isReady) {
        await offscreenDocumentManager.readyPromise;
      }
    } else {
      debug.error(
        "[ART Background] setupOffscreenDocument: Error creating offscreen document:",
        error
      );
      offscreenDocumentManager.isReady = false;
      offscreenDocumentManager._setupReadyPromise();
      throw error;
    }
  } finally {
    offscreenDocumentManager.clearCreatingPromise();
  }
}

/** Firefox MV3 background is an event page with DOM; Chrome service workers need offscreen. */
async function playSoundInBackground(soundFile) {
  if (typeof Audio === "undefined") {
    throw new Error("Audio API unavailable in this background context");
  }
  const url = chrome.runtime.getURL(soundFile);
  const audio = new Audio(url);
  await audio.play();
}

async function updateActionHistory(newMessage) {
  const { actionHistory = [] } = await chrome.storage.local.get(
    "actionHistory"
  );
  const timestamp = new Date().toISOString();
  actionHistory.unshift({ message: newMessage, timestamp }); // Add new message to the front
  const truncatedHistory = actionHistory.slice(0, 10); // Keep only the last 10
  await chrome.storage.local.set({
    actionHistory: truncatedHistory,
    lastActionStatus: newMessage,
  }); // Keep lastActionStatus for popup
}

async function playSound(soundFile) {
  try {
    const { enableSoundNotifications } = await chrome.storage.local.get(
      "enableSoundNotifications"
    );
    if (!enableSoundNotifications) {
      return;
    }

    if (!supportsOffscreenDocuments()) {
      try {
        await playSoundInBackground(soundFile);
        debug.log(
          "[ART Background] playSound: Played via background Audio for:",
          soundFile
        );
      } catch (error) {
        debug.warn(
          "[ART Background] playSound: Background Audio failed:",
          error?.message || error,
          "Sound file:",
          soundFile
        );
      }
      return;
    }

    await setupOffscreenDocument();

    if (offscreenDocumentManager.isReady) {
      debug.log(
        "[ART Background] playSound: Sending message to offscreen document for:",
        soundFile
      );
      chrome.runtime.sendMessage(
        {
          action: "playSound",
          soundFile: chrome.runtime.getURL(soundFile),
        },
        (response) => {
          if (chrome.runtime.lastError) {
            debug.warn(
              "[ART Background] playSound: Error sending message to offscreen document:",
              chrome.runtime.lastError.message,
              "Sound file:",
              soundFile
            );
          } else if (response && response.error) {
            debug.warn(
              "[ART Background] playSound: Offscreen document reported error playing sound:",
              response.error,
              "Sound file:",
              soundFile
            );
          } else if (response && response.success) {
            debug.log(
              "[ART Background] playSound: Offscreen document confirmed sound played for:",
              soundFile
            );
          } else {
            debug.warn(
              "[ART Background] playSound: No specific response or error from offscreen document for:",
              soundFile,
              "Response:",
              response
            );
          }
        }
      );
    } else {
      debug.warn(
        "[ART Background] Offscreen document not ready or available after setup to play sound:",
        soundFile
      );
    }
  } catch (e) {
    debug.warn(
      `[ART Background] Error in playSound setup or message sending:`,
      e
    );
  }
}

async function applyTrackerRulesLogic(
  announceUrls,
  currentTorrentOptions,
  currentTagsToUse
) {
  let appliedRule = false;
  const { trackerUrlRules } = await chrome.storage.local.get("trackerUrlRules");

  if (
    trackerUrlRules &&
    trackerUrlRules.length > 0 &&
    announceUrls &&
    announceUrls.length > 0
  ) {
    debug.log(
      "[ART Background] applyTrackerRulesLogic: Checking rules against announce URLs:",
      announceUrls
    );
    for (const rule of trackerUrlRules) {
      for (const announceUrl of announceUrls) {
        if (announceUrl.includes(rule.trackerUrlPattern)) {
          debug.log(
            `[ART Background] Tracker rule matched: Pattern "${rule.trackerUrlPattern}" found in "${announceUrl}"`
          );
          if (rule.label) {
            currentTorrentOptions.category = rule.label;
            currentTorrentOptions.labels = [rule.label];
            if (currentTagsToUse) {
              currentTorrentOptions.labels =
                currentTorrentOptions.labels.concat(
                  currentTagsToUse
                    .split(",")
                    .map((t) => t.trim())
                    .filter((t) => t && t !== rule.label)
                );
            }
            debug.log(
              `[ART Background] Applied label from rule: "${rule.label}"`
            );
            appliedRule = true;
          }
          if (rule.directory) {
            currentTorrentOptions.downloadDir = rule.directory;
            debug.log(
              `[ART Background] Applied directory from rule: "${rule.directory}"`
            );
            appliedRule = true;
          }
          if (appliedRule) break;
        }
      }
      if (appliedRule) break;
    }
  } else {
    debug.log(
      "[ART Background] applyTrackerRulesLogic: No tracker rules configured or no/empty announce URLs to process."
    );
  }
  return { wasRuleApplied: appliedRule, torrentOptions: currentTorrentOptions };
}

async function addTorrentToClient(
  torrentUrl,
  serverConfigFromDialog = null,
  customTags = null,
  customCategory = null,
  customAddPaused = null,
  sourcePageUrl = null,
  sourceTabId = null,
  customDownloadDir = null,
  selectedFileIndices = undefined,
  totalFileCount = undefined,
  customContentLayout = null,
  customBandwidthPriority = null,
  customMoveCompleted = null,
  customMoveCompletedPath = null,
  customForceStart = null,
  directTorrentContentBase64 = null,
  localFileName = null,
  customSkipChecking = null,
  customSequentialDownload = null,
  customFirstLastPiecePrio = null,
  customRename = null,
  persistLastUsed = false
) {
  let serverToUse = null;
  let serverDeterminedByRule = false;

  // Determine server logic:
  // 1. Check if a URL rule matches. If so, the rule-based server wins.
  // 2. If no rule matches, use the server from the context menu click (serverConfigFromDialog).
  // 3. If neither of the above, use the active server (which is the fallback inside determineTargetServer).

  const { activeServerId, enableUrlBasedServerSelection } =
    await chrome.storage.local.get([
      "activeServerId",
      "enableUrlBasedServerSelection",
    ]);
  const ruleBasedServer = await determineTargetServer(sourcePageUrl);

  let useRuleServer = false;
  if (
    enableUrlBasedServerSelection &&
    ruleBasedServer &&
    ruleBasedServer.id !== activeServerId
  ) {
    // A rule matched and gave a server different from the active one. This is a strong signal.
    useRuleServer = true;
    serverDeterminedByRule = true;
  } else if (
    enableUrlBasedServerSelection &&
    ruleBasedServer &&
    !activeServerId
  ) {
    // Case where there is no active server set, but a rule matches.
    useRuleServer = true;
    serverDeterminedByRule = true;
  }

  if (useRuleServer) {
    serverToUse = ruleBasedServer;
  } else {
    // If no rule applied, use the server from the context click (if provided),
    // otherwise, fall back to the result from determineTargetServer (which would be the active server).
    serverToUse = serverConfigFromDialog || ruleBasedServer;
  }

  // Final fallback if no server could be determined at all.
  if (!serverToUse) {
    const { servers } = await chrome.storage.local.get("servers");
    if (servers && servers.length > 0) {
      serverToUse = servers.find((s) => s.id === activeServerId) || servers[0];
    }
  }

  if (!serverToUse) {
    const msg =
      "No target server could be determined. Please configure servers in options and select an active one in the popup.";
    debug.log(
      "[ART Background] Creating error notification (no target server):",
      msg
    );
    createExtensionNotification(
      {
        type: "basic",
        iconUrl: "icons/icon-48x48.png",
        title: "Add Remote Torrent Error",
        message: msg,
      },
      (notificationId) => {
        if (chrome.runtime.lastError) {
          debug.error(
            "[ART Background] Error creating no target server notification:",
            chrome.runtime.lastError.message
          );
        } else {
          debug.log(
            "[ART Background] Notification created (no target server), ID:",
            notificationId
          );
        }
      }
    );
    updateActionHistory(msg);
    return;
  }

  const tagsToUse = customTags !== null ? customTags : serverToUse.tags || "";
  let categoryToUse =
    customCategory !== null
      ? customCategory
      : serverToUse.defaultCategory || serverToUse.category || "";
  let downloadDirToUse =
    customDownloadDir !== null
      ? customDownloadDir
      : serverToUse.downloadDir || null;

  let labelsArray = [];
  if (categoryToUse) labelsArray.push(categoryToUse);
  if (tagsToUse)
    labelsArray = labelsArray.concat(
      tagsToUse
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t)
    );

  const labelDirectoryMap = parseLabelDirectoryMap(serverToUse.labelDirectoryMap);
  const mappedDir =
    categoryToUse && labelDirectoryMap[categoryToUse]
      ? labelDirectoryMap[categoryToUse]
      : null;
  if (!downloadDirToUse && mappedDir) {
    downloadDirToUse = mappedDir;
  }

  let torrentOptions = {
    downloadDir: downloadDirToUse,
    paused:
      customAddPaused !== null
        ? customAddPaused
        : serverToUse.addPaused || false,
    tags: tagsToUse,
    category: categoryToUse,
    labels: labelsArray,
    selectedFileIndices: selectedFileIndices,
    totalFileCount: totalFileCount,
    contentLayout: customContentLayout,
    bandwidthPriority: customBandwidthPriority,
    moveCompleted: customMoveCompleted,
    moveCompletedPath: customMoveCompletedPath,
    forceStart:
      customForceStart !== null
        ? customForceStart
        : serverToUse.forceStart || false,
    torrentFileContentBase64: directTorrentContentBase64 || null,
    localFileName: localFileName || null,
    originalTorrentUrl: torrentUrl,
    skipChecking: customSkipChecking === true,
    sequentialDownload: customSequentialDownload === true,
    firstLastPiecePrio: customFirstLastPiecePrio === true,
    rename: customRename || null,
  };

  const isMagnet = torrentUrl.startsWith("magnet:");
  let wasRuleApplied = false;

  if (!isMagnet && !directTorrentContentBase64) {
    const { forceTorrentDownload = false } = await chrome.storage.local.get(
      "forceTorrentDownload"
    );
    // If this add came from a real page (on-page catching or context menu),
    // assume the user intended this to be a torrent even if the URL looks opaque.
    const assumeUserIntendedTorrentLink = Boolean(sourcePageUrl);
    const shouldFetchTorrentContent =
      forceTorrentDownload ||
      assumeUserIntendedTorrentLink ||
      looksLikeTorrentUrl(torrentUrl);
    if (!shouldFetchTorrentContent) {
      debug.log("[ART Background] forceTorrentDownload disabled and URL not recognized as direct torrent; sending URL directly.");
    } else {
    debug.log(
      `[ART Background] Non-magnet link: ${torrentUrl}. Attempting to fetch content with browser session (page tab when available).`
    );
    try {
      const fetched = await fetchTorrentBytesWithSession(torrentUrl, {
        pageUrl: sourcePageUrl,
        tabId: sourceTabId,
      });
      const contentType = fetched.contentType;
      const bytes = fetched.bytes;
      debug.log(
        `[ART Background] Fetched ${torrentUrl} via=${fetched.via}, Content-Type: ${contentType}, bytes=${bytes.byteLength}`
      );

      const headSnippet = new TextDecoder("utf-8", { fatal: false })
        .decode(bytes.slice(0, 64))
        .trimStart()
        .toLowerCase();
      const looksLikeHtml =
        (contentType && contentType.includes("text/html")) ||
        headSnippet.startsWith("<!doctype html") ||
        headSnippet.startsWith("<html");

      const looksLikeTorrentType =
        contentType &&
        (contentType.includes("application/x-bittorrent") ||
          contentType.includes("application/octet-stream") ||
          contentType.includes("application/torrent"));

      if (looksLikeHtml) {
        torrentOptions.torrentFileContentBase64 = null;
        if (shouldFetchTorrentContent) {
          const classified = classifyTorrentDownloadFailure(
            new Error(
              `Site returned HTML instead of a .torrent (Content-Type: ${contentType || "unknown"}). Usually means you are logged out or the download needs a fresh session cookie.`
            ),
            { status: 401, statusText: "HTML login/interstitial page" }
          );
          classified.likelyCause = "session_auth";
          classified.short =
            "Could not download .torrent: site returned a login/HTML page instead of a torrent file. Log in on that site in this browser (cookies), then retry. Sent original URL to the client instead.";
          const msg = formatTorrentDownloadHistoryMessage(
            classified.short,
            classified.detail
          );
          debug.warn(
            `[ART Background] Torrent download got HTML. cause=${classified.likelyCause}`,
            classified.detail
          );
          updateActionHistory(msg);
          createExtensionNotification({
            type: "basic",
            iconUrl: "icons/icon-48x48.png",
            title: "Add Remote Torrent",
            message: classified.short.substring(0, 150),
          });
        }
      } else if (bytes.byteLength > 0) {
        torrentOptions.torrentFileContentBase64 = arrayBufferToBase64(bytes);
        debug.log(
          `[ART Background] Successfully fetched and base64 encoded .torrent content (via=${fetched.via}, Content-Type: ${contentType || "unknown"}) for: ${torrentUrl}`
        );
        if (!looksLikeTorrentType) {
          debug.warn(
            `[ART Background] URL ${torrentUrl} did not return a .torrent Content-Type (got: ${contentType}). Using body anyway.`
          );
        }
      } else {
        torrentOptions.torrentFileContentBase64 = null;
        if (shouldFetchTorrentContent) {
          const classified = classifyTorrentDownloadFailure(
            new Error(
              `no usable data (Content-Type: ${contentType || "unknown"})`
            )
          );
          const msg = formatTorrentDownloadHistoryMessage(
            classified.short,
            classified.detail
          );
          debug.warn(
            `[ART Background] Torrent download unusable. cause=${classified.likelyCause}`,
            classified.detail
          );
          updateActionHistory(msg);
          createExtensionNotification({
            type: "basic",
            iconUrl: "icons/icon-48x48.png",
            title: "Add Remote Torrent",
            message: classified.short.substring(0, 150),
          });
        }
      }
    } catch (fetchError) {
      const classified =
        fetchError?.artDownloadFailure ||
        classifyTorrentDownloadFailure(fetchError, {
          status: fetchError?.artHttpStatus,
          statusText: fetchError?.artHttpStatusText,
        });
      debug.warn(
        `[ART Background] Error attempting to fetch content for ${torrentUrl}:`,
        `cause=${classified.likelyCause}`,
        classified.detail || fetchError.message,
        ". Will send URL to client as is (client may still fail on private trackers)."
      );
      torrentOptions.torrentFileContentBase64 = null;
      if (shouldFetchTorrentContent) {
        const msg = formatTorrentDownloadHistoryMessage(
          classified.short,
          classified.detail
        );
        updateActionHistory(msg);
        // A CORS failure on a signed download URL still leaves a URL the client
        // can add. Only interrupt the user for session/HTTP failures.
        if (classified.likelyCause !== "network_or_cors") {
          createExtensionNotification({
            type: "basic",
            iconUrl: "icons/icon-48x48.png",
            title: "Add Remote Torrent",
            message: classified.short.substring(0, 150),
          });
        }
      }
    }
    }
  }

  // Apply Tracker URL Rules
  let ruleApplicationResult;

  if (isMagnet) {
    debug.log("[ART Background] Applying tracker URL rules for magnet link...");
    const magnetTrackers = [];
    try {
      const urlParams = new URLSearchParams(
        torrentUrl.substring(torrentUrl.indexOf("?") + 1)
      );
      urlParams.forEach((value, key) => {
        if (key === "tr") {
          magnetTrackers.push(decodeURIComponent(value));
        }
      });
    } catch (e) {
      debug.error(
        "[ART Background] Error parsing magnet link for trackers:",
        e
      );
    }
    if (magnetTrackers.length > 0) {
      debug.log("[ART Background] Extracted magnet trackers:", magnetTrackers);
      let tempOptions = { ...torrentOptions }; // Operate on a copy for rule application
      ruleApplicationResult = await applyTrackerRulesLogic(
        magnetTrackers,
        tempOptions,
        tagsToUse
      );
      torrentOptions = ruleApplicationResult.torrentOptions;
    } else {
      ruleApplicationResult = { wasRuleApplied: false, torrentOptions }; // No trackers, no rules applied
    }
  } else if (torrentOptions.torrentFileContentBase64) {
    debug.log(
      "[ART Background] Applying tracker URL rules for .torrent file..."
    );
    try {
      const bencode = getBencode();
      const torrentDataBuffer = Uint8Array.from(
        atob(torrentOptions.torrentFileContentBase64),
        (c) => c.charCodeAt(0)
      );
      const decodedTorrent = bencode.decode(torrentDataBuffer);
      let announceUrls = [];
      const decoder = new TextDecoder("utf-8");
      if (decodedTorrent.announce) {
        announceUrls.push(decoder.decode(decodedTorrent.announce));
      }
      if (
        decodedTorrent["announce-list"] &&
        Array.isArray(decodedTorrent["announce-list"])
      ) {
        decodedTorrent["announce-list"].forEach((tier) => {
          if (Array.isArray(tier)) {
            tier.forEach((tracker) =>
              announceUrls.push(decoder.decode(tracker))
            );
          }
        });
      }
      announceUrls = [...new Set(announceUrls)];
      debug.log(
        "[ART Background] Extracted .torrent announce URLs:",
        announceUrls
      );
      if (announceUrls.length > 0) {
        let tempOptions = { ...torrentOptions }; // Operate on a copy
        ruleApplicationResult = await applyTrackerRulesLogic(
          announceUrls,
          tempOptions,
          tagsToUse
        );
        torrentOptions = ruleApplicationResult.torrentOptions;
      } else {
        ruleApplicationResult = { wasRuleApplied: false, torrentOptions }; // No announce URLs, no rules applied
      }
    } catch (e) {
      debug.error(
        "[ART Background] Error decoding .torrent or extracting trackers for rules:",
        e
      );
      ruleApplicationResult = { wasRuleApplied: false, torrentOptions }; // Error, no rules applied
    }
  } else {
    ruleApplicationResult = { wasRuleApplied: false, torrentOptions }; // Not a magnet, no .torrent content
  }

  wasRuleApplied = ruleApplicationResult.wasRuleApplied;

  const { name: serverName, clientType } = serverToUse;
  const apiClient = await getClientApi(clientType);

  if (!apiClient || typeof apiClient.addTorrent !== "function") {
    const errorMsg = `No valid API handler found for client type: ${clientType}`;
    debug.error(errorMsg);
    debug.log(
      "[ART Background] Creating error notification (no API handler):",
      errorMsg
    );
    createExtensionNotification(
      {
        type: "basic",
        iconUrl: "icons/icon-48x48.png",
        title: "Add Remote Torrent Error",
        message: errorMsg,
      },
      (notificationId) => {
        if (chrome.runtime.lastError) {
          debug.error(
            "[ART Background] Error creating no API handler notification:",
            chrome.runtime.lastError.message
          );
        } else {
          debug.log(
            "[ART Background] Notification created (no API handler), ID:",
            notificationId
          );
        }
      }
    );
    updateActionHistory(errorMsg);
    return;
  }

  try {
    const { enableTextNotifications } = await chrome.storage.local.get(
      "enableTextNotifications"
    );
    const result = await apiClient.addTorrent(
      torrentOptions.originalTorrentUrl,
      serverToUse,
      torrentOptions
    );
    if (result.success) {
      if (persistLastUsed && serverToUse?.id) {
        try {
          const patch = buildLastUsedServerPatch({
            tags: torrentOptions.tags || "",
            category: torrentOptions.category || "",
            downloadDir: torrentOptions.downloadDir || "",
          });
          const { servers = [] } = await chrome.storage.local.get("servers");
          const idx = servers.findIndex((s) => s.id === serverToUse.id);
          if (idx !== -1) {
            servers[idx] = { ...servers[idx], ...patch };
            await chrome.storage.local.set({ servers });
            debug.log(
              "[ART Background] Persisted confirmAdd last-used defaults for server:",
              serverToUse.id,
              patch
            );
          }
        } catch (persistError) {
          debug.error(
            "[ART Background] Failed to persist confirmAdd last-used defaults:",
            persistError
          );
        }
      }

      // Add to tracked torrents list if it's a new, successful addition
      if (result.hash && !result.duplicate) {
        const { trackedTorrents = [] } = await chrome.storage.local.get(
          "trackedTorrents"
        );
        const newTrackedTorrent = {
          hash: result.hash,
          serverId: serverToUse.id,
          added: new Date().toISOString(),
        };
        // Avoid adding duplicates to the tracking list
        if (!trackedTorrents.some((t) => t.hash === result.hash)) {
          trackedTorrents.push(newTrackedTorrent);
          await chrome.storage.local.set({ trackedTorrents });
          debug.log(
            "[ART Background] Added new torrent to tracking list:",
            newTrackedTorrent
          );
        }
      }

      let successMsg = `Successfully added to "${serverName}" (${clientType}): ${torrentUrl.substring(
        0,
        50
      )}...`;
      if (result.duplicate) {
        successMsg = `Torrent already exists on "${serverName}" (${clientType}): ${torrentUrl.substring(
          0,
          50
        )}...`;
      }
      if (serverDeterminedByRule) {
        successMsg += ` (Rule based)`;
      }
      if (wasRuleApplied) {
        successMsg += ` (Tracker rule applied)`;
      }
      if (enableTextNotifications) {
        debug.log(
          "[ART Background] Creating success notification:",
          successMsg
        );
        createExtensionNotification(
          {
            type: "basic",
            iconUrl: "icons/icon-48x48.png",
            title: "Add Remote Torrent",
            message: successMsg,
          },
          (notificationId) => {
            if (chrome.runtime.lastError) {
              debug.error(
                "[ART Background] Error creating success notification:",
                chrome.runtime.lastError.message
              );
            } else {
              debug.log(
                "[ART Background] Notification created (success), ID:",
                notificationId
              );
            }
          }
        );
      }
      playSound("audio/success.mp3");
      updateActionHistory(successMsg);
      void recordSuccessfulAddAndMaybePrompt({
        useTextNotification: !!enableTextNotifications,
      });
    } else {
      let userFriendlyError = `Failed to add torrent to "${serverName}" (${clientType}).`;
      if (
        result.error &&
        typeof result.error === "object" &&
        result.error.userMessage
      ) {
        const code = result.error.errorCode ? ` (${result.error.errorCode})` : "";
        const detail = result.error.technicalDetail
          ? ` Details: ${String(result.error.technicalDetail).substring(0, 300)}`
          : "";
        // Include errorCode + short technical detail in the surfaced message so users can report it
        // without needing DevTools logs.
        userFriendlyError = `${result.error.userMessage}${code}${detail}`;
        debug.error(
          `Error adding torrent: ${result.error.technicalDetail || ""} (Code: ${
            result.error.errorCode || "N/A"
          })`
        );
      } else if (result.error) {
        userFriendlyError = String(result.error);
        debug.error(`Error adding torrent (string): ${result.error}`);
      }
      throw new Error(userFriendlyError);
    }
  } catch (error) {
    const { enableTextNotifications } = await chrome.storage.local.get(
      "enableTextNotifications"
    );
    debug.error(
      `Error in addTorrentToClient for "${serverName}" (${clientType}):`,
      error.message
    );
    const notificationErrorMessage = error.message.substring(0, 150);
    if (enableTextNotifications) {
      debug.log(
        "[ART Background] Creating error notification (addTorrentToClient catch):",
        notificationErrorMessage
      );
      createExtensionNotification(
        {
          type: "basic",
          iconUrl: "icons/icon-48x48.png",
          title: "Add Remote Torrent Error",
          message: notificationErrorMessage,
        },
        (notificationId) => {
          if (chrome.runtime.lastError) {
            debug.error(
              "[ART Background] Error creating addTorrentToClient catch notification:",
              chrome.runtime.lastError.message
            );
          } else {
            debug.log(
              "[ART Background] Notification created (addTorrentToClient catch), ID:",
              notificationId
            );
          }
        }
      );
    }
    playSound("audio/failure.mp3");
    updateActionHistory(notificationErrorMessage);
  }
}

function clipboardWatchStore() {
  return chrome.storage.session || chrome.storage.local;
}

let clipboardWatchChain = Promise.resolve();

async function applyClipboardWatchSample(text) {
  const { autoAddClipboardOnCopy = false, linkCatchingPatterns = [] } =
    await chrome.storage.local.get([
      "autoAddClipboardOnCopy",
      "linkCatchingPatterns",
    ]);
  if (autoAddClipboardOnCopy !== true) return;
  const store = clipboardWatchStore();
  const {
    clipboardWatchSeen = "",
    clipboardWatchPrimed = false,
    clipboardWatchRecentAdded = {},
  } = await store.get([
    "clipboardWatchSeen",
    "clipboardWatchPrimed",
    "clipboardWatchRecentAdded",
  ]);
  const decision = clipboardWatchDecision({
    primed: clipboardWatchPrimed === true,
    previous: clipboardWatchSeen,
    next: text,
    customPatterns: linkCatchingPatterns,
    recentAdded: clipboardWatchRecentAdded,
  });
  await store.set({
    clipboardWatchPrimed: decision.primed,
    clipboardWatchSeen: decision.seen,
    clipboardWatchRecentAdded: decision.recentAdded,
  });
  if (!decision.add) return;
  debug.log("[ART Background] Auto-adding copied clipboard link.");
  await addTorrentToClient(decision.seen);
}

function handleClipboardWatchSample(text) {
  clipboardWatchChain = clipboardWatchChain
    .then(() => applyClipboardWatchSample(text))
    .catch((error) => {
      debug.warn("[ART Background] Clipboard watch sample failed:", error);
    });
}

async function resetClipboardWatchBaseline() {
  try {
    await clipboardWatchStore().set({
      clipboardWatchPrimed: false,
      clipboardWatchSeen: "",
      clipboardWatchRecentAdded: {},
    });
  } catch (error) {
    debug.warn("[ART Background] Could not reset clipboard watch baseline:", error);
  }
}

async function getClipboardText() {
  // activeTab is granted when the user runs quick_add_clipboard (keyboard shortcut).
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  } catch (error) {
    debug.warn("[ART Background] Could not resolve active tab for clipboard:", error);
    return "";
  }
  if (!tab?.id) {
    return "";
  }
  if (tab.url && !/^https?:\/\//i.test(tab.url)) {
    debug.log(
      "[ART Background] Clipboard shortcut skipped: active tab is not a normal web page:",
      tab.url
    );
    return "";
  }
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async () => {
        try {
          return await navigator.clipboard.readText();
        } catch {
          return "";
        }
      },
    });
    return String(result ?? "").trim();
  } catch (error) {
    debug.warn("[ART Background] Clipboard read failed:", error);
    return "";
  }
}

async function updateGlobalBadge() {
  const {
    badgeMode = "links",
    badgeShowServerHealth = true,
    activeServerId,
    servers = [],
  } = await chrome.storage.local.get([
    "badgeMode",
    "badgeShowServerHealth",
    "activeServerId",
    "servers",
  ]);
  const activeServer = servers.find((s) => s.id === activeServerId);
  let text = "";
  if (badgeMode === "speed") {
    const speed = Number(activeServer?.downloadSpeed || 0);
    text = speed > 0 ? `${Math.round(speed / 1024)}K` : "";
  } else if (badgeMode === "active_count") {
    const count = Number(activeServer?.activeTorrentsCount || 0);
    text = count > 0 ? String(count) : "";
  }
  await chrome.action.setBadgeText({ text });
  let color = "#4CAF50";
  if (badgeShowServerHealth && activeServer) {
    color = activeServer.status === "online" ? "#16a34a" : "#dc2626";
  }
  await chrome.action.setBadgeBackgroundColor({ color });
}

function parseRssItems(xmlText) {
  const items = [];
  const itemMatches = xmlText.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const itemText of itemMatches) {
    const titleMatch = itemText.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = itemText.match(/<link>([\s\S]*?)<\/link>/i);
    const enclosureMatch = itemText.match(/<enclosure[^>]*url=["']([^"']+)["']/i);
    const guidMatch = itemText.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i);
    const title = titleMatch ? titleMatch[1].trim() : "";
    const link = enclosureMatch ? enclosureMatch[1].trim() : (linkMatch ? linkMatch[1].trim() : "");
    const guid = guidMatch ? guidMatch[1].trim() : link || title;
    if (link) {
      items.push({ title, link, guid });
    }
  }
  return items;
}

async function processRssFeeds() {
  const {
    rssFeeds = [],
    rssSeenItems = {},
    rssAutoAddEnabled = false,
    activeServerId,
    servers = [],
  } = await chrome.storage.local.get([
    "rssFeeds",
    "rssSeenItems",
    "rssAutoAddEnabled",
    "activeServerId",
    "servers",
  ]);
  if (!rssAutoAddEnabled || !rssFeeds.length) {
    return;
  }
  const server = servers.find((s) => s.id === activeServerId);
  if (!server && !rssFeeds.some((feed) => feed?.serverId)) {
    return;
  }
  const seen = { ...rssSeenItems };
  for (const feed of rssFeeds) {
    if (!feed?.url) continue;
    try {
      const response = await fetch(feed.url, { credentials: "omit" });
      if (!response.ok) continue;
      const xmlText = await response.text();
      const items = parseRssItems(xmlText);
      const regex = feed.pattern ? new RegExp(feed.pattern, "i") : null;
      const feedId = feed.id || feed.url;
      for (const item of items) {
        const key = `${feedId}:${item.guid}`;
        if (seen[key]) continue;
        seen[key] = Date.now();
        if (regex && !regex.test(`${item.title} ${item.link}`)) {
          continue;
        }
        const feedServer = feed.serverId
          ? servers.find((s) => s.id === feed.serverId)
          : server;
        if (!feedServer) continue;
        await addTorrentToClient(item.link, feedServer);
      }
    } catch (error) {
      debug.warn("[ART Background] RSS processing error:", error);
    }
  }
  await chrome.storage.local.set({ rssSeenItems: seen });
}

function normalizeQbitActionError(message) {
  return {
    success: false,
    error: { userMessage: message || "qBittorrent request failed." },
  };
}

async function hasHostPermissionForServerUrl(url) {
  try {
    const origin = `${new URL(url).origin}/`;
    return await chrome.permissions.contains({ origins: [origin] });
  } catch {
    return false;
  }
}

async function runQbitServerAction(serverId, fn) {
  const { servers = [] } = await chrome.storage.local.get("servers");
  const server = servers.find((s) => s.id === serverId);
  if (!server || server.clientType !== "qbittorrent") {
    return normalizeQbitActionError("qBittorrent server not found.");
  }
  const api = await getClientApi("qbittorrent");
  if (!api) {
    return normalizeQbitActionError("qBittorrent handler unavailable.");
  }
  try {
    return await fn(api, server);
  } catch (e) {
    return normalizeQbitActionError(e.message || String(e));
  }
}

async function searchTorrents(query, limit = 20, options = {}) {
  const {
    searchProvider = "none",
    searchApiUrl = "",
    searchApiKey = "",
    qbitSearchPlugins = "enabled",
    qbitSearchCategory = "all",
    activeServerId = "",
    servers = [],
  } = await chrome.storage.local.get([
    "searchProvider",
    "searchApiUrl",
    "searchApiKey",
    "qbitSearchPlugins",
    "qbitSearchCategory",
    "activeServerId",
    "servers",
  ]);
  if (searchProvider === "none") {
    return { success: false, error: "Search provider is not configured." };
  }
  try {
    if (searchProvider === "qbittorrent") {
      const serverId = options.serverId || activeServerId;
      const server = (servers || []).find((s) => s.id === serverId);
      if (!server || server.clientType !== "qbittorrent") {
        return {
          success: false,
          error: {
            userMessage:
              "Select an active qBittorrent server in the popup, or test search from a qBittorrent profile in Options.",
          },
        };
      }
      if (!(await hasHostPermissionForServerUrl(server.url))) {
        return {
          success: false,
          error: {
            userMessage:
              "Host permission not granted for this qBittorrent URL. Open Options, save the server profile, and allow access when prompted.",
          },
        };
      }
      const api = await getClientApi("qbittorrent");
      if (!api || typeof api.searchTorrentsQbit !== "function") {
        return { success: false, error: "qBittorrent search is unavailable." };
      }
      return api.searchTorrentsQbit(server, {
        pattern: query,
        limit,
        plugins: options.plugins || qbitSearchPlugins || "enabled",
        category: options.category || qbitSearchCategory || "all",
      });
    }
    if (!searchApiUrl) {
      return { success: false, error: "Search API URL is not configured." };
    }
    if (searchProvider === "jackett") {
      const params = new URLSearchParams({
        apikey: searchApiKey || "",
        Query: query,
        Category: "2000",
      });
      const endpoint = `${searchApiUrl.replace(/\/$/, "")}/api/v2.0/indexers/all/results?${params.toString()}`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error(`Search failed: ${response.status}`);
      const data = await response.json();
      const results = (data.Results || []).slice(0, limit).map((result) => ({
        title: result.Title || "Unknown",
        link: result.MagnetUri || result.Link || "",
        seeders: result.Seeders ?? null,
        size: result.Size ?? null,
      })).filter((r) => r.link);
      return { success: true, results };
    }
    if (searchProvider === "prowlarr") {
      const params = new URLSearchParams({ query, type: "search", limit: String(limit) });
      const endpoint = `${searchApiUrl.replace(/\/$/, "")}/api/v1/search?${params.toString()}`;
      const response = await fetch(endpoint, {
        headers: searchApiKey ? { "X-Api-Key": searchApiKey } : {},
      });
      if (!response.ok) throw new Error(`Search failed: ${response.status}`);
      const data = await response.json();
      const results = (data || []).slice(0, limit).map((result) => ({
        title: result.title || "Unknown",
        link: result.magnetUrl || result.downloadUrl || "",
        seeders: result.seeders ?? null,
        size: result.size ?? null,
      })).filter((r) => r.link);
      return { success: true, results };
    }
    return { success: false, error: "Unsupported search provider." };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "quick_add_clipboard") {
    const clipboardText = await getClipboardText();
    if (
      clipboardText.startsWith("magnet:") ||
      /^https?:\/\//i.test(clipboardText)
    ) {
      await addTorrentToClient(clipboardText);
    } else {
      await updateActionHistory("Clipboard does not contain a supported torrent link.");
    }
  } else if (command === "toggle_link_catching") {
    const { catchfrompage = false } = await chrome.storage.local.get("catchfrompage");
    const nextEnabled = !catchfrompage;
    if (nextEnabled) {
      const granted = await ensureLinkCatchingHostPermissions();
      if (!granted) {
        await updateActionHistory(
          "Link catching needs site access. Open Options and enable on-page link catching to approve the permission prompt."
        );
        return;
      }
    }
    await chrome.storage.local.set({ catchfrompage: nextEnabled });
    await updateActionHistory(
      `Link catching ${nextEnabled ? "enabled" : "disabled"} via keyboard shortcut. Refresh other open tabs if needed.`
    );
  }
});

chrome.action.onClicked.addListener((tab) => {
  chrome.windows.create({
    url: "add/add.html",
    type: "popup",
    width: 400,
    height: 200,
  });
});

async function resolveContextMenuTarget(info, tab) {
  if (info.linkUrl) return { url: info.linkUrl, error: "" };
  const selected = selectionToTorrentUrl(info.selectionText);
  if (selected) return { url: selected, error: "" };
  if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
    return { url: "", error: "" };
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["context_target.js"],
    });
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async () => {
        if (typeof globalThis.__artResolveContextClick !== "function") {
          return { url: "", error: "" };
        }
        return await globalThis.__artResolveContextClick();
      },
    });
    return injected?.result || { url: "", error: "" };
  } catch (error) {
    debug.warn("[ART Background] Context target resolve failed:", error);
    return { url: "", error: "" };
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const menuItemId = String(info.menuItemId);
  const target = await resolveContextMenuTarget(info, tab);
  const linkUrl = target.url;

  if (!linkUrl) {
    const message =
      target.error ||
      "No torrent link was found under the cursor. Right-click a torrent link or the row's download button.";
    updateActionHistory(message);
    createExtensionNotification(`context-target-${Date.now()}`, {
      type: "basic",
      iconUrl: "icons/icon-48x48.png",
      title: "Add Remote Torrent",
      message: message.substring(0, 150),
    });
    return;
  }

  let serverId;
  let downloadDir = null;

  if (menuItemId.includes("|")) {
    [serverId, downloadDir] = menuItemId.split("|");
  } else if (menuItemId.startsWith("server_")) {
    serverId = menuItemId.replace("server_", "");
  } else if (menuItemId === "addTorrentParent") {
    const activeServer = await getActiveServerSettings();
    if (activeServer) {
      serverId = activeServer.id;
    }
  } else {
    return; // Not a menu item we handle
  }

  if (!serverId) {
    debug.error("Could not determine a server ID from the context menu click.");
    return;
  }

  const { servers } = await chrome.storage.local.get("servers");
  const selectedServer = (servers || []).find((s) => s.id === serverId);

  if (!selectedServer) {
    debug.error(`Server not found for ID: ${serverId}`);
    return;
  }

  debug.log(
    `[ART Background] Context menu clicked. Server: ${
      selectedServer.name
    }, Directory: ${downloadDir || "Default"}`
  );

  const { advancedAddDialog } = await chrome.storage.local.get(
    "advancedAddDialog"
  );
  const showAdvancedDialog = ["always", "manual"].includes(advancedAddDialog);

  if (showAdvancedDialog) {
    popAdvancedDialog(linkUrl, selectedServer);
  } else {
    const labelDirectoryMap = parseLabelDirectoryMap(
      selectedServer.labelDirectoryMap
    );
    const inferredCategory = findUniqueCategoryForDirectory(
      labelDirectoryMap,
      downloadDir
    );

    if (inferredCategory) {
      debug.log(
        "[ART Background] Inferred a unique category for the selected context-menu directory."
      );
    } else if (downloadDir) {
      const normalizedDownloadDir = downloadDir.trim();
      const matchingDirectoryCount = Object.values(labelDirectoryMap).filter(
        (directory) =>
          typeof directory === "string" &&
          directory.trim() === normalizedDownloadDir
      ).length;

      if (matchingDirectoryCount > 1) {
        debug.log(
          "[ART Background] Multiple categories map to the selected context-menu directory; category inference skipped."
        );
      }
    }

    addTorrentToClient(
      linkUrl,
      selectedServer,
      null,
      inferredCategory,
      null,
      info.pageUrl,
      tab?.id ?? null,
      downloadDir
    );
  }
});
