import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestHarness } from "wrangler";
import type { TextCounts } from "../count-text.js";

// HTMLRewriter exists only in the Workers runtime, so this runs in workerd.
const server = createTestHarness({
  workers: [
    {
      configPath: new URL("./fixtures/count-text/wrangler.toml", import.meta.url),
    },
  ],
});

beforeAll(async () => {
  await server.listen();
}, 30_000);

afterAll(async () => {
  await server.close();
});

async function count(
  body: string | Uint8Array<ArrayBuffer>,
  contentType = "text/html; charset=utf-8",
): Promise<TextCounts> {
  const res = await server.fetch("/", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
  expect(res.status).toBe(200);
  return (await res.json()) as TextCounts;
}

describe("countText", () => {
  it("counts nested elements in each of their ancestors", async () => {
    expect(
      await count(
        "<body><div>12</div><main>345<article><p>6 7\n8</p></article></main></body>",
      ),
    ).toEqual({
      page: 8,
      article: { elements: 1, textLength: 3 },
      main: { elements: 1, textLength: 6 },
    });
  });

  it("adds up every matching element", async () => {
    const counts = await count(
      '<article>12</article><article>345</article><div role="main">6</div>',
    );
    expect(counts.article).toEqual({ elements: 2, textLength: 5 });
    expect(counts.main).toEqual({ elements: 1, textLength: 1 });
  });

  it("ignores links, scripts, styles, templates and the title", async () => {
    expect(
      await count(
        "<head><title>title</title><style>p{}</style></head><body><article>12" +
          '<a href="/">link <b>bold</b></a><script>let a;</script>' +
          "<noscript>none</noscript><template>tpl</template>3</article></body>",
      ),
    ).toEqual({
      page: 3,
      article: { elements: 1, textLength: 3 },
      main: { elements: 0, textLength: 0 },
    });
  });

  it("does not let an unclosed link hide the text after its parent", async () => {
    const counts = await count("<article><p><a>link</p><p>123</p></article>");
    expect(counts.article.textLength).toBe(3);
  });

  it("decodes the body with the charset of the content type", async () => {
    const hiragana = [0x82, 0xa0, 0x82, 0xa2, 0x82, 0xa4];
    const encoder = new TextEncoder();
    const body = new Uint8Array([
      ...encoder.encode("<article>"),
      ...hiragana,
      ...encoder.encode("</article>"),
    ]);
    const counts = await count(body, "text/html; charset=shift_jis");
    expect(counts.article.textLength).toBe(3);
  });
});
