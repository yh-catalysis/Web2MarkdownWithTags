import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchMarkdown } from "../fetch-markdown.js";
import { makeLinksAbsolute } from "../../lib/absolute-links.js";
import { findMainContent } from "../../lib/main-content.js";
import { removeJsonLd } from "../../lib/remove-json-ld.js";
import type { Env } from "../../lib/env.js";

vi.mock("../../lib/absolute-links.js", () => ({
  makeLinksAbsolute: vi.fn(async (html: ArrayBuffer | string) => html),
}));
vi.mock("../../lib/main-content.js", () => ({ findMainContent: vi.fn() }));
vi.mock("../../lib/remove-json-ld.js", () => ({ removeJsonLd: vi.fn() }));

function makeEnv() {
  const toMarkdown = vi.fn().mockResolvedValue([
    {
      id: "1",
      name: "example.com.html",
      mimeType: "text/html",
      format: "markdown",
      tokens: 0,
      data: "# hi",
    },
  ]);
  const run = vi.fn().mockResolvedValue({ response: "" });
  const env = { AI: { toMarkdown, run } } as unknown as Env;
  return { env, toMarkdown };
}

function stubFetchOk() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response("<html><body><p>hi</p></body></html>", {
        headers: { "content-type": "text/html" },
      }),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(findMainContent).mockReset();
  vi.mocked(removeJsonLd).mockReset();
});

