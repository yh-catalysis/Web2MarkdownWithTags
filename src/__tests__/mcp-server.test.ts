import { describe, it, expect, vi, afterEach } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../mcp-server.js";
import { findMainContent } from "../lib/main-content.js";
import type { Env } from "../lib/env.js";

vi.mock("../lib/absolute-links.js", () => ({
  makeLinksAbsolute: vi.fn(async (html: ArrayBuffer | string) => html),
}));
vi.mock("../lib/main-content.js", () => ({ findMainContent: vi.fn() }));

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
  const env = { AI: { toMarkdown, run } } as unknown as Env;
  return { env, toMarkdown };
}

const clients: Client[] = [];

async function connect(env: Env): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createMcpServer(env).connect(serverTransport);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientTransport);
  clients.push(client);
  return client;
}

async function callTool(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = (result.content ?? []) as { type: string; text?: string }[];
  return { isError: result.isError === true, text: first?.text ?? "" };
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createMcpServer", () => {
  it("lists the three tools with their input schemas", async () => {
    const client = await connect(makeEnv().env);
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "convert_to_markdown",
      "fetch_markdown",
      "render_markdown",
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema).toMatchObject({
        type: "object",
        required: ["url"],
        properties: {
          url: { type: "string", format: "uri" },
          maxLength: { type: "integer", minimum: 0 },
        },
      });
    }
    const fetchTool = tools.find((tool) => tool.name === "fetch_markdown");
    expect(fetchTool?.inputSchema.properties?.headers).toMatchObject({
      type: "object",
      additionalProperties: { type: "string" },
    });
  });

  it("passes validated arguments through to fetch_markdown", async () => {
    const { env, toMarkdown } = makeEnv();
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response("<html><body><p>hi</p></body></html>", {
        headers: { "content-type": "text/html" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    const client = await connect(env);

    const result = await callTool(client, "fetch_markdown", {
      url: "https://example.com/a",
      headers: { "X-Test": "1" },
      cssSelector: "article",
    });

    expect(result.isError).toBe(false);
    expect(result.text).toContain("# hi");
    expect(fetchSpy.mock.calls[0][0]).toBe("https://example.com/a");
    expect(fetchSpy.mock.calls[0][1].headers).toMatchObject({ "X-Test": "1" });
    expect(toMarkdown.mock.calls[0][1]).toEqual({
      conversionOptions: {
        html: { cssSelector: "article" },
      },
    });
  });

  it("rejects a header value that is not a string before fetching", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const client = await connect(makeEnv().env);

    const result = await callTool(client, "fetch_markdown", {
      url: "https://example.com/",
      headers: { "X-Test": 1 },
    });

    expect(result.isError).toBe(true);
    expect(result.text).toContain("headers");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects a malformed URL before fetching", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const client = await connect(makeEnv().env);

    const result = await callTool(client, "fetch_markdown", { url: "not-a-url" });

    expect(result.isError).toBe(true);
    expect(result.text).toContain("url");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("tag notice", () => {
  async function fetchWith(run: ReturnType<typeof vi.fn>) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html><body><p>hi</p></body></html>", {
          headers: { "content-type": "text/html" },
        }),
      ),
    );
    const client = await connect(makeEnv(run).env);
    return callTool(client, "fetch_markdown", { url: "https://example.com/" });
  }

  it("adds no notice when tags were generated", async () => {
    const result = await fetchWith(
      vi.fn().mockResolvedValue({ response: "React, Zenn" }),
    );

    expect(result.isError).toBe(false);
    expect(result.text).toContain('  - "React"');
    expect(result.text).not.toContain("Note:");
  });

  it("adds a notice when the model returned no tags", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await fetchWith(vi.fn().mockResolvedValue({ response: "" }));

    expect(result.isError).toBe(false);
    expect(result.text).toContain("# hi");
    expect(result.text.trimEnd().split("\n").at(-1)).toMatch(
      /^Note: the tag model returned no usable tags/,
    );
  });

  it("adds a notice with the error when the model call failed, without isError", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await fetchWith(
      vi.fn().mockRejectedValue(new Error("4006: daily free allocation exceeded")),
    );

    expect(result.isError).toBe(false);
    expect(result.text).toContain("# hi");
    const lastLine = result.text.trimEnd().split("\n").at(-1);
    expect(lastLine).toMatch(/^Note: tag generation failed/);
    expect(lastLine).toContain("4006: daily free allocation exceeded");
  });
});

describe("main content notice", () => {
  async function fetchMain(selector: string | null) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<p>hi</p>", { headers: { "content-type": "text/html" } }),
      ),
    );
    vi.mocked(findMainContent).mockResolvedValueOnce(selector);
    const run = vi.fn().mockResolvedValue({ response: "React" });
    const client = await connect(makeEnv(run).env);
    return callTool(client, "fetch_markdown", {
      url: "https://example.com/",
      mainContent: true,
    });
  }

  it("adds no notice when an element was chosen", async () => {
    expect((await fetchMain("article")).text).not.toContain("Note:");
  });

  it("adds a notice without isError when the whole page was converted", async () => {
    const result = await fetchMain(null);
    expect(result.isError).toBe(false);
    expect(result.text.split("\n").at(-1)).toMatch(/^Note: no <article> or <main>/);
  });
});
