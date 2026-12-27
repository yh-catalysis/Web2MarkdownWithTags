import { describe, expect, it } from "vitest";
import { countText } from "../count-text.js";
import { decodeHtml } from "../decode-html.js";

function count(body: string | Uint8Array, contentType = "text/html; charset=utf-8") {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return countText(decodeHtml(bytes.slice().buffer, contentType));
}

describe("countText", () => {
  it("counts nested elements in each of their ancestors", () => {
    expect(
      count(
        "<body><div>12</div><main>345<article><p>6 7\n8</p></article></main></body>",
      ),
    ).toEqual({
      page: 8,
      article: { elements: 1, textLength: 3 },
      main: { elements: 1, textLength: 6 },
    });
  });

  it("adds up every matching element", () => {
    const counts = count(
      '<article>12</article><article>345</article><div role="main">6</div>',
    );
    expect(counts.article).toEqual({ elements: 2, textLength: 5 });
    expect(counts.main).toEqual({ elements: 1, textLength: 1 });
  });

  it("ignores links, scripts, styles, templates and the title", () => {
    expect(
      count(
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

  it("does not let an unclosed link hide the text after its parent", () => {
    const counts = count("<article><p><a>link</p><p>123</p></article>");
    expect(counts.article.textLength).toBe(3);
  });

  it.each([
    ["a comment", "<!-- <article> 1 > 2 -->"],
    ["a doctype", "<!DOCTYPE html>"],
    ["quoted attributes", `<div title="a > b" data-x='<main>'></div>`],
    ["a script with tags in it", "<script>x = '<article></a>' > 1</script >"],
    ["an end tag without a start tag", "</main></p>"],
    ["void elements", '<br><img alt="x">'],
  ])("skips %s", (_name, html) => {
    expect(count(`<article>12${html}3</article>`)).toEqual({
      page: 3,
      article: { elements: 1, textLength: 3 },
      main: { elements: 0, textLength: 0 },
    });
  });

  it("counts a < that starts no tag, and the tags in a <textarea>, as text", () => {
    expect(count("1 < 2<textarea><b></textarea>").page).toBe(6);
  });

  it.each(["<article>12", "<article>12<div class", '<article>12<div class="'])(
    "reads a page that ends early: %s",
    (html) => {
      expect(count(html).article).toEqual({ elements: 1, textLength: 2 });
    },
  );

  it.each([
    ["shift_jis", [0x82, 0xa0, 0x82, 0xa2, 0x82, 0xa4]],
    ["euc-jp", [0xa4, 0xa2, 0xa4, 0xa4, 0xa4, 0xa6]],
    ["iso-2022-jp", [0x1b, 0x24, 0x42, 0x24, 0x22, 0x24, 0x24, 0x24, 0x26, 0x1b, 0x28, 0x42]],
  ])("counts %s text decoded by decodeHtml", (charset, hiragana) => {
    const encoder = new TextEncoder();
    const body = new Uint8Array([
      ...encoder.encode("<article>"),
      ...hiragana,
      ...encoder.encode("</article>"),
    ]);
    const counts = count(body, `text/html; charset=${charset}`);
    expect(counts.article.textLength).toBe(3);
  });
});
