import { removeJsonLd } from "../../../remove-json-ld.js";

export default {
  async fetch(request: Request): Promise<Response> {
    return new Response(await removeJsonLd(await request.text()));
  },
};
