/**
 * Outcome of tag generation as reported to callers. `error` is set only when
 * `status` is `failed`.
 */
export interface TagStatus {
  status: "ok" | "empty" | "failed";
  error?: string;
}

/**
 * Outcome of `mainContent`. `selector` is the one that was converted, or `null`
 * when no element held enough of the text and the whole page was converted.
 */
export interface MainContentStatus {
  selector: string | null;
}

/**
 * Why `multiPage` stopped:
 *
 * - `no_next_page`: the last page links to no page that is certain to follow it
 * - `max_pages`, `time_limit`: a limit was reached before the last page
 * - `redirected`: the next page led elsewhere, e.g. to a login page
 * - `no_new_content`: the next page only repeated the pages before it
 * - `failed`: the next page could not be fetched or converted
 */
export type MultiPageStopReason =
  | "no_next_page"
  | "max_pages"
  | "time_limit"
  | "redirected"
  | "no_new_content"
  | "failed";

/**
 * Outcome of `multiPage`. `complete` is true only for `no_next_page`, and
 * `error` is set only for `failed`.
 */
export interface MultiPageStatus {
  pages: string[];
  complete: boolean;
  stopReason: MultiPageStopReason;
  error?: string;
}

export type ServiceResult =
  | {
      ok: true;
      markdown: string;
      truncated: boolean;
      originalLength: number;
      tags?: TagStatus;
      mainContent?: MainContentStatus;
      multiPage?: MultiPageStatus;
    }
  | { ok: false; error: string; statusCode?: number };

/**
 * Options forwarded to `AI.toMarkdown()` as `conversionOptions.html`.
 *
 * - `hostname`: despite its name, the absolute URL used to resolve relative
 *   links when the document has no `<base>` element. toMarkdown leaves them
 *   relative when it is only a host such as `example.com`.
 * - `cssSelector`: when set, only matching elements are converted. When unset,
 *   toMarkdown only strips `<header>`, `<footer>` and `<head>`.
 */
export interface HtmlConversionOptions {
  hostname?: string;
  cssSelector?: string;
}

export interface FetchMarkdownInput {
  url: string;
  headers?: Record<string, string>;
  maxLength?: number;
  cssSelector?: string;
  mainContent?: boolean;
  omitJsonLd?: boolean;
  multiPage?: boolean;
}

export interface RenderMarkdownInput {
  url: string;
  waitForSelector?: string;
  maxLength?: number;
  cssSelector?: string;
  mainContent?: boolean;
  omitJsonLd?: boolean;
}

export interface ConvertToMarkdownInput {
  url: string;
  filename?: string;
  maxLength?: number;
}
