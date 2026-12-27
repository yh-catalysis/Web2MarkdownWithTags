import type { PageLink } from "./page-links.js";

/**
 * Ways a site writes the page number of an article split into pages:
 *
 * - `query`: `?page=2`, `?p=2`
 * - `segment`: `/2`, `/page/2`, `/page2` after the path of the first page
 * - `suffix`: `story_2.html`, `story-2.html` for `story.html`
 */
type PageStyle =
  | { kind: "query"; name: string }
  | { kind: "segment"; prefix: string }
  | { kind: "suffix"; separator: string };

/** An article split into pages, as far as its URLs tell. */
export interface PagedArticle {
  /** URL of the first page, without a page number. */
  base: URL;
  /** Number of the current page. */
  page: number;
  /** Set once a second page is known, so later pages must be written alike. */
  style?: PageStyle;
}

const PAGE_PARAMS = ["page", "p", "pg", "paged"];
const SEGMENT_PREFIXES = ["/", "/page/", "/page"];
const SUFFIX_SEPARATORS = ["_", "-"];

const HTML_EXTENSION = /\.html?$/i;
const SCRIPT_EXTENSION = /\.(?:php|cgi|aspx?|jsp)$/i;
// Longer numbers are more likely to be the ID of an article.
const PAGE_NUMBER = /^[1-9]\d{0,2}$/;

/**
 * Reads the page number in the requested URL. A number is taken as a page only
 * when it cannot be the ID of an article; otherwise the URL is a first page.
 */
export function startArticle(url: string, links: PageLink[]): PagedArticle {
  const current = new URL(url);
  current.hash = "";
  return (
    fromQuery(current) ??
    fromPageSegment(current) ??
    fromSuffix(current, links) ?? { base: current, page: 1 }
  );
}

/**
 * Finds the link to the page that follows `article.page`. Returns the article
 * at that page with its URL, or `null` when no link is certain to be that page.
 *
 * `rel="next"` alone is not enough, because some sites point it to another
 * article. It only decides between links that already look like the next page.
 */
export function findNextPage(
  article: PagedArticle,
  links: PageLink[],
): { url: string; article: PagedArticle } | null {
  const page = article.page + 1;
  const styles = article.style ? [article.style] : stylesFor(article.base);
  const matches = styles.flatMap((style) =>
    links.flatMap(({ url, relNext }) => {
      const link = parseUrl(url);
      if (!link || !isPage(link, article.base, style, page)) return [];
      if (!relNext && !isCertain(style, article)) return [];
      return [{ link, relNext, style }];
    }),
  );
  const declared = matches.filter(({ relNext }) => relNext);
  const candidates = declared.length > 0 ? declared : matches;
  if (new Set(candidates.map(({ style }) => style)).size !== 1) return null;

  const { link, style } = candidates[0];
  link.hash = "";
  // Custom headers may hold credentials, so never move from https to http.
  if (article.base.protocol === "https:") link.protocol = "https:";
  return { url: link.href, article: { base: article.base, page, style } };
}

/** Whether `url`, e.g. after redirects, is still the current page of `article`. */
export function isCurrentPage(url: string, article: PagedArticle): boolean {
  const parsed = parseUrl(url);
  return (
    !!parsed &&
    !!article.style &&
    isPage(parsed, article.base, article.style, article.page)
  );
}

function fromQuery(current: URL): PagedArticle | null {
  const name = [...current.searchParams.keys()].find((key) =>
    PAGE_PARAMS.includes(key.toLowerCase()),
  );
  const value = name && current.searchParams.get(name);
  if (!name || !value || !PAGE_NUMBER.test(value)) return null;
  // `/?p=123` and `/index.php?p=123` are IDs of articles in WordPress.
  if (name.toLowerCase() === "p" && /^\/(?:index\.\w+)?$/.test(current.pathname)) {
    return null;
  }
  const base = new URL(current);
  base.searchParams.delete(name);
  return { base, page: Number(value), style: { kind: "query", name } };
}