describe("fetchMarkdown", () => {
  it("passes the URL of the page, which relative links refer to", async () => {
    const { env, toMarkdown } = makeEnv();
    stubFetchOk();
    const result = await fetchMarkdown(env, {
      url: "https://example.com/a/b?q=1",
    });
    expect(result.ok).toBe(true);
    expect(makeLinksAbsolute).toHaveBeenLastCalledWith(
      expect.anything(),
      "https://example.com/a/b?q=1",
    );
    // toMarkdown would rewrite code samples too if it was given a base URL.
    expect(toMarkdown.mock.calls[0]).toHaveLength(1);
  });

  it("passes the URL after redirects", async () => {
    const { env, toMarkdown } = makeEnv();
    const response = new Response("<p>hi</p>", { headers: { "content-type": "text/html" } });
    Object.defineProperty(response, "url", { value: "https://www.example.com/new/a" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await fetchMarkdown(env, { url: "https://example.com/a" });
    expect(toMarkdown.mock.calls[0][0][0].name).toBe("www.example.com.html");
    expect(makeLinksAbsolute).toHaveBeenLastCalledWith(
      expect.anything(),
      "https://www.example.com/new/a",
    );
  });

  it("forwards cssSelector", async () => {
    const { env, toMarkdown } = makeEnv();
    stubFetchOk();
    await fetchMarkdown(env, {
      url: "https://example.com/a",
      cssSelector: "article",
    });
    expect(toMarkdown.mock.calls[0][1]).toEqual({
      conversionOptions: {
        html: { cssSelector: "article" },
      },
    });
  });

  it("uses the hostname for the generated file name", async () => {
    const { env, toMarkdown } = makeEnv();
    stubFetchOk();
    await fetchMarkdown(env, { url: "https://example.com/a" });
    expect(toMarkdown.mock.calls[0][0][0].name).toBe("example.com.html");
  });

  it("rejects private addresses before fetching", async () => {
    const { env } = makeEnv();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const result = await fetchMarkdown(env, { url: "http://127.0.0.1/" });
    expect(result.ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("fetchMarkdown mainContent", () => {
  const url = "https://example.com/a";

  it("converts once with the chosen selector and reports it", async () => {
    const { env, toMarkdown } = makeEnv();
    stubFetchOk();
    vi.mocked(findMainContent).mockResolvedValue("article");
    const result = await fetchMarkdown(env, { url, mainContent: true });

    expect(toMarkdown).toHaveBeenCalledTimes(1);
    expect(toMarkdown.mock.calls[0][1]).toEqual({
      conversionOptions: {
        html: { cssSelector: "article" },
      },
    });
    expect(result).toMatchObject({ mainContent: { selector: "article" } });
  });

  it.each([
    "",
    "---\ntitle: T\n---\n\n",
    '---\ntitle: T\n---\n\n```json\n{"@context":"https://schema.org"}\n```\n',
  ])("converts the whole page when the element comes back empty: %j", async (empty) => {
    const { env, toMarkdown } = makeEnv();
    stubFetchOk();
    vi.mocked(findMainContent).mockResolvedValue("article");
    toMarkdown.mockResolvedValueOnce([{ format: "markdown", data: empty }]);
    const result = await fetchMarkdown(env, { url, mainContent: true });

    expect(toMarkdown).toHaveBeenCalledTimes(2);
    expect(toMarkdown.mock.calls[1]).toHaveLength(1);
    expect(result).toMatchObject({ mainContent: { selector: null } });
    expect(result.ok && result.markdown).toContain("# hi");
  });

  it("converts the whole page when no element was chosen", async () => {
    const { env, toMarkdown } = makeEnv();
    stubFetchOk();
    vi.mocked(findMainContent).mockResolvedValue(null);
    const result = await fetchMarkdown(env, { url, mainContent: true });

    expect(toMarkdown).toHaveBeenCalledTimes(1);
    expect(toMarkdown.mock.calls[0]).toHaveLength(1);
    expect(result).toMatchObject({ mainContent: { selector: null } });
  });

  it.each([
    ["cssSelector is set", { cssSelector: "#body", mainContent: true }],
    ["mainContent is false", { mainContent: false }],
    ["mainContent is omitted", {}],
  ])("does not choose an element when %s", async (_name, options) => {
    const { env, toMarkdown } = makeEnv();
    stubFetchOk();
    const result = await fetchMarkdown(env, { url, ...options });

    expect(findMainContent).not.toHaveBeenCalled();
    expect(toMarkdown).toHaveBeenCalledTimes(1);
    expect(toMarkdown.mock.calls[0][1]?.conversionOptions.html.cssSelector).toBe(
      "cssSelector" in options ? "#body" : undefined,
    );
    expect(result).not.toHaveProperty("mainContent");
  });
});

describe("fetchMarkdown omitJsonLd", () => {
  const url = "https://example.com/a";

  it.each([{}, { cssSelector: "article" }, { mainContent: true }])(
    "converts the HTML without JSON-LD with %o",
    async (options) => {
      const { env, toMarkdown } = makeEnv();
      stubFetchOk();
      const stripped = new TextEncoder().encode("<p>stripped</p>").buffer;
      vi.mocked(removeJsonLd).mockResolvedValue(stripped as ArrayBuffer);
      await fetchMarkdown(env, { url, omitJsonLd: true, ...options });

      expect(await toMarkdown.mock.calls[0][0][0].blob.text()).toBe("<p>stripped</p>");
    },
  );

  it.each([{}, { omitJsonLd: false }])("keeps the HTML with %o", async (options) => {
    const { env } = makeEnv();
    stubFetchOk();
    await fetchMarkdown(env, { url, ...options });
    expect(removeJsonLd).not.toHaveBeenCalled();
  });
});

describe("fetchMarkdown charset", () => {
  it("passes a Shift_JIS page to toMarkdown and findMainContent as UTF-8", async () => {
    const { env, toMarkdown } = makeEnv();
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('<meta charset="shift_jis"><p>'),
      ...[0x82, 0xa0],
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(bytes, { headers: { "content-type": "text/html" } }),
      ),
    );
    vi.mocked(findMainContent).mockResolvedValue(null);
    await fetchMarkdown(env, { url: "https://example.com/a", mainContent: true });

    const html = '<meta charset="shift_jis"><p>あ';
    expect(findMainContent).toHaveBeenCalledWith(html);
    expect(await toMarkdown.mock.calls[0][0][0].blob.text()).toBe(html);
  });
});
