import { countText } from "../../../count-text.js";

export default {
  async fetch(request: Request): Promise<Response> {
    const contentType = request.headers.get("content-type") ?? "text/html";
    return Response.json(await countText(await request.arrayBuffer(), contentType));
  },
};
