import { afterEach, describe, expect, it, vi } from "vitest";
import { countText, type TextCounts } from "../count-text.js";
import { chooseSelector, findMainContent } from "../main-content.js";

vi.mock("../count-text.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../count-text.js")>()),
  countText: vi.fn(),
}));

function counts(
  page: number,
  article: [elements: number, textLength: number],
  main: [elements: number, textLength: number],
): TextCounts {
  return {
    page,
    article: { elements: article[0], textLength: article[1] },
    main: { elements: main[0], textLength: main[1] },
  };
}

const MAIN = 'main, [role="main"]';

describe("chooseSelector", () => {
  it.each([
    ["a single article with half of the text", counts(100, [1, 50], [1, 90]), "article"],
    ["main when the article holds too little", counts(100, [1, 49], [1, 50]), MAIN],
    ["main when there are several articles", counts(100, [3, 90], [1, 95]), MAIN],
    ["main when the only article has no text", counts(100, [1, 0], [1, 70]), MAIN],
    ["the whole page when neither holds enough", counts(100, [1, 10], [1, 49]), null],
    ["the whole page when only related articles match", counts(100, [2, 60], [0, 0]), null],
    ["the whole page when there is no candidate", counts(100, [0, 0], [0, 0]), null],
    ["the whole page when there is no text", counts(0, [1, 0], [1, 0]), null],
  ])("chooses %s", (_name, input, expected) => {
    expect(chooseSelector(input)).toBe(expected);
  });
});

describe("findMainContent", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("falls back to the whole page when counting fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(countText).mockImplementationOnce(() => {
      throw new Error("bad charset");
    });
    expect(await findMainContent("<p>x</p>")).toBeNull();
  });
});
