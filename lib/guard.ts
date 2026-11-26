import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession, SESSION_COOKIE } from "./session";

export async function unauthorized(): Promise<NextResponse | null> {
  const jar = await cookies();
  const ok = await readSession(jar.get(SESSION_COOKIE)?.value);
  if (ok) return null;
  return NextResponse.json({ error: "Sign in required" }, { status: 401 });
}
