import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestHarness } from "wrangler";
import type { PageLink } from "../page-links.js";

// HTMLRewriter exists only in the Workers runtime, so this runs in workerd.
const server = createTestHarness({
  workers: [
    {
      configPath: new URL("./fixtures/page-links/wrangler.toml", import.meta.url),
    },
  ],
});

beforeAll(async () => {
  await server.listen();
}, 30_000);

afterAll(async () => {
  await server.close();
});

async function links(html: string): Promise<PageLink[]> {
  const res = await server.fetch("/", { method: "POST", body: html });
  expect(res.status).toBe(200);
  return (await res.json()) as PageLink[];
}

describe("collectLinks", () => {
  it("resolves links and decodes &amp;", async () => {
    expect(
      await links('<a href="story_2.html">2</a><a href="?a=1&amp;page=2">2</a>'),
    ).toEqual([
      { url: "https://example.com/news/story_2.html", relNext: false },
      { url: "https://example.com/news/story.html?a=1&page=2", relNext: false },
    ]);
  });

  it("reads rel=next from <link> and <a>, and skips other <link> elements", async () => {
    expect(
      await links(
        '<link rel="canonical" href="/c"><link rel="next" href="/n">' +
          '<a rel="nofollow next" href="/m">next</a>',
      ),
    ).toEqual([
      { url: "https://example.com/n", relNext: true },
      { url: "https://example.com/m", relNext: true },
    ]);
  });

  it("resolves against <base> and skips links it cannot parse", async () => {
    expect(
      await links('<base href="/top/"><a href="2">2</a><a href="http://[">x</a>'),
    ).toEqual([{ url: "https://example.com/top/2", relNext: false }]);
  });
});
