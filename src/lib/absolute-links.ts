import { resolveAttribute } from "./url-utils.js";

/**
 * Makes the relative links and images in a page absolute, against its `<base>`
 * or `pageUrl`. `html` must be UTF-8 when it is bytes.
 *
 * toMarkdown can do this itself, but it then also rewrites the `href="…"` in
 * code samples. It does so for a `<base>` too, which is why that is removed.
 */
export async function makeLinksAbsolute(
  html: ArrayBuffer | string,
  pageUrl: string,
): Promise<ArrayBuffer> {
  let baseUrl: string | undefined;

  const resolveIn = (name: string) => ({
    element(element: Element) {
      const value = element.getAttribute(name)?.trim();
      // Links within the page, and URLs with a scheme, need no base.
      if (!value || /^(?:#|[a-z][a-z\d+.-]*:)/i.test(value)) return;
      const url = resolveAttribute(value, baseUrl ?? pageUrl);
      if (url) element.setAttribute(name, url.replaceAll("&", "&amp;"));
    },
  });

  return new HTMLRewriter()
    .on("base[href]", {
      element(element) {
        baseUrl ??= resolveAttribute(element.getAttribute("href"), pageUrl);
        element.remove();
      },
    })
    .on("a[href]", resolveIn("href"))
    .on("img[src]", resolveIn("src"))
    .transform(
      new Response(html, {
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    )
    .arrayBuffer();
}
