import type { Env } from "../lib/env.js";
import { USER_AGENT, FETCH_TIMEOUT } from "../lib/constants.js";
import { validateUrl } from "../lib/validate-url.js";
import { safeHostname } from "../lib/url-utils.js";
import { readBodyWithLimit } from "../lib/fetch-utils.js";
import { decodeHtml } from "../lib/decode-html.js";
import { convertPage, applyTruncation, enrichWithTags } from "./shared.js";
import { appendNextPages } from "./multi-page.js";
import type { FetchMarkdownInput, ServiceResult } from "./types.js";

/** A fetched page. `url` is the one after redirects. */
export interface FetchedPage {
  url: string;
  html: ArrayBuffer | string;
}

export async function fetchMarkdown(
  env: Env,
  input: FetchMarkdownInput,
): Promise<ServiceResult> {
  try {
    const page = await fetchPage(input.url, input.headers, FETCH_TIMEOUT);
    if (!page.ok) return page;

    const convert = ({ url, html }: FetchedPage, cssSelector?: string) => {
      const hostname = safeHostname(url);
      return convertPage(
        env,
        { fileName: `${hostname ?? "page"}.html`, html, hostname },
        cssSelector ? { cssSelector, omitJsonLd: input.omitJsonLd } : input,
      );
    };

    // The hostname of the requested URL, as before `multiPage` was added.
    const first = await convert({ url: input.url, html: page.html });
    if (!first.ok) return first;

    const result = input.multiPage
      ? await appendNextPages(first, page, {
          fetchPage: (url, timeout) => fetchPage(url, input.headers, timeout),
          convert,
        })
      : first;

    const enriched = await enrichWithTags(env, result);
    return applyTruncation(enriched, input.maxLength);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function fetchPage(
  url: string,
  headers: Record<string, string> | undefined,
  timeout: number,
): Promise<
  | ({ ok: true } & FetchedPage)
  | { ok: false; error: string; statusCode: number }
> {
  validateUrl(url);

  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, ...headers },
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) {
    return {
      ok: false,
      error: `Failed to fetch ${url}: HTTP ${response.status} ${response.statusText}`,
      statusCode: 502,
    };
  }

  const bytes = await readBodyWithLimit(response);
  return {
    ok: true,
    url: response.url || url,
    html: decodeHtml(bytes, response.headers.get("content-type")),
  };
}
