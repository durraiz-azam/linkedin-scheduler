import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { posts, settings, type PostStatus } from "@/lib/models";
import { assertTimeZone, planDates } from "@/lib/schedule";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OPEN: PostStatus[] = ["queued", "scheduled", "failed"];

export async function POST(request: Request) {
  const denied = await unauthorized();
  if (denied) return denied;

  const body = (await request.json().catch(() => ({}))) as {
    startDate?: string;
    hour?: number;
    timeZone?: string;
    days?: number;
  };
  const startDate = String(body.startDate || "");
  const hour = Number(body.hour);
  const days = Number(body.days);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return NextResponse.json({ error: "Choose a start date." }, { status: 400 });
  }
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    return NextResponse.json({ error: "Choose an hour from 0 to 23." }, { status: 400 });
  }
  if (!Number.isInteger(days) || days < 1 || days > 3660) {
    return NextResponse.json({ error: "Days need to be between 1 and 3660." }, { status: 400 });
  }

  try {
    const timeZone = assertTimeZone(String(body.timeZone || "Asia/Karachi"));
    const db = await getDb();
    const collection = posts(db);
    const pending = await collection.find({ status: { $in: OPEN } }).sort({ order: 1 }).toArray();
    if (pending.length === 0) {
      return NextResponse.json({ error: "Add a post before scheduling." }, { status: 400 });
    }
    const dates = planDates(pending.length, days, startDate, hour, timeZone);
    await Promise.all(
      pending.map((post, index) =>
        collection.updateOne(
          { _id: post._id },
          { $set: { scheduledAt: dates[index], status: "scheduled", error: null } },
        ),
      ),
    );
    await settings(db).updateOne(
      { _id: "app" },
      { $set: { schedule: { startDate, hour, timeZone, days } } },
      { upsert: true },
    );
    return NextResponse.json({
      scheduled: pending.length,
      first: dates[0],
      last: dates[dates.length - 1],
    });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}
