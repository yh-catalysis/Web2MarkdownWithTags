// The HTML standard looks for <meta charset> in the first 1024 bytes. Reading
// a little further finds declarations that come after long comments.
const META_SCAN_BYTES = 4096;

const HEADER_CHARSET = /charset\s*=\s*["']?\s*([^\s"';]+)/i;
const META_CHARSET = /<meta[^>]*charset\s*=\s*["']?\s*([^\s"'/>;]+)/i;

/**
 * Prepares HTML bytes for toMarkdown and HTMLRewriter, which are given UTF-8.
 *
 * Returns the bytes as they are when the page is UTF-8 or declares no charset
 * that the runtime knows, and the decoded text otherwise.
 */
export function decodeHtml(
  bytes: ArrayBuffer,
  contentType: string | null,
): ArrayBuffer | string {
  const decoder = declaredDecoder(bytes, contentType);
  return !decoder || decoder.encoding === "utf-8"
    ? bytes
    : decoder.decode(bytes);
}

function declaredDecoder(
  bytes: ArrayBuffer,
  contentType: string | null,
): TextDecoder | undefined {
  const fromBom = createDecoder(bomCharset(bytes));
  if (fromBom) return fromBom;

  const fromHeader = createDecoder(contentType?.match(HEADER_CHARSET)?.[1]);
  if (fromHeader) return fromHeader;

  const head = new TextDecoder("latin1").decode(
    bytes.slice(0, META_SCAN_BYTES),
  );
  const fromMeta = createDecoder(head.match(META_CHARSET)?.[1]);
  // The declaration was readable as ASCII, so the page cannot be UTF-16.
  return fromMeta?.encoding.startsWith("utf-16") ? undefined : fromMeta;
}

function bomCharset(bytes: ArrayBuffer): string | undefined {
  const [a, b, c] = new Uint8Array(bytes.slice(0, 3));
  if (a === 0xef && b === 0xbb && c === 0xbf) return "utf-8";
  if (a === 0xfe && b === 0xff) return "utf-16be";
  if (a === 0xff && b === 0xfe) return "utf-16le";
  return undefined;
}

function createDecoder(charset: string | undefined): TextDecoder | undefined {
  if (!charset) return undefined;
  try {
    return new TextDecoder(charset);
  } catch {
    // Servers send names that are not charsets, such as "none".
    return undefined;
  }
}
