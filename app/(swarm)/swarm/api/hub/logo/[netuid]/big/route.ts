import { serveLogo } from "../../../serve-logo";

// The same logo at 192 x 192 (logo/[netuid]/route.ts has the rules), for a subnet page's own logo and the compare page.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(_request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  return serveLogo((await ctx.params).netuid, 192);
}
