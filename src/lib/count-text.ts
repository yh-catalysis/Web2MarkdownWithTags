export const ARTICLE_SELECTOR = "article";
export const MAIN_SELECTOR = 'main, [role="main"]';

// Text in these elements is not prose, or, for links, is mostly navigation.
const EXCLUDED_ELEMENTS = new Set([
  "a",
  "script",
  "style",
  "noscript",
  "template",
  "title",
]);

// Tags inside these are text, up to the end tag of the element itself.
const RAW_TEXT_ELEMENTS = new Set(["script", "style", "title", "textarea"]);

const VOID_ELEMENTS = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" "),
);

export interface ElementText {
  elements: number;
  textLength: number;
}

/** Text lengths exclude whitespace and the text of `EXCLUDED_ELEMENTS`. */
export interface TextCounts {
  page: number;
  article: ElementText;
  main: ElementText;
}

interface OpenElement {
  name: string;
  excluded: boolean;
  article: boolean;
  main: boolean;
}

/**
 * Counts the prose in the page and in its candidate main elements.
 * `html` must be UTF-8 when it is bytes.
 *
 * This reads the tags itself, because HTMLRewriter calls back into JavaScript
 * for every piece of text. On a page of 150 KB that alone takes longer than the
 * CPU time a request has on the Workers Free plan (10 ms).
 */
export function countText(html: ArrayBuffer | string): TextCounts {
  const source = typeof html === "string" ? html : new TextDecoder().decode(html);
  const counts: TextCounts = {
    page: 0,
    article: { elements: 0, textLength: 0 },
    main: { elements: 0, textLength: 0 },
  };
  const open: OpenElement[] = [];
  // How many of the open elements are of each kind.
  const depth = { excluded: 0, article: 0, main: 0 };

  const addText = (start: number, end: number) => {
    if (start >= end || depth.excluded > 0) return;
    const length = source.slice(start, end).replace(/\s+/g, "").length;
    counts.page += length;
    if (depth.article > 0) counts.article.textLength += length;
    if (depth.main > 0) counts.main.textLength += length;
  };

  const enter = (name: string, tag: string) => {
    const element = {
      name,
      excluded: EXCLUDED_ELEMENTS.has(name),
      article: name === "article",
      main: name === "main" || /\srole\s*=\s*(?:"main"|'main'|main[\s>])/i.test(tag),
    };
    if (element.article) counts.article.elements += 1;
    if (element.main) counts.main.elements += 1;
    if (VOID_ELEMENTS.has(name)) return;
    open.push(element);
    if (element.excluded) depth.excluded += 1;
    if (element.article) depth.article += 1;
    if (element.main) depth.main += 1;
  };

  // Like a browser, also closes the elements inside whose end tag was omitted.
  const leave = (name: string) => {
    if (!open.some((element) => element.name === name)) return;
    let element: OpenElement | undefined;
    do {
      element = open.pop();
      if (element?.excluded) depth.excluded -= 1;
      if (element?.article) depth.article -= 1;
      if (element?.main) depth.main -= 1;
    } while (element && element.name !== name);
  };

  let position = 0;
  while (position < source.length) {
    const tagStart = source.indexOf("<", position);
    if (tagStart === -1) break;
    addText(position, tagStart);

    if (source.startsWith("<!--", tagStart)) {
      const end = source.indexOf("-->", tagStart + 4);
      position = end === -1 ? source.length : end + 3;
      continue;
    }
    const [, slash, tagName] =
      /^<(\/?)([a-z][^\s/>]*)/i.exec(source.slice(tagStart, tagStart + 40)) ?? [];
    if (tagName === undefined && !/[!?/]/.test(source.charAt(tagStart + 1))) {
      addText(tagStart, tagStart + 1);
      position = tagStart + 1;
      continue;
    }
    const tagEnd = findTagEnd(source, tagStart);
    position = tagEnd;
    if (tagName === undefined) continue;

    const name = tagName.toLowerCase();
    if (slash) {
      leave(name);
      continue;
    }
    enter(name, source.slice(tagStart, tagEnd));
    if (RAW_TEXT_ELEMENTS.has(name)) {
      const endTag = new RegExp(`</${name}(?=[\\s/>])`, "gi");
      endTag.lastIndex = tagEnd;
      position = endTag.exec(source)?.index ?? source.length;
      addText(tagEnd, position);
    }
  }
  addText(position, source.length);

  return counts;
}

/** Returns the index after the `>` of a tag, skipping quoted attribute values. */
function findTagEnd(source: string, tagStart: number): number {
  const delimiter = />|=\s*(["'])/g;
  delimiter.lastIndex = tagStart;
  for (let match = delimiter.exec(source); match; match = delimiter.exec(source)) {
    const [, quote] = match;
    if (!quote) return delimiter.lastIndex;
    const close = source.indexOf(quote, delimiter.lastIndex);
    if (close === -1) break;
    delimiter.lastIndex = close + 1;
  }
  return source.length;
}
