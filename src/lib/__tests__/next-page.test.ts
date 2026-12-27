import { describe, expect, it } from "vitest";
import { findNextPage, isCurrentPage, startArticle } from "../next-page.js";
import type { PageLink } from "../page-links.js";

const toLinks = (from: string, hrefs: string[], relNext = false): PageLink[] =>
  hrefs.map((href) => ({ url: new URL(href, from).href, relNext }));

function nextUrl(from: string, hrefs: string[], declared: string[] = []) {
  const links = [...toLinks(from, hrefs), ...toLinks(from, declared, true)];
  return findNextPage(startArticle(from, links), links)?.url ?? null;
}

describe("findNextPage", () => {
  it.each([
    ["https://e.com/article/182240", "?page=2"],
    ["https://e.com/a/20060801/244929/", "/a/20060801/244929/?P=2"],
    ["https://e.com/article/detail/48384", "/article/detail/48384?p=2"],
    ["https://e.com/elem/000/004/4205741/", "/elem/000/004/4205741/2/"],
    ["https://e.com/archives/179823", "/archives/179823/2"],
    ["https://e.com/my-long-post/", "/my-long-post/page/2/"],
    ["https://e.com/articles/95425", "/articles/95425/page2"],
    ["https://e.com/02/05/news067.html", "news067_2.html"],
    ["https://e.com/column/004885.html", "004885-2.html"],
    ["https://e.com/02/05/news067.html", "news067%5F2.html"],
    ["https://e.com/articles/439092?display=b", "/articles/439092?page=2"],
    ["https://e.com/view.php?id=5", "/view.php?id=5&page=2"],
  ])("follows from %s to %s", (from, href) => {
    expect(nextUrl(from, ["/", "/other/1", href, "?page=3"])).toBe(
      new URL(href, from).href,
    );
  });

  it.each([
    ["https://e.com/a/1?page=2", "/a/1?page=3"],
    ["https://e.com/a/1?P=2&x=y", "/a/1?P=3&x=y"],
    ["https://e.com/a/1/page/9/", "/a/1/page/10/"],
    ["https://e.com/a/1?page=1", "/a/1?page=2"],
  ])("goes on from the page in the requested URL %s", (from, href) => {
    expect(nextUrl(from, [href])).toBe(new URL(href, from).href);
  });

  it("goes on from story_2.html only when the page links to story.html", () => {
    const from = "https://e.com/news043_2.html";
    expect(nextUrl(from, ["news043_3.html"])).toBeNull();
    expect(nextUrl(from, ["news043.html", "news043_3.html"])).toBe(
      "https://e.com/news043_3.html",
    );
  });

  it.each([
    ["another article", "https://e.com/news/100", "/news/101"],
    ["an article whose ID follows", "https://e.com/tips/tips_162.html", "/tips/tips_163.html"],
    ["a WordPress ID", "https://e.com/?p=123", "/?p=124"],
    ["a page of a list", "https://e.com/news", "/news/2"],
    ["another host", "https://e.com/a/1", "https://x.e.com/a/1?page=2"],
    ["a script without its ID", "https://e.com/view.php?id=5", "/view.php?page=2"],
    ["another parameter", "https://e.com/a/1", "/a/1?page=2&sort=new"],
    ["a page that is skipped", "https://e.com/a/1", "/a/1?page=3"],
    ["another scheme", "https://e.com/a/1", "javascript:void(0)"],
  ])("does not follow %s", (_name, from, href) => {
    expect(nextUrl(from, [href])).toBeNull();
    // Except for the list, rel="next" does not make it the same article.
    if (href !== "/news/2") expect(nextUrl(from, [], [href])).toBeNull();
  });

  it("accepts a bare number below a plain path when declared as next", () => {
    expect(nextUrl("https://e.com/story", [], ["/story/2"])).toBe(
      "https://e.com/story/2",
    );
  });

  it("stops when links in two styles match, unless one is declared", () => {
    const from = "https://e.com/a/1";
    const hrefs = ["/a/1/2", "/a/1?page=2"];
    expect(nextUrl(from, hrefs)).toBeNull();
    expect(nextUrl(from, hrefs, ["/a/1?page=2"])).toBe("https://e.com/a/1?page=2");
  });

  it("does not move from https to http", () => {
    expect(nextUrl("https://e.com/a/1", ["http://e.com/a/1?page=2"])).toBe(
      "https://e.com/a/1?page=2",
    );
    expect(nextUrl("http://e.com/a/1", ["https://e.com/a/1?page=2"])).toBe(
      "https://e.com/a/1?page=2",
    );
  });

  it("keeps the style of the second page", () => {
    const from = "https://e.com/a/1";
    const second = findNextPage(startArticle(from, []), toLinks(from, ["/a/1/2"]));
    const third = toLinks(from, ["/a/1?page=3", "/a/1/3"]);
    expect(findNextPage(second!.article, third)?.url).toBe("https://e.com/a/1/3");
  });
});

describe("isCurrentPage", () => {
  const from = "https://e.com/a/1";
  const { article } = findNextPage(
    startArticle(from, []),
    toLinks(from, ["/a/1/2"]),
  )!;

  it.each([
    ["https://e.com/a/1/2", true],
    ["https://e.com/a/1/2/", true],
    ["https://e.com/a/1", false],
    ["https://e.com/login?return=/a/1/2", false],
    ["https://id.e.com/a/1/2", false],
  ])("%s: %s", (url, expected) => {
    expect(isCurrentPage(url, article)).toBe(expected);
  });
});
