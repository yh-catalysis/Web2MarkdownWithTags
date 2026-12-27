import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestHarness } from "wrangler";

// HTMLRewriter exists only in the Workers runtime, so this runs in workerd.
const server = createTestHarness({
  workers: [
    {
      configPath: new URL(
        "./fixtures/absolute-links/wrangler.toml",
        import.meta.url,
      ),
    },
  ],
});

beforeAll(async () => {
  await server.listen();
}, 30_000);

afterAll(async () => {
  await server.close();
});

async function convert(html: string): Promise<string> {
  const res = await server.fetch("/", { method: "POST", body: html });
  expect(res.status).toBe(200);
  return res.text();
}

describe("makeLinksAbsolute", () => {
  it.each([
    ["/b", "https://example.com/b"],
    ["b.html", "https://example.com/news/b.html"],
    ["?page=2", "https://example.com/news/a.html?page=2"],
    ["//cdn.example.com/b", "https://cdn.example.com/b"],
    ["/b?p=1&amp;copy=2", "https://example.com/b?p=1&amp;copy=2"],
    ["/b?p=1&copy=2", "https://example.com/b?p=1&amp;copy=2"],
  ])("resolves %s", async (from, to) => {
    expect(await convert(`<a href="${from}">t</a><img src="${from}">`)).toBe(
      `<a href="${to}">t</a><img src="${to}">`,
    );
  });

  it.each([
    '<a href="#s">t</a>',
    '<a href="https://example.org/?a=1&b=日本">t</a>',
    '<a href="mailto:a@example.com">t</a>',
    '<img src="data:image/png;base64,AA==">',
    '<a href="">t</a><a href="http://[">t</a>',
    '<code>&lt;a href="/b"&gt;</code><pre>&lt;img src="c.png"&gt; 日本語 😀</pre>',
    '<meta charset="shift_jis"><p>日本語</p>',
  ])("keeps %s", async (html) => {
    expect(await convert(html)).toBe(html);
  });

  it("resolves against the first <base> and removes it", async () => {
    expect(
      await convert('<base href="/top/"><base href="/other/"><a href="b">t</a>'),
    ).toBe('<a href="https://example.com/top/b">t</a>');
  });
});
