import {
  FETCH_TIMEOUT,
  MAX_PAGES,
  MULTI_PAGE_TIME_LIMIT,
} from "../lib/constants.js";
import {
  findNextPage,
  isCurrentPage,
  startArticle,
} from "../lib/next-page.js";
import { collectLinks } from "../lib/page-links.js";
import { validateUrl } from "../lib/validate-url.js";
import type { FetchedPage } from "./fetch-markdown.js";
import type {
  MultiPageStatus,
  MultiPageStopReason,
  ServiceResult,
} from "./types.js";

type Converted = ServiceResult & { ok: true };

interface PageSource {
  fetchPage(
    url: string,
    timeout: number,
  ): Promise<({ ok: true } & FetchedPage) | { ok: false; error: string }>;
  /** Converts with `cssSelector` instead of the caller's options when given. */
  convert(page: FetchedPage, cssSelector?: string): Promise<ServiceResult>;
}

/**
 * Fetches the pages that follow `firstPage` one by one and appends them to
 * `first`. Whatever stops it, the pages read so far are returned.
 */
export async function appendNextPages(
  first: Converted,
  firstPage: FetchedPage,
  source: PageSource,
): Promise<Converted> {
  const deadline = Date.now() + MULTI_PAGE_TIME_LIMIT;
  const pages = [firstPage.url];
  const bodies = [first.markdown];
  const seen = new Set(splitBlocks(withoutFrontmatter(first.markdown)));
  // A short last page could otherwise fall back to the whole page.
  const selector = first.mainContent?.selector ?? undefined;

  const finish = (stopReason: MultiPageStopReason, error?: string): Converted => {
    const markdown = bodies.join("\n\n");
    const multiPage: MultiPageStatus = {
      pages,
      complete: stopReason === "no_next_page",
      stopReason,
      ...(error !== undefined && { error }),
    };
    return { ...first, markdown, originalLength: markdown.length, multiPage };
  };

  try {
    let links = await collectLinks(firstPage.html, firstPage.url);
    let article = startArticle(firstPage.url, links);

    while (true) {
      const next = findNextPage(article, links);
      if (!next) return finish("no_next_page");
      if (pages.length >= MAX_PAGES) return finish("max_pages");
      const timeLeft = deadline - Date.now();
      if (timeLeft <= 0) return finish("time_limit");

      const page = await source.fetchPage(
        next.url,
        Math.min(FETCH_TIMEOUT, timeLeft),
      );
      if (!page.ok) return finish("failed", page.error);
      validateUrl(page.url);
      if (!isCurrentPage(page.url, next.article)) return finish("redirected");

      const converted = await source.convert(page, selector);
      if (!converted.ok) return finish("failed", converted.error);
      const blocks = splitBlocks(withoutFrontmatter(converted.markdown));
      const added = trimSeenBlocks(blocks, seen);
      if (added.length === 0) return finish("no_new_content");

      bodies.push(added.join("\n\n"));
      pages.push(page.url);
      for (const block of blocks) seen.add(block);

      links = await collectLinks(page.html, page.url);
      article = next.article;
    }
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return finish("time_limit");
    }
    return finish("failed", error instanceof Error ? error.message : String(error));
  }
}

function withoutFrontmatter(markdown: string): string {
  return markdown.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, "");
}

function splitBlocks(markdown: string): string[] {
  return markdown
    .split(/\n[^\S\n]*\n/)
    .map((block) => block.replace(/^\n+|\s+$/g, ""))
    .filter((block) => block !== "");
}

/**
 * Drops what every page repeats around its text, such as the title, the summary
 * and the menus. Only the edges are trimmed, so that a sentence repeated within
 * the text stays, and a code block is never cut.
 */
function trimSeenBlocks(blocks: string[], seen: Set<string>): string[] {
  const repeated = (block: string) => seen.has(block) && !block.includes("```");
  let start = 0;
  let end = blocks.length;
  while (start < end && repeated(blocks[start])) start += 1;
  while (end > start && repeated(blocks[end - 1])) end -= 1;
  return blocks.slice(start, end);
}
