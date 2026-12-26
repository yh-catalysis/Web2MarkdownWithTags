import { countText } from "../../../count-text.js";
import { decodeHtml } from "../../../decode-html.js";

export default {
  async fetch(request: Request): Promise<Response> {
    const html = decodeHtml(
      await request.arrayBuffer(),
      request.headers.get("content-type"),
    );
    return Response.json(await countText(html));
  },
};
