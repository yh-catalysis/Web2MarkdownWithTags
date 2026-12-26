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

export type ServiceResult =
  | {
      ok: true;
      markdown: string;
      truncated: boolean;
      originalLength: number;
      tags?: TagStatus;
      mainContent?: MainContentStatus;
    }
  | { ok: false; error: string; statusCode?: number };

/**
 * Options forwarded to `AI.toMarkdown()` as `conversionOptions.html`.
 *
 * - `hostname`: host used to resolve relative links when the document has no
 *   `<base>` element.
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
}

export interface RenderMarkdownInput {
  url: string;
  waitForSelector?: string;
  maxLength?: number;
  cssSelector?: string;
  mainContent?: boolean;
}

export interface ConvertToMarkdownInput {
  url: string;
  filename?: string;
  maxLength?: number;
}
