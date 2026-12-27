import { makeLinksAbsolute } from "../../../absolute-links.js";

export default {
  async fetch(request: Request): Promise<Response> {
    return new Response(
      await makeLinksAbsolute(await request.text(), "https://example.com/news/a.html?x=1"),
    );
  },
};
