import { collectLinks } from "../../../page-links.js";

export default {
  async fetch(request: Request): Promise<Response> {
    return Response.json(
      await collectLinks(await request.text(), "https://example.com/news/story.html"),
    );
  },
};
