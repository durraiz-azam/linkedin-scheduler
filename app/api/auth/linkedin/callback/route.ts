import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { safeMessage } from "@/lib/errors";
import { exchangeCode } from "@/lib/linkedin";
import { readSession, SESSION_COOKIE } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const jar = await cookies();
  const signedIn = await readSession(jar.get(SESSION_COOKIE)?.value);
  if (!signedIn) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const linkedInError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (linkedInError) {
    return NextResponse.redirect(`${origin}/?linkedin=${encodeURIComponent(linkedInError)}`);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = jar.get("dayline_li_state")?.value;
  if (!code || !state || !expected || state !== expected) {
    return NextResponse.redirect(
      `${origin}/?linkedin=${encodeURIComponent("The LinkedIn sign-in could not be confirmed. Press Connect again.")}`,
    );
  }

  try {
    await exchangeCode(origin, code);
  } catch (error) {
    return NextResponse.redirect(`${origin}/?linkedin=${encodeURIComponent(safeMessage(error))}`);
  }

  const response = NextResponse.redirect(`${origin}/?linkedin=connected`);
  response.cookies.set("dayline_li_state", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
