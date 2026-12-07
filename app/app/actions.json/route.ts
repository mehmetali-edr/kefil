import { ACTION_HEADERS } from "@/lib/actions";

// Lets Blink clients map website URLs to the Action API.
export async function GET() {
  return new Response(JSON.stringify({ rules: [{ pathPattern: "/blink", apiPath: "/api/actions/vouch" }, { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" }] }), { headers: ACTION_HEADERS });
}
export const OPTIONS = GET;
