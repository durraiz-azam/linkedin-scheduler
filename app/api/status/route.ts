import { NextResponse } from "next/server";
import { databaseConfigured, getDb } from "@/lib/db";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { linkedInAppConfigured } from "@/lib/linkedin";
import { posts, settings } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await unauthorized();
  if (denied) return denied;

  const ready = {
    database: false,
    linkedinApp: linkedInAppConfigured(),
    databaseError: databaseConfigured() ? undefined : "MONGODB_URI is not set",
  };

  if (!databaseConfigured()) {
    return NextResponse.json({ ready, account: null, schedule: null, posts: [] });
  }

  try {
    const db = await getDb();
    const stored = await settings(db).findOne({ _id: "app" });
    const list = await posts(db)
      .find({}, { projection: { image: 0 } })
      .sort({ order: 1 })
      .toArray();

    return NextResponse.json({
      ready: { ...ready, database: true, databaseError: undefined },
      account: stored?.linkedin
        ? { name: stored.linkedin.name, expiresAt: stored.linkedin.expiresAt }
        : null,
      schedule: stored?.schedule || null,
      posts: list.map((post) => ({
        id: post._id.toString(),
        caption: post.caption,
        filename: post.filename,
        order: post.order,
        status: post.status,
        scheduledAt: post.scheduledAt,
        postedAt: post.postedAt || null,
        error: post.error || null,
      })),
    });
  } catch (error) {
    return NextResponse.json({
      ready: { ...ready, database: false, databaseError: safeMessage(error) },
      account: null,
      schedule: null,
      posts: [],
    });
  }
}
