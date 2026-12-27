import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestHarness } from "wrangler";

// HTMLRewriter exists only in the Workers runtime, so this runs in workerd.
const server = createTestHarness({
  workers: [
    {
      configPath: new URL(
        "./fixtures/remove-json-ld/wrangler.toml",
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

async function remove(html: string): Promise<string> {
  const res = await server.fetch("/", { method: "POST", body: html });
  expect(res.status).toBe(200);
  return res.text();
}

describe("removeJsonLd", () => {
  it.each([
    '<script type="application/ld+json">{"a":"<p>"}</script>',
    '<SCRIPT id="x" type=" Application/LD+JSON ; charset=utf-8">\n{}\n</SCRIPT>',
  ])("removes the script and its contents: %s", async (script) => {
    expect(await remove(`<head>${script}</head><p>a</p>${script}<p>b</p>`)).toBe(
      "<head></head><p>a</p><p>b</p>",
    );
  });

  // decodeHtml() leaves the original <meta charset> in the UTF-8 HTML.
  it("keeps everything else as it is, whatever charset <meta> declares", async () => {
    const html =
      '<meta charset="shift_jis"><script>x</script>' +
      '<script type="application/json">{}</script>' +
      "<pre>&lt;script type=\"application/ld+json\"&gt; 日本語 &amp; 😀</pre>";
    expect(await remove(html)).toBe(html);
  });
});
