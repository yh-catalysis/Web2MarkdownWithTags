import { resolveAttribute } from "./url-utils.js";

export interface PageLink {
  /** Absolute URL. */
  url: string;
  /** Whether the page declares it with `rel="next"`. */
  relNext: boolean;
}

/**
 * Collects the links in a page, resolved against `pageUrl` or its `<base>`.
 * `html` must be UTF-8 when it is bytes.
 */
export async function collectLinks(
  html: ArrayBuffer | string,
  pageUrl: string,
): Promise<PageLink[]> {
  let baseUrl = pageUrl;
  const links: PageLink[] = [];

  const rewriter = new HTMLRewriter()
    .on("base[href]", {
      element(element) {
        baseUrl = resolveAttribute(element.getAttribute("href"), pageUrl) ?? pageUrl;
      },
    })
    .on("a[href], link[href]", {
      element(element) {
        const relNext = /(?:^|\s)next(?:\s|$)/i.test(
          element.getAttribute("rel") ?? "",
        );
        if (element.tagName === "link" && !relNext) return;
        const url = resolveAttribute(element.getAttribute("href"), baseUrl);
        if (url) links.push({ url, relNext });
      },
    });

  // The handlers only run while the transformed body is being read.
  await rewriter
    .transform(
      new Response(html, {
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    )
    .arrayBuffer();

  return links;
}
