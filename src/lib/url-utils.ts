/**
 * Returns the hostname of a URL, or `undefined` when it cannot be parsed.
 */
export function safeHostname(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

/**
 * Resolves a URL attribute read with HTMLRewriter, which returns attributes as
 * written, with character references. Returns `undefined` when it cannot be parsed.
 */
export function resolveAttribute(
  value: string | null,
  baseUrl: string,
): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value.replace(/&(?:amp|#38|#x26);/gi, "&"), baseUrl).href;
  } catch {
    return undefined;
  }
}