function fromPageSegment(current: URL): PagedArticle | null {
  const match = current.pathname.match(/^(.+)(\/page\/?)(\d+)\/?$/i);
  if (!match || !PAGE_NUMBER.test(match[3])) return null;
  const base = new URL(current);
  base.pathname = match[1];
  return {
    base,
    page: Number(match[3]),
    style: { kind: "segment", prefix: match[2].toLowerCase() },
  };
}

// `story_2.html` may be another article, so the page must link to `story.html`.
function fromSuffix(current: URL, links: PageLink[]): PagedArticle | null {
  const match = current.pathname.match(/^(.*[^/])([_-])(\d+)(\.html?)$/i);
  if (!match || !PAGE_NUMBER.test(match[3])) return null;
  const base = new URL(current);
  base.pathname = match[1] + match[4];
  const linksToBase = links.some(({ url }) => {
    const link = parseUrl(url);
    return !!link && link.host === base.host && samePath(link.pathname, base.pathname);
  });
  if (!linksToBase) return null;
  return {
    base,
    page: Number(match[3]),
    style: { kind: "suffix", separator: match[2] },
  };
}

function stylesFor(base: URL): PageStyle[] {
  const usedNames = [...base.searchParams.keys()].map((key) => key.toLowerCase());
  const styles: PageStyle[] = PAGE_PARAMS.filter(
    (name) => !usedNames.includes(name),
  ).map((name) => ({ kind: "query", name }));
  if (HTML_EXTENSION.test(base.pathname)) {
    styles.push(
      ...SUFFIX_SEPARATORS.map(
        (separator): PageStyle => ({ kind: "suffix", separator }),
      ),
    );
  } else if (normalizePath(base.pathname) !== "") {
    styles.push(
      ...SEGMENT_PREFIXES.map(
        (prefix): PageStyle => ({ kind: "segment", prefix }),
      ),
    );
  }
  return styles;
}

function isPage(link: URL, base: URL, style: PageStyle, page: number): boolean {
  if (link.host !== base.host) return false;
  if (link.protocol !== "http:" && link.protocol !== "https:") return false;

  const params = new Map(link.searchParams);
  if (style.kind === "query") {
    const name = [...params.keys()].find(
      (key) => key.toLowerCase() === style.name.toLowerCase(),
    );
    if (!name || params.get(name) !== String(page)) return false;
    params.delete(name);
  }
  return (
    samePath(link.pathname, pagePath(base.pathname, style, page)) &&
    sameArticleParams(params, base)
  );
}

function pagePath(path: string, style: PageStyle, page: number): string {
  switch (style.kind) {
    case "query":
      return path;
    case "segment":
      return `${normalizePath(path)}${style.prefix}${page}`;
    case "suffix":
      return path.replace(HTML_EXTENSION, (ext) => `${style.separator}${page}${ext}`);
  }
}

// Links to other pages often drop display or tracking parameters. That is safe
// only when the path names the article, unlike in `/article.php?id=5`.
function sameArticleParams(params: Map<string, string>, base: URL): boolean {
  for (const [name, value] of params) {
    if (base.searchParams.get(name) !== value) return false;
  }
  return params.size === base.searchParams.size || pathNamesArticle(base.pathname);
}

function pathNamesArticle(path: string): boolean {
  const last = normalizePath(path).split("/").pop() ?? "";
  return /[\d-]/.test(last) && !SCRIPT_EXTENSION.test(last);
}

// `/news/2` may be an article below `/news`, so a bare number needs a path that
// names an article, unless the page declares it with `rel="next"`.
function isCertain(style: PageStyle, article: PagedArticle): boolean {
  return (
    article.style !== undefined ||
    style.kind !== "segment" ||
    style.prefix !== "/" ||
    pathNamesArticle(article.base.pathname)
  );
}

function normalizePath(path: string): string {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // Not valid UTF-8; compare it as it is.
  }
  return decoded.replace(/\/+$/, "");
}

function samePath(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}
