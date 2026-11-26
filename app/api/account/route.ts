import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { safeMessage } from "@/lib/errors";
import { unauthorized } from "@/lib/guard";
import { settings } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE() {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const db = await getDb();
    await settings(db).updateOne({ _id: "app" }, { $set: { linkedin: null } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: safeMessage(error) }, { status: 500 });
  }
}
