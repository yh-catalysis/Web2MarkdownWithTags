import { describe, it, expect, vi } from "vitest";
import { makeLinksAbsolute } from "../../lib/absolute-links.js";
import { findMainContent } from "../../lib/main-content.js";
import { renderMarkdown } from "../render-markdown.js";
import type { Env } from "../../lib/env.js";

const HTML = "<article>hi</article>";

vi.mock("../../lib/absolute-links.js", () => ({
  makeLinksAbsolute: vi.fn(async (html: ArrayBuffer | string) => html),
}));
vi.mock("../../lib/main-content.js", () => ({ findMainContent: vi.fn() }));
vi.mock("@cloudflare/puppeteer", () => ({
  default: {
    launch: async () => ({
      newPage: async () => ({
        goto: async () => null,
        content: async () => HTML,
        url: () => "https://www.example.com/a",
      }),
      close: async () => {},
    }),
  },
}));

describe("renderMarkdown mainContent", () => {
  it("chooses the element from the rendered HTML and converts once", async () => {
    const toMarkdown = vi
      .fn()
      .mockResolvedValue([{ format: "markdown", data: "# hi" }]);
    const run = vi.fn().mockResolvedValue({ response: "React" });
    const env = { AI: { toMarkdown, run } } as unknown as Env;
    vi.mocked(findMainContent).mockResolvedValue("article");

    const result = await renderMarkdown(env, {
      url: "https://example.com/a",
      mainContent: true,
    });

    expect(makeLinksAbsolute).toHaveBeenCalledWith(HTML, "https://www.example.com/a");
    expect(findMainContent).toHaveBeenCalledWith(HTML);
    expect(toMarkdown).toHaveBeenCalledTimes(1);
    expect(toMarkdown.mock.calls[0][1]).toEqual({
      conversionOptions: {
        html: { cssSelector: "article" },
      },
    });
    expect(result).toMatchObject({ mainContent: { selector: "article" } });
  });
});
