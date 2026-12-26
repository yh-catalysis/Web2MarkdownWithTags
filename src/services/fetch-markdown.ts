import type { Env } from "../lib/env.js";
import { USER_AGENT, FETCH_TIMEOUT } from "../lib/constants.js";
import { validateUrl } from "../lib/validate-url.js";
import { safeHostname } from "../lib/url-utils.js";
import { readBodyWithLimit } from "../lib/fetch-utils.js";
import { decodeHtml } from "../lib/decode-html.js";
import { convertPage, applyTruncation, enrichWithTags } from "./shared.js";
import type { FetchMarkdownInput, ServiceResult } from "./types.js";

export async function fetchMarkdown(
  env: Env,
  input: FetchMarkdownInput,
): Promise<ServiceResult> {
  try {
    validateUrl(input.url);

    const fetchHeaders: Record<string, string> = {
      "User-Agent": USER_AGENT,
      ...input.headers,
    };

    const pageResponse = await fetch(input.url, {
      headers: fetchHeaders,
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });

    if (!pageResponse.ok) {
      return {
        ok: false,
        error: `Failed to fetch ${input.url}: HTTP ${pageResponse.status} ${pageResponse.statusText}`,
        statusCode: 502,
      };
    }

    const htmlBytes = await readBodyWithLimit(pageResponse);

    const hostname = safeHostname(input.url);

    const result = await convertPage(
      env,
      {
        fileName: `${hostname ?? "page"}.html`,
        html: decodeHtml(htmlBytes, pageResponse.headers.get("content-type")),
        hostname,
      },
      input,
    );
    if (!result.ok) return result;

    const enriched = await enrichWithTags(env, result);
    return applyTruncation(enriched, input.maxLength);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
