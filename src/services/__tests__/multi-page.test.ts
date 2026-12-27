import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchMarkdown } from "../fetch-markdown.js";
import { collectLinks } from "../../lib/page-links.js";
import { makeLinksAbsolute } from "../../lib/absolute-links.js";
import { findMainContent } from "../../lib/main-content.js";
import { removeJsonLd } from "../../lib/remove-json-ld.js";
import { MAX_PAGES, MULTI_PAGE_TIME_LIMIT } from "../../lib/constants.js";
import type { Env } from "../../lib/env.js";

// HTMLRewriter exists only in the Workers runtime. Here the "HTML" of a page is
// its Markdown, and `next: <href>` lines are its links.
vi.mock("../../lib/page-links.js", () => ({ collectLinks: vi.fn() }));
vi.mock("../../lib/absolute-links.js", () => ({
  makeLinksAbsolute: vi.fn(async (html: ArrayBuffer | string) => html),
}));
vi.mock("../../lib/main-content.js", () => ({ findMainContent: vi.fn() }));
vi.mock("../../lib/remove-json-ld.js", () => ({ removeJsonLd: vi.fn() }));

const URL1 = "https://example.com/article/100";
const page = (n: number) => (n === 1 ? URL1 : `${URL1}?page=${n}`);

type Reply = string | { status: number } | { redirect: string; body: string };

