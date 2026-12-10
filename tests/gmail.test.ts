import { describe, expect, it } from "vitest";
import { normalizeGmailUrl } from "../shared/gmail.js";

describe("normalizeGmailUrl", () => {
  it("moves the email from the path to authuser", () => {
    expect(normalizeGmailUrl("https://mail.google.com/mail/u/carl@littlecampus.ca/#all/1a2095b3646d63ad")).toBe(
      "https://mail.google.com/mail/?authuser=carl%40littlecampus.ca#all/1a2095b3646d63ad",
    );
  });

  it("url-encodes emails with + and . characters", () => {
    expect(normalizeGmailUrl("https://mail.google.com/mail/u/first.last+bills@example.co.uk/#inbox/abc")).toBe(
      "https://mail.google.com/mail/?authuser=first.last%2Bbills%40example.co.uk#inbox/abc",
    );
    expect(normalizeGmailUrl("https://mail.google.com/mail/u/a.b%40example.com/#all/1")).toBe(
      "https://mail.google.com/mail/?authuser=a.b%40example.com#all/1",
    );
  });

  it("keeps the hash exactly as it was", () => {
    const base = "https://mail.google.com/mail/?authuser=me%40example.com";
    for (const hash of [
      "#all/1a2095b3646d63ad",
      "#inbox",
      "#inbox/FMfcgzQXJWDsKmlBtQ",
      "#search/from%3Aramp+invoice/1a2095b3646d63ad",
      "#drafts?compose=CllgCJZbQwWnVd",
    ]) {
      expect(normalizeGmailUrl(`https://mail.google.com/mail/u/me@example.com/${hash}`)).toBe(`${base}${hash}`);
    }
  });

  it("leaves numeric /mail/u/<n>/ links alone", () => {
    for (const url of [
      "https://mail.google.com/mail/u/0/#all/1a2375b1f5cd1322",
      "https://mail.google.com/mail/u/2/#inbox",
    ]) {
      expect(normalizeGmailUrl(url)).toBe(url);
    }
  });

  it("leaves non-Gmail URLs alone", () => {
    for (const url of [
      "https://app.ramp.com/bills/abc123",
      "https://example.com/mail/u/me@example.com/#all/1",
      "https://calendar.google.com/calendar/u/me@example.com/r",
      "https://mail.google.com/mail/?authuser=me%40example.com#all/1",
      "not a url",
    ]) {
      expect(normalizeGmailUrl(url)).toBe(url);
    }
  });

  it("is idempotent", () => {
    const once = normalizeGmailUrl("https://mail.google.com/mail/u/first.last+x@example.com/#drafts?compose=abc");
    expect(normalizeGmailUrl(once)).toBe(once);
  });
});
