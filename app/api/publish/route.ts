import { NextResponse } from "next/server";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { publishNext } from "@/lib/publish";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const result = await publishNext("next");
    return NextResponse.json(result, { status: result.error ? 502 : 200 });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}
