import { afterEach, describe, expect, it, vi } from "vitest";
import { convertToMarkdown } from "../convert-to-markdown.js";
import type { Env } from "../../lib/env.js";

const SHIFT_JIS_A = new Uint8Array([0x82, 0xa0]);

afterEach(() => {
  vi.unstubAllGlobals();
});

async function convertedBytes(contentType: string): Promise<number[]> {
  const toMarkdown = vi
    .fn()
    .mockResolvedValue([{ format: "markdown", data: "# hi" }]);
  const run = vi.fn().mockResolvedValue({ response: "React" });
  const env = { AI: { toMarkdown, run } } as unknown as Env;
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(SHIFT_JIS_A, { headers: { "content-type": contentType } }),
    ),
  );
  await convertToMarkdown(env, { url: "https://example.com/file" });
  const { blob } = toMarkdown.mock.calls[0][0][0] as { blob: Blob };
  return [...new Uint8Array(await blob.arrayBuffer())];
}

describe("convertToMarkdown charset", () => {
  it("converts HTML to UTF-8", async () => {
    expect(await convertedBytes("text/html; charset=shift_jis")).toEqual([
      ...new TextEncoder().encode("あ"),
    ]);
  });

  it("leaves other formats as they are", async () => {
    expect(await convertedBytes("text/csv; charset=shift_jis")).toEqual([
      ...SHIFT_JIS_A,
    ]);
  });
});
