import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { publishNext } from "@/lib/publish";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await unauthorized();
  if (denied) return denied;
  const { id } = await context.params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Unknown post." }, { status: 404 });

  try {
    const result = await publishNext({ id });
    return NextResponse.json(result, { status: result.error ? 502 : 200 });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}
