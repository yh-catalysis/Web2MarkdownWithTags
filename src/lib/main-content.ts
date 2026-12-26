import {
  ARTICLE_SELECTOR,
  MAIN_SELECTOR,
  countText,
  type TextCounts,
} from "./count-text.js";

// A candidate must hold at least this share of the page's text to be chosen.
export const MIN_TEXT_RATIO = 0.5;

/** Returns the selector of the main content, or `null` for the whole page. */
export function chooseSelector(counts: TextCounts): string | null {
  const holdsMainText = (textLength: number) =>
    textLength > 0 && textLength >= counts.page * MIN_TEXT_RATIO;

  // Several <article> elements are usually cards that link to other pages.
  if (
    counts.article.elements === 1 &&
    holdsMainText(counts.article.textLength)
  ) {
    return ARTICLE_SELECTOR;
  }
  if (holdsMainText(counts.main.textLength)) return MAIN_SELECTOR;
  return null;
}

/**
 * Like `chooseSelector`, from the HTML. Falls back to the whole page when the
 * HTML cannot be read, because the conversion itself may still succeed.
 */
export async function findMainContent(
  html: ArrayBuffer | string,
  contentType: string,
): Promise<string | null> {
  try {
    return chooseSelector(await countText(html, contentType));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`findMainContent: converting the whole page: ${message}`);
    return null;
  }
}
