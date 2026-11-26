import { Binary } from "mongodb";
import { NextResponse } from "next/server";
import { getDb, unwrap } from "@/lib/db";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { posts } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await unauthorized();
  if (denied) return denied;
  return NextResponse.json({ error: "Use the queue on the home page." }, { status: 405 });
}

export async function POST(request: Request) {
  const denied = await unauthorized();
  if (denied) return denied;

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an image." }, { status: 400 });
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "That file is not an image." }, { status: 400 });
    }
    if (file.size > 4_000_000) {
      return NextResponse.json({ error: "Each image needs to stay under 4 MB." }, { status: 400 });
    }

    const caption = String(form.get("caption") || "").slice(0, 3000);
    const buffer = Buffer.from(await file.arrayBuffer());
    const db = await getDb();
    const collection = posts(db);
    const count = await collection.countDocuments();
    if (count >= 500) {
      return NextResponse.json({ error: "The queue holds 500 posts." }, { status: 400 });
    }

    const counter = unwrap<{ n?: number }>(
      await db.collection<{ _id: string; n: number }>("counters").findOneAndUpdate(
        { _id: "posts" },
        { $inc: { n: 1 } },
        { upsert: true, returnDocument: "after" },
      ),
    );
    const filename = (file.name || "photo.jpg").replace(/[^\w.\- ]+/g, "").slice(0, 80) || "photo.jpg";
    const inserted = await collection.insertOne({
      caption,
      image: new Binary(buffer),
      mime: file.type || "image/jpeg",
      filename,
      order: counter?.n || count + 1,
      status: "queued",
      scheduledAt: null,
      createdAt: new Date(),
      postedAt: null,
      error: null,
    });

    return NextResponse.json({ id: inserted.insertedId.toString() });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}
