/**
 * Removes the JSON-LD scripts, which toMarkdown otherwise appends to the
 * Markdown as a code block. `html` must be UTF-8 when it is bytes.
 */
export async function removeJsonLd(
  html: ArrayBuffer | string,
): Promise<ArrayBuffer> {
  return new HTMLRewriter()
    .on("script[type]", {
      element(element) {
        const type = element.getAttribute("type") ?? "";
        if (/^\s*application\/ld\+json\s*(?:;|$)/i.test(type)) element.remove();
      },
    })
    .transform(
      new Response(html, {
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    )
    .arrayBuffer();
}
