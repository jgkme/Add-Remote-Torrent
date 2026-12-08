import { afterEach, describe, expect, test } from "bun:test";
import {
  originPatternFromUrl,
  hostMatchPatternFromUrl,
  hasHostPermissionForUrl,
  requestHostPermissionForUrl,
  hostPermissionStatusLabel,
  mapServerHostPermissions,
  grantedOriginsToContentScriptMatches,
} from "../js/hostPermissions.js";

const originalChrome = globalThis.chrome;
afterEach(() => {
  globalThis.chrome = originalChrome;
});

describe("originPatternFromUrl", () => {
  test("returns origin with trailing slash", () => {
    expect(originPatternFromUrl("https://box.example/rutorrent/")).toBe(
      "https://box.example/"
    );
  });

  test("returns null for invalid urls", () => {
    expect(originPatternFromUrl("")).toBeNull();
    expect(originPatternFromUrl("not-a-url")).toBeNull();
  });
});

describe("hostMatchPatternFromUrl", () => {
  test("returns canonical origin wildcard match pattern", () => {
    expect(hostMatchPatternFromUrl("https://box.example/qbittorrent/")).toBe(
      "https://box.example/*"
    );
    expect(hostMatchPatternFromUrl("http://192.168.1.5:8080/api")).toBe(
      "http://192.168.1.5:8080/*"
    );
  });

  test("returns null for invalid urls", () => {
    expect(hostMatchPatternFromUrl("bad-url")).toBeNull();
  });
});

describe("requestHostPermissionForUrl", () => {
  test("requests canonical origin/* match pattern", async () => {
    const requested = [];
    globalThis.chrome = {
      permissions: {
        request: async (req) => {
          requested.push(req);
          return true;
        },
        contains: async () => false,
      },
    };
    const granted = await requestHostPermissionForUrl(
      "https://box.example/qbittorrent"
    );
    expect(granted).toBe(true);
    expect(requested).toEqual([{ origins: ["https://box.example/*"] }]);
  });

  test("falls back to contains() when permissions.request returns false despite manual grant", async () => {
    globalThis.chrome = {
      permissions: {
        request: async () => false,
        contains: async ({ origins }) =>
          origins.includes("https://box.example/*"),
      },
    };
    const granted = await requestHostPermissionForUrl(
      "https://box.example/qbittorrent"
    );
    expect(granted).toBe(true);
    expect(await hasHostPermissionForUrl("https://box.example/qbittorrent")).toBe(
      true
    );
  });
});

describe("hostPermissionStatusLabel", () => {
  test("labels granted and missing", () => {
    expect(hostPermissionStatusLabel(true)).toEqual({
      label: "Site access: granted",
      tone: "ok",
    });
    expect(hostPermissionStatusLabel(false).tone).toBe("missing");
  });
});

describe("mapServerHostPermissions", () => {
  test("maps empty list", async () => {
    expect(await mapServerHostPermissions([])).toEqual({});
  });
});

describe("grantedOriginsToContentScriptMatches", () => {
  test("uses http/https wildcards when all-sites is granted", () => {
    expect(
      grantedOriginsToContentScriptMatches(["http://*/*", "https://*/*"])
    ).toEqual(["http://*/*", "https://*/*"]);
    expect(grantedOriginsToContentScriptMatches(["<all_urls>"])).toEqual([
      "http://*/*",
      "https://*/*",
    ]);
  });

  test("maps Chrome specific-site grants to content-script match patterns", () => {
    expect(
      grantedOriginsToContentScriptMatches([
        "https://torrentleech.org/",
        "https://www.example.com/*",
      ])
    ).toEqual(["https://torrentleech.org/*", "https://www.example.com/*"]);
  });

  test("returns empty when no http(s) origins", () => {
    expect(grantedOriginsToContentScriptMatches(["chrome://extensions/"])).toEqual(
      []
    );
  });
});
