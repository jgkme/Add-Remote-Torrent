import { describe, expect, test } from "bun:test";
import {
  clipboardWatchDecision,
  isAutoAddableTorrentLink,
  isSupportedClipboardLink,
} from "../js/clipboardText.js";

describe("isSupportedClipboardLink", () => {
  test("accepts magnet and http(s) links", () => {
    expect(isSupportedClipboardLink("magnet:?xt=urn:btih:abc")).toBe(true);
    expect(isSupportedClipboardLink("  https://example/a.torrent  ")).toBe(true);
    expect(isSupportedClipboardLink("http://127.0.0.1/a.torrent")).toBe(true);
  });

  test("rejects empty and plain text", () => {
    expect(isSupportedClipboardLink("")).toBe(false);
    expect(isSupportedClipboardLink("hello")).toBe(false);
  });
});

describe("isAutoAddableTorrentLink", () => {
  test("accepts magnet links and .torrent URLs", () => {
    expect(isAutoAddableTorrentLink("magnet:?xt=urn:btih:0123456789abcdef")).toBe(true);
    expect(isAutoAddableTorrentLink("  https://tracker.example/files/ubuntu.torrent  ")).toBe(true);
    expect(isAutoAddableTorrentLink("https://tracker.example/dl/file.torrent?passkey=xyz")).toBe(true);
    expect(isAutoAddableTorrentLink("https://tracker.example/get?file=ubuntu.torrent")).toBe(true);
    expect(isAutoAddableTorrentLink("https://tracker.example/torrents.php?action=download&id=42")).toBe(true);
    expect(isAutoAddableTorrentLink("https://tracker.example/download_torrent?id=99")).toBe(true);
    expect(isAutoAddableTorrentLink("https://api.m-team.io/api/rss/dlv2?sign=abc")).toBe(true);
  });

  test("rejects regular web URLs such as YouTube and Google searches", () => {
    expect(isAutoAddableTorrentLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(false);
    expect(isAutoAddableTorrentLink("https://www.google.com/search?q=qbittorrent")).toBe(false);
    expect(isAutoAddableTorrentLink("https://www.google.com/search?q=ubuntu.torrent")).toBe(false);
    expect(isAutoAddableTorrentLink("https://github.com/jgkme/Add-Remote-Torrent")).toBe(false);
    expect(isAutoAddableTorrentLink("magnet:")).toBe(false);
    expect(isAutoAddableTorrentLink("magnet:?xt=1\nsecond line")).toBe(false);
    expect(isAutoAddableTorrentLink("https://tracker.example/a.torrent extra text")).toBe(false);
  });

  test("honors custom link-catching patterns while ignoring loose default-1 on search URLs", () => {
    const patterns = [
      { id: "default-1", pattern: "([\\\\\\]\\\\[]|\\b|\\.)\\.torrent\\b([^\\-]|$$)" },
      { id: "custom-1", pattern: "mytracker\\.org/get/\\d+" },
    ];
    expect(isAutoAddableTorrentLink("https://mytracker.org/get/12345", patterns)).toBe(true);
    expect(isAutoAddableTorrentLink("https://www.google.com/search?q=ubuntu.torrent", patterns)).toBe(false);
  });
});

describe("clipboardWatchDecision", () => {
  test("remembers the first sample without adding it", () => {
    expect(
      clipboardWatchDecision({
        primed: false,
        previous: "",
        next: "magnet:?xt=urn:btih:abc",
        now: 1000,
      })
    ).toEqual({
      primed: true,
      seen: "magnet:?xt=urn:btih:abc",
      add: false,
      recentAdded: {},
    });
  });

  test("adds when the clipboard changes to a torrent or magnet link", () => {
    const res = clipboardWatchDecision({
      primed: true,
      previous: "hello",
      next: "https://tracker.example/a.torrent",
      now: 1000,
    });
    expect(res.add).toBe(true);
    expect(res.recentAdded["https://tracker.example/a.torrent"]).toBe(1000);
  });

  test("ignores regular web URLs like YouTube or Google search", () => {
    expect(
      clipboardWatchDecision({
        primed: true,
        previous: "hello",
        next: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        now: 1000,
      }).add
    ).toBe(false);
    expect(
      clipboardWatchDecision({
        primed: true,
        previous: "hello",
        next: "https://www.google.com/search?q=test",
        now: 1000,
      }).add
    ).toBe(false);
  });

  test("does not add the same text again or plain text", () => {
    expect(
      clipboardWatchDecision({
        primed: true,
        previous: "magnet:?xt=1",
        next: "magnet:?xt=1",
        now: 1000,
      }).add
    ).toBe(false);
    expect(
      clipboardWatchDecision({
        primed: true,
        previous: "magnet:?xt=1",
        next: "notes",
        now: 1000,
      }).add
    ).toBe(false);
  });

  test("suppresses rapid duplicate adds of the same torrent URL within the dedupe window", () => {
    const url = "magnet:?xt=urn:btih:abc";
    const first = clipboardWatchDecision({
      primed: true,
      previous: "other",
      next: url,
      now: 1000,
    });
    expect(first.add).toBe(true);

    // Even if clipboard bounced to something else and back within 10s, do not re-add.
    const bounced = clipboardWatchDecision({
      primed: true,
      previous: "other",
      next: url,
      recentAdded: first.recentAdded,
      now: 5000,
    });
    expect(bounced.add).toBe(false);

    // Once the dedupe window has passed, copying the same link again is allowed.
    const later = clipboardWatchDecision({
      primed: true,
      previous: "other",
      next: url,
      recentAdded: first.recentAdded,
      now: 20_000,
    });
    expect(later.add).toBe(true);
  });
});

describe("legacy default pattern matching", () => {
  const legacy = "([\\\\\\]\\\\[]|\\b|\\.)\\.torrent\\b([^\\-]|$$)";

  test("ignores the loose default pattern migrated under another id", () => {
    const patterns = [{ id: "linkPattern-abc", pattern: legacy }];
    expect(isAutoAddableTorrentLink("https://www.google.com/search?q=ubuntu.torrent", patterns)).toBe(false);
    expect(isAutoAddableTorrentLink("https://tracker.example/a.torrent", patterns)).toBe(true);
  });

  test("honors a default-1 entry the user rewrote", () => {
    const patterns = [{ id: "default-1", pattern: "mytracker\\.org/get/\\d+" }];
    expect(isAutoAddableTorrentLink("https://mytracker.org/get/12345", patterns)).toBe(true);
  });
});
