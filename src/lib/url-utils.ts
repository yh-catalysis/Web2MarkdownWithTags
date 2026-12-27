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
