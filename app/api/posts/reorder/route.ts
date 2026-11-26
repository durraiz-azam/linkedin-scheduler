import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { posts } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await unauthorized();
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { id?: string; direction?: string };
  if (!body.id || !ObjectId.isValid(body.id)) {
    return NextResponse.json({ error: "Unknown post." }, { status: 404 });
  }
  if (body.direction !== "up" && body.direction !== "down") {
    return NextResponse.json({ error: "Direction needs to be up or down." }, { status: 400 });
  }

  try {
    const db = await getDb();
    const collection = posts(db);
    const ordered = await collection.find({}, { projection: { order: 1 } }).sort({ order: 1 }).toArray();
    const index = ordered.findIndex((post) => post._id.toString() === body.id);
    const target = body.direction === "up" ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= ordered.length) return NextResponse.json({ ok: true });

    const next = ordered.slice();
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await Promise.all(
      next.map((post, position) => collection.updateOne({ _id: post._id }, { $set: { order: position + 1 } })),
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}
