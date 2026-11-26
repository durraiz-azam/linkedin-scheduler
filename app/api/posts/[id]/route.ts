import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { posts } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const denied = await unauthorized();
  if (denied) return denied;
  const { id } = await context.params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Unknown post." }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as { caption?: string };
  const caption = String(body.caption || "").slice(0, 3000);
  try {
    const db = await getDb();
    const result = await posts(db).updateOne({ _id: new ObjectId(id) }, { $set: { caption } });
    if (!result.matchedCount) return NextResponse.json({ error: "Unknown post." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const denied = await unauthorized();
  if (denied) return denied;
  const { id } = await context.params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Unknown post." }, { status: 404 });
  try {
    const db = await getDb();
    await posts(db).deleteOne({ _id: new ObjectId(id) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}
