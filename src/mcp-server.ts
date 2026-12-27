import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { z } from "zod";
import type { Env } from "./lib/env.js";
import { fetchMarkdown } from "./services/fetch-markdown.js";
import { renderMarkdown } from "./services/render-markdown.js";
import { convertToMarkdown } from "./services/convert-to-markdown.js";
import type { MainContentStatus, MultiPageStatus, ServiceResult, TagStatus } from "./services/types.js";

function tagNotice(tags: TagStatus | undefined): string | undefined {
  if (!tags || tags.status === "ok") return undefined;
  if (tags.status === "empty") {
    return "Note: the tag model returned no usable tags, so the frontmatter has `tags: []`.";
  }
  return `Note: tag generation failed (${tags.error ?? "unknown error"}), so the frontmatter has \`tags: []\`. The Workers AI daily free allocation or a rate limit may have been reached.`;
}

function mainContentNotice(mainContent: MainContentStatus | undefined): string | undefined {
  if (!mainContent || mainContent.selector !== null) return undefined;
  return "Note: no <article> or <main> element held most of the text, so the whole page was converted. Set cssSelector to extract the main content.";
}

function multiPageNotice(multiPage: MultiPageStatus | undefined): string | undefined {
  if (!multiPage || multiPage.complete) return undefined;
  const reason = multiPage.error ? `${multiPage.stopReason}: ${multiPage.error}` : multiPage.stopReason;
  return `Note: the article may continue. Only ${multiPage.pages.length} page(s) were joined (${reason}); the last one is ${multiPage.pages.at(-1)}.`;
}

function toMcpResult(result: ServiceResult) {
  if (!result.ok) {
    return { content: [{ type: "text" as const, text: result.error }], isError: true };
  }
  const notices = [
    mainContentNotice(result.mainContent),
    multiPageNotice(result.multiPage),
    tagNotice(result.tags),
  ].filter((notice) => notice !== undefined);
  const text = [result.markdown, ...notices].join("\n\n");
  return { content: [{ type: "text" as const, text }] };
}

export function createMcpServer(env: Env): McpServer {
  const server = new McpServer(
    { name: "web2markdown", version: "1.0.0" },
    { jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
  );

  server.tool(
    "fetch_markdown",
    "Fetch a web page and convert its HTML to Markdown using Cloudflare Workers AI. Best for static pages. Does not execute JavaScript \u2014 use render_markdown for SPAs.",
    {
      url: z.string().url().describe("The URL of the web page to convert to Markdown"),
      headers: z.record(z.string(), z.string()).optional().describe("Optional custom HTTP headers for the fetch request (e.g. Cookie, Authorization)"),
      maxLength: z.number().int().min(0).optional().describe("Maximum character length of returned Markdown. 0 or omitted means no limit."),
      cssSelector: z.string().optional().describe("CSS selector to extract only the main content (e.g. 'article'). When omitted, only header/footer/head are stripped."),
      mainContent: z.boolean().optional().describe("Choose the element that holds the main content (<article> or <main>) automatically, and convert only that. Falls back to the whole page when neither holds most of the text. Ignored when cssSelector is set."),
      omitJsonLd: z.boolean().optional().describe("Leave out the JSON-LD (structured data such as the author and the dates) that is otherwise appended to the Markdown as a JSON code block."),
      multiPage: z.boolean().optional().describe("When the article is split into pages (e.g. ?page=2), fetch the pages that follow the URL, up to 10 in total, and return them as one Markdown document."),
    },
    async (input) => toMcpResult(await fetchMarkdown(env, input)),
  );

  server.tool(
    "render_markdown",
    "Render a web page in a headless browser and convert it to Markdown using Cloudflare Browser Rendering. Use this for JavaScript-heavy SPAs and dynamic content that fetch_markdown cannot handle. Rate limits: Free tier 6 req/min, 10 min/day.",
    {
      url: z.string().url().describe("The URL of the web page to render and convert to Markdown"),
      waitForSelector: z.string().optional().describe("CSS selector to wait for before extracting content (e.g. '#main-content')"),
      maxLength: z.number().int().min(0).optional().describe("Maximum character length of returned Markdown. 0 or omitted means no limit."),
      cssSelector: z.string().optional().describe("CSS selector to extract only the main content (e.g. 'article'). When omitted, only header/footer/head are stripped."),
      mainContent: z.boolean().optional().describe("Choose the element that holds the main content (<article> or <main>) automatically, and convert only that. Falls back to the whole page when neither holds most of the text. Ignored when cssSelector is set."),
      omitJsonLd: z.boolean().optional().describe("Leave out the JSON-LD (structured data such as the author and the dates) that is otherwise appended to the Markdown as a JSON code block."),
    },
    async (input) => toMcpResult(await renderMarkdown(env, input)),
  );

  server.tool(
    "convert_to_markdown",
    "Download a document (PDF, image, Office doc, CSV, XML) from a URL and convert it to Markdown using Cloudflare Workers AI. Supported formats: PDF, JPEG, PNG, WebP, SVG, DOCX, XLSX, PPTX, CSV, XML, ODT, ODS, ODP.",
    {
      url: z.string().url().describe("URL of the document to download and convert"),
      filename: z.string().optional().describe("Override filename (with extension) for MIME type detection. If omitted, derived from URL."),
      maxLength: z.number().int().min(0).optional().describe("Maximum character length of returned Markdown. 0 or omitted means no limit."),
    },
    async (input) => toMcpResult(await convertToMarkdown(env, input)),
  );

  return server;
}
