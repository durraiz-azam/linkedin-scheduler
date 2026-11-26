import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { safeMessage } from "@/lib/errors";
import { publishNext } from "@/lib/publish";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function allowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") || "";
  const got = header.replace(/^Bearer\s+/i, "");
  if (!secret || !got) return false;
  const left = createHash("sha256").update(got).digest();
  const right = createHash("sha256").update(secret).digest();
  return timingSafeEqual(left, right);
}

async function run(request: Request) {
  if (!allowed(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await publishNext("due");
    if (result.error) return NextResponse.json(result, { status: 502 });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
