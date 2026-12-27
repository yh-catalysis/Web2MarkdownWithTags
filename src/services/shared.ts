import type { Env } from "../lib/env.js";
import { makeLinksAbsolute } from "../lib/absolute-links.js";
import { findMainContent } from "../lib/main-content.js";
import { removeJsonLd } from "../lib/remove-json-ld.js";
import type { HtmlConversionOptions, ServiceResult } from "./types.js";
import { generateTags, insertTagsIntoFrontmatter } from "./generate-tags.js";

export async function enrichWithTags(
  env: Env,
  result: ServiceResult & { ok: true },
): Promise<ServiceResult & { ok: true }> {
  const tagResult = await generateTags(env, result.markdown);
  const enriched = insertTagsIntoFrontmatter(result.markdown, tagResult.tags);
  const tags =
    tagResult.status === "failed"
      ? { status: tagResult.status, error: tagResult.error }
      : { status: tagResult.status };
  return {
    ...result,
    markdown: enriched,
    originalLength: enriched.length,
    tags,
  };
}

function buildHtmlOptions(
  options?: HtmlConversionOptions,
): HtmlConversionOptions | undefined {
  if (!options) return undefined;
  const entries = Object.entries(options).filter(
    ([, value]) => value !== undefined && value !== "",
  );
  return entries.length > 0
    ? (Object.fromEntries(entries) as HtmlConversionOptions)
    : undefined;
}

export async function convertViaAI(
  env: Env,
  fileName: string,
  data: ArrayBuffer | string,
  mimeType: string,
  htmlOptions?: HtmlConversionOptions,
): Promise<ServiceResult> {
  const blob = new Blob([data], { type: mimeType });
  const html = buildHtmlOptions(htmlOptions);

  const results = html
    ? await env.AI.toMarkdown([{ name: fileName, blob }], {
        conversionOptions: { html },
      })
    : await env.AI.toMarkdown([{ name: fileName, blob }]);

  if (results.length === 0) {
    return { ok: false, error: "Cloudflare toMarkdown returned no results" };
  }

  const result = results[0];
  if (result.format === "error") {
    return {
      ok: false,
      error: `Cloudflare conversion error: ${(result as { error?: string }).error ?? "unknown"}`,
    };
  }

  const markdown = result.data ?? "";
  return {
    ok: true,
    markdown,
    truncated: false,
    originalLength: markdown.length,
  };
}

/**
 * Converts a page, choosing the main content first when `mainContent` is set.
 * An explicit `cssSelector` takes precedence over `mainContent`. `omitJsonLd`
 * applies in either case, because toMarkdown reads JSON-LD outside the selector.
 */
export async function convertPage(
  env: Env,
  page: {
    fileName: string;
    html: ArrayBuffer | string;
    /** URL of the page after redirects, which its relative links refer to. */
    url: string;
  },
  options: { cssSelector?: string; mainContent?: boolean; omitJsonLd?: boolean },
): Promise<ServiceResult> {
  const { fileName, url } = page;
  const linked = await makeLinksAbsolute(page.html, url);
  const html = options.omitJsonLd ? await removeJsonLd(linked) : linked;
  if (!options.mainContent || options.cssSelector) {
    return convertViaAI(env, fileName, html, "text/html", {
      cssSelector: options.cssSelector,
    });
  }

  const selector = await findMainContent(html);
  const result = await convertViaAI(env, fileName, html, "text/html", {
    cssSelector: selector ?? undefined,
  });
  if (!result.ok) return result;

  // On some pages toMarkdown finds nothing for a selector that does match.
  if (selector && !hasContent(result.markdown)) {
    const wholePage = await convertViaAI(env, fileName, html, "text/html");
    return wholePage.ok
      ? { ...wholePage, mainContent: { selector: null } }
      : wholePage;
  }
  return { ...result, mainContent: { selector } };
}

/** Whether anything is left besides the frontmatter and the appended JSON-LD. */
function hasContent(markdown: string): boolean {
  return (
    markdown
      .replace(/^---\n[\s\S]*?\n---(?:\n|$)/, "")
      .replace(/^```json\n[\s\S]*?\n```$/gm, "")
      .trim() !== ""
  );
}

export function applyTruncation(
  result: ServiceResult & { ok: true },
  maxLength?: number,
): ServiceResult {
  const { markdown } = result;
  if (maxLength && maxLength > 0 && markdown.length > maxLength) {
    return {
      ...result,
      markdown:
        `[Truncated: showing ${maxLength} of ${markdown.length} characters]\n\n` +
        markdown.slice(0, maxLength),
      truncated: true,
      originalLength: markdown.length,
    };
  }
  return result;
}
