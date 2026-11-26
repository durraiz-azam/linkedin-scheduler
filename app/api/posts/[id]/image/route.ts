import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { unauthorized } from "@/lib/guard";
import { imageBuffer, posts } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await unauthorized();
  if (denied) return denied;
  const { id } = await context.params;
  if (!ObjectId.isValid(id)) return new NextResponse("Not found", { status: 404 });

  const db = await getDb();
  const post = await posts(db).findOne(
    { _id: new ObjectId(id) },
    { projection: { image: 1, mime: 1 } },
  );
  if (!post) return new NextResponse("Not found", { status: 404 });

  const bytes = imageBuffer(post.image);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": post.mime || "image/jpeg",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
