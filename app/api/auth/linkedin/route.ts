import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { unauthorized } from "@/lib/guard";
import { authorizationUrl, linkedInAppConfigured } from "@/lib/linkedin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await unauthorized();
  if (denied) return denied;
  if (!linkedInAppConfigured()) {
    return NextResponse.json(
      { error: "LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET are not set." },
      { status: 503 },
    );
  }

  const state = randomBytes(16).toString("hex");
  const origin = new URL(request.url).origin;
  const response = NextResponse.redirect(authorizationUrl(origin, state));
  response.cookies.set("dayline_li_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });
  return response;
}
