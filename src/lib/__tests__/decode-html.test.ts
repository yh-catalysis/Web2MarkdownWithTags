import { describe, expect, it } from "vitest";
import { decodeHtml } from "../decode-html.js";

const SHIFT_JIS_A = [0x82, 0xa0];
const EUC_JP_A = [0xa4, 0xa2];

function bytes(...parts: (string | number[])[]): ArrayBuffer {
  return new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...new TextEncoder().encode(part)] : part,
    ),
  ).buffer;
}

describe("decodeHtml", () => {
  it.each([
    ["text/html; charset=Shift_JIS", SHIFT_JIS_A],
    ['text/html;charset="euc-jp"', EUC_JP_A],
  ])("uses the charset of the header %s", (contentType, a) => {
    expect(decodeHtml(bytes("<p>", a), contentType)).toBe("<p>あ");
  });

  it.each([
    '<meta charset="shift_jis">',
    "<META CHARSET=x-sjis>",
    '<meta http-equiv="Content-Type" content="text/html; charset=Shift_JIS" />',
  ])("uses the charset of %s", (meta) => {
    expect(decodeHtml(bytes(meta, SHIFT_JIS_A), "text/html")).toBe(`${meta}あ`);
    expect(decodeHtml(bytes(meta, SHIFT_JIS_A), null)).toBe(`${meta}あ`);
  });

  it("prefers the header to <meta>", () => {
    const html = bytes('<meta charset="shift_jis">', EUC_JP_A);
    expect(decodeHtml(html, "text/html; charset=euc-jp")).toMatch(/あ$/);
  });

  it("uses <meta> when the header has an unknown charset", () => {
    const html = bytes('<meta charset="euc-jp">', EUC_JP_A);
    expect(decodeHtml(html, "text/html; charset=none")).toMatch(/あ$/);
  });

  it("prefers a byte order mark to every declaration", () => {
    const utf16 = bytes([0xff, 0xfe, 0x42, 0x30]);
    expect(decodeHtml(utf16, "text/html; charset=shift_jis")).toBe("あ");
    const utf8 = bytes([0xef, 0xbb, 0xbf], "あ");
    expect(decodeHtml(utf8, "text/html; charset=shift_jis")).toBe(utf8);
  });

  it.each([
    ["the header says UTF-8", '<meta charset="shift_jis">あ', "text/html; charset=UTF-8"],
    ["<meta> says UTF-8", '<meta charset="utf-8">あ', "text/html"],
    ["nothing is declared", "<p>あ", "text/html"],
    ["every charset is unknown", '<meta charset="nope">あ', "text/html; charset=none"],
    ["<meta> says UTF-16, which it cannot be", '<meta charset="utf-16">あ', "text/html"],
  ])("returns the same bytes when %s", (_name, html, contentType) => {
    const input = bytes(html);
    expect(decodeHtml(input, contentType)).toBe(input);
  });
});