function stubSite(replies: Record<string, Reply>) {
  const fetchSpy = vi.fn(async (url: string, _init?: RequestInit) => {
    const reply = replies[url];
    if (reply === undefined) throw new Error(`unexpected fetch: ${url}`);
    if (typeof reply === "object" && "status" in reply) {
      return new Response("", { status: reply.status, statusText: "Error" });
    }
    const body = typeof reply === "string" ? reply : reply.body;
    const response = new Response(body, { headers: { "content-type": "text/html" } });
    Object.defineProperty(response, "url", {
      value: typeof reply === "string" ? url : reply.redirect,
    });
    return response;
  });
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

function makeEnv() {
  const toMarkdown = vi.fn(async ([{ blob }]: { blob: Blob }[], _options?: unknown) => [
    {
      format: "markdown",
      data: (await blob.text()).replace(/^next: .*$/gm, "").trimEnd(),
    },
  ]);
  const run = vi.fn().mockResolvedValue({ response: "tag" });
  return { env: { AI: { toMarkdown, run } } as unknown as Env, toMarkdown, run };
}

async function read(input: Record<string, unknown> = {}, env = makeEnv().env) {
  const result = await fetchMarkdown(env, { url: URL1, multiPage: true, ...input });
  if (!result.ok) throw new Error(result.error);
  return result;
}

beforeEach(() => {
  vi.mocked(collectLinks).mockImplementation(async (html, pageUrl) => {
    const text = typeof html === "string" ? html : new TextDecoder().decode(html);
    return [...text.matchAll(/^next: (.*)$/gm)].map(([, href]) => ({
      url: new URL(href, pageUrl).href,
      relNext: true,
    }));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.mocked(findMainContent).mockReset();
});

describe("fetchMarkdown multiPage", () => {
  it("joins the pages and tags the result once", async () => {
    const { env, run } = makeEnv();
    stubSite({
      [page(1)]: "---\ntitle: T\n---\n\n# T\n\none\n\nfooter\n\nnext: ?page=2",
      [page(2)]: "---\ntitle: T\n---\n\n# T\n\ntwo\n\nfooter\n\nnext: ?page=3",
      [page(3)]: "---\ntitle: T\n---\n\n# T\n\nthree\n\nfooter",
    });
    const result = await read({}, env);

    expect(result.markdown).toBe(
      '---\ntitle: T\ntags:\n  - "tag"\n---\n\n# T\n\none\n\nfooter\n\ntwo\n\nthree',
    );
    expect(result.multiPage).toEqual({
      pages: [page(1), page(2), page(3)],
      complete: true,
      stopReason: "no_next_page",
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("fetches one page and reports nothing when omitted", async () => {
    const fetchSpy = stubSite({ [page(1)]: "one\n\nnext: ?page=2" });
    const result = await read({ multiPage: undefined });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).not.toHaveProperty("multiPage");
  });

  it("sends the custom headers to every page", async () => {
    const fetchSpy = stubSite({ [page(1)]: "one\nnext: ?page=2", [page(2)]: "two" });
    await read({ headers: { Cookie: "a=b" } });
    expect(fetchSpy.mock.calls.map(([, init]) => init?.headers)).toEqual([
      expect.objectContaining({ Cookie: "a=b" }),
      expect.objectContaining({ Cookie: "a=b" }),
    ]);
  });

  it("truncates after joining", async () => {
    stubSite({ [page(1)]: "one\nnext: ?page=2", [page(2)]: "two" });
    const result = await read({ maxLength: 5 });
    expect(result).toMatchObject({ truncated: true, multiPage: { complete: true } });
  });

  it("does not follow rel=next to another article", async () => {
    const fetchSpy = stubSite({ [page(1)]: "one\nnext: /article/101" });
    const result = await read();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.multiPage).toMatchObject({ stopReason: "no_next_page" });
  });

  it.each([
    ["a login page", "https://example.com/login"],
    ["another host", "https://id.example.com/article/100?page=2"],
    ["the first page", URL1],
  ])("stops when the next page redirects to %s", async (_name, redirect) => {
    stubSite({
      [page(1)]: "one\nnext: ?page=2",
      [page(2)]: { redirect, body: "Sign in" },
    });
    const result = await read();
    expect(result.markdown).not.toContain("Sign in");
    expect(result.multiPage).toEqual({
      pages: [URL1],
      complete: false,
      stopReason: "redirected",
    });
  });

  it("does not use a page that redirected to a private address", async () => {
    stubSite({
      [page(1)]: "one\nnext: ?page=2",
      [page(2)]: { redirect: "http://127.0.0.1/", body: "secret" },
    });
    const result = await read();
    expect(result.markdown).not.toContain("secret");
    expect(result.multiPage).toMatchObject({ pages: [URL1], stopReason: "failed" });
  });

  it("stops when a page repeats an earlier one", async () => {
    stubSite({
      [page(1)]: "one\n\nnext: ?page=2",
      [page(2)]: "two\n\nnext: ?page=3",
      [page(3)]: "two\n\nnext: ?page=4",
    });
    const result = await read();
    expect(result.multiPage).toMatchObject({
      pages: [page(1), page(2)],
      complete: false,
      stopReason: "no_new_content",
    });
  });

  it("returns the pages read before an error", async () => {
    stubSite({ [page(1)]: "one\nnext: ?page=2", [page(2)]: { status: 503 } });
    const result = await read();
    expect(result.markdown).toContain("one");
    expect(result.multiPage).toMatchObject({
      pages: [URL1],
      complete: false,
      stopReason: "failed",
      error: expect.stringContaining("HTTP 503"),
    });
  });

  it("stops at the maximum number of pages", async () => {
    const site = Array.from({ length: MAX_PAGES + 1 }, (_, i) => [
      page(i + 1),
      `text ${i + 1}\nnext: ?page=${i + 2}`,
    ]);
    const fetchSpy = stubSite(Object.fromEntries(site));
    const result = await read();
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_PAGES);
    expect(result.multiPage).toMatchObject({ complete: false, stopReason: "max_pages" });
  });

  it("starts no page after the time limit", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetchSpy = stubSite({
      [page(1)]: "one\nnext: ?page=2",
      [page(2)]: "two\nnext: ?page=3",
    });
    const { env, toMarkdown } = makeEnv();
    const convert = toMarkdown.getMockImplementation()!;
    toMarkdown.mockImplementation(async (...args) => {
      const result = await convert(...args);
      if (toMarkdown.mock.calls.length === 2) {
        vi.setSystemTime(Date.now() + MULTI_PAGE_TIME_LIMIT);
      }
      return result;
    });
    const result = await read({}, env);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.multiPage).toMatchObject({
      pages: [page(1), page(2)],
      stopReason: "time_limit",
    });
  });

  it("uses the main content of the first page for every page", async () => {
    stubSite({ [page(1)]: "one\nnext: ?page=2", [page(2)]: "two" });
    vi.mocked(findMainContent).mockResolvedValue("article");
    const { env, toMarkdown } = makeEnv();
    const result = await read({ mainContent: true }, env);
    expect(findMainContent).toHaveBeenCalledTimes(1);
    expect(toMarkdown.mock.calls.map(([, options]) => options)).toEqual(
      Array(2).fill({ conversionOptions: { html: { cssSelector: "article" } } }),
    );
    expect(result.mainContent).toEqual({ selector: "article" });
  });

  it("resolves the links of each page against its own URL", async () => {
    stubSite({ [page(1)]: "one\nnext: ?page=2", [page(2)]: "two" });
    vi.mocked(makeLinksAbsolute).mockClear();
    await read();
    expect(vi.mocked(makeLinksAbsolute).mock.calls.map(([, url]) => url)).toEqual([
      page(1),
      page(2),
    ]);
  });

  it("applies omitJsonLd to every page, also with the selector of the first one", async () => {
    stubSite({ [page(1)]: "one\nnext: ?page=2", [page(2)]: "two" });
    vi.mocked(findMainContent).mockResolvedValue("article");
    vi.mocked(removeJsonLd).mockImplementation(
      async () => new TextEncoder().encode(`stripped ${vi.mocked(removeJsonLd).mock.calls.length}`).buffer as ArrayBuffer,
    );
    const result = await read({ mainContent: true, omitJsonLd: true });
    expect(result.markdown).toContain("stripped 1\n\nstripped 2");
  });

  it("keeps repeated text inside a page, and code blocks", async () => {
    stubSite({
      [page(1)]: "same\n\n```\ncode\n```\n\nnext: ?page=2",
      [page(2)]: "```\ncode\n```\n\nnew\n\nsame\n\nlast",
    });
    const result = await read();
    expect(result.markdown.endsWith("```\ncode\n```\n\nnew\n\nsame\n\nlast")).toBe(true);
  });
});
