import { describe, it, expect, vi, afterEach } from "vitest";
import { api } from "../api.js";
import { findMainContent } from "../../lib/main-content.js";
import { collectLinks } from "../../lib/page-links.js";
import type { Env } from "../../lib/env.js";

vi.mock("../../lib/absolute-links.js", () => ({
  makeLinksAbsolute: vi.fn(async (html: ArrayBuffer | string) => html),
}));
vi.mock("../../lib/page-links.js", () => ({ collectLinks: vi.fn() }));
vi.mock("../../lib/main-content.js", () => ({ findMainContent: vi.fn() }));

function makeEnv(
  run: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({ response: "" }),
) {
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
  return { AI: { toMarkdown, run } } as unknown as Env;
}

function postFetch(body: unknown, env: Env = makeEnv()) {
  return api.request(
    "/fetch",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    env,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /fetch", () => {
  it("returns the Markdown for a valid request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html><body><p>hi</p></body></html>", {
          headers: { "content-type": "text/html" },
        }),
      ),
    );

    const res = await postFetch({
      url: "https://example.com/a",
      headers: { "X-Test": "1" },
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as { markdown: string };
    expect(json.markdown).toContain("# hi");
  });

  it("rejects a header value that is not a string with 400 before fetching", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await postFetch({
      url: "https://example.com/",
      headers: { "X-Test": 1 },
    });

    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: { message: string } };
    expect(json.error.message).not.toBe("");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("metadata.tags", () => {
  type Body = {
    markdown: string;
    metadata: {
      originalLength: number;
      truncated: boolean;
      tags: { status: string; error?: string };
    };
  };

  function stubPage() {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html><body><p>hi</p></body></html>", {
          headers: { "content-type": "text/html" },
        }),
      ),
    );
  }

  it("is ok when the model returns tags", async () => {
    stubPage();
    const run = vi.fn().mockResolvedValue({ response: "React, Zenn" });
    const res = await postFetch({ url: "https://example.com/" }, makeEnv(run));

    expect(res.status).toBe(200);
    const json = (await res.json()) as Body;
    expect(json.metadata.tags).toEqual({ status: "ok" });
    expect(json.markdown).toContain('  - "React"');
  });

  it("is empty when the model returns no tags", async () => {
    stubPage();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await postFetch({ url: "https://example.com/" });

    expect(res.status).toBe(200);
    const json = (await res.json()) as Body;
    expect(json.metadata.tags).toEqual({ status: "empty" });
    expect(json.markdown).toContain("tags: []");
  });

  it("is failed with the error when the model call fails, and the Markdown is still returned", async () => {
    stubPage();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi
      .fn()
      .mockRejectedValue(new Error("4006: daily free allocation exceeded"));
    const res = await postFetch(
      { url: "https://example.com/", maxLength: 10 },
      makeEnv(run),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as Body;
    expect(json.metadata).toMatchObject({
      truncated: true,
      tags: {
        status: "failed",
        error: "4006: daily free allocation exceeded",
      },
    });
    expect(Object.keys(json)).toEqual(["markdown", "metadata"]);
  });
});

describe("metadata.mainContent", () => {
  async function metadataFor(body: Record<string, unknown>) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<p>hi</p>", { headers: { "content-type": "text/html" } }),
      ),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await postFetch({ url: "https://example.com/", ...body });
    expect(res.status).toBe(200);
    return ((await res.json()) as { metadata: Record<string, unknown> }).metadata;
  }

  it.each(["article", null])("reports the selector %s", async (selector) => {
    vi.mocked(findMainContent).mockResolvedValueOnce(selector);
    const metadata = await metadataFor({ mainContent: true, maxLength: 5 });
    expect(metadata).toMatchObject({ truncated: true, mainContent: { selector } });
  });

  it("is absent when mainContent is omitted", async () => {
    expect(await metadataFor({})).not.toHaveProperty("mainContent");
  });
});

describe("metadata.multiPage", () => {
  async function metadataFor(body: Record<string, unknown>) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<p>hi</p>", { headers: { "content-type": "text/html" } }),
      ),
    );
    vi.mocked(collectLinks).mockResolvedValue([]);
    const res = await postFetch({ url: "https://example.com/", ...body });
    expect(res.status).toBe(200);
    return ((await res.json()) as { metadata: Record<string, unknown> }).metadata;
  }

  it("reports the pages that were read", async () => {
    expect(await metadataFor({ multiPage: true })).toMatchObject({
      multiPage: {
        pages: ["https://example.com/"],
        complete: true,
        stopReason: "no_next_page",
      },
    });
  });

  it("is absent when multiPage is omitted", async () => {
    expect(await metadataFor({})).not.toHaveProperty("multiPage");
  });
});
