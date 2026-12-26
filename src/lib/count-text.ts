export const ARTICLE_SELECTOR = "article";
export const MAIN_SELECTOR = 'main, [role="main"]';

// Text in these elements is not prose, or, for links, is mostly navigation.
const EXCLUDED_SELECTOR = "a, script, style, noscript, template, title";

export interface ElementText {
  elements: number;
  textLength: number;
}

/** Text lengths exclude whitespace and the text of `EXCLUDED_SELECTOR`. */
export interface TextCounts {
  page: number;
  article: ElementText;
  main: ElementText;
}

/**
 * Counts the prose in the page and in its candidate main elements.
 *
 * `contentType` should be the header of the original response, so that
 * HTMLRewriter decodes the bytes with the right charset.
 */
export async function countText(
  html: ArrayBuffer | string,
  contentType: string,
): Promise<TextCounts> {
  const counts: TextCounts = {
    page: 0,
    article: { elements: 0, textLength: 0 },
    main: { elements: 0, textLength: 0 },
  };
  let chunkLength = 0;

  const countIn = (target: ElementText) => ({
    element() {
      target.elements += 1;
    },
    text() {
      target.textLength += chunkLength;
    },
  });

  // Handlers run in the order they are registered for each text chunk, so the
  // excluded text is already zeroed when the candidates add chunkLength.
  const rewriter = new HTMLRewriter()
    .on("*", {
      text(chunk) {
        chunkLength = chunk.text.replace(/\s/g, "").length;
        counts.page += chunkLength;
      },
    })
    .on(EXCLUDED_SELECTOR, {
      text() {
        counts.page -= chunkLength;
        chunkLength = 0;
      },
    })
    .on(ARTICLE_SELECTOR, countIn(counts.article))
    .on(MAIN_SELECTOR, countIn(counts.main));

  // The handlers only run while the transformed body is being read.
  await rewriter
    .transform(new Response(html, { headers: { "content-type": contentType } }))
    .arrayBuffer();

  return counts;
}
