import { ObjectId, type WithId } from "mongodb";
import { getDb, unwrap } from "./db";
import { safeMessage } from "./errors";
import { accessToken, getAccount, publishImagePost } from "./linkedin";
import { imageBuffer, posts, type PostDoc } from "./models";

export type PublishMode = "due" | "next" | { id: string };

export async function publishNext(
  mode: PublishMode,
): Promise<{ published: boolean; id?: string; reason?: string; error?: string }> {
  const db = await getDb();
  const collection = posts(db);
  const staleBefore = new Date(Date.now() - 10 * 60 * 1000);
  await collection.updateMany(
    { status: "posting", postingAt: { $lt: staleBefore } },
    { $set: { status: "scheduled" } },
  );

  const now = new Date();
  const filter =
    typeof mode === "object"
      ? { _id: new ObjectId(mode.id), status: { $in: ["queued", "scheduled", "failed"] as PostDoc["status"][] } }
      : mode === "due"
        ? { status: "scheduled" as const, scheduledAt: { $lte: now } }
        : { status: "scheduled" as const };

  const claimed = unwrap<WithId<PostDoc>>(
    await collection.findOneAndUpdate(
      filter,
      { $set: { status: "posting", postingAt: now, error: null } },
      { sort: { scheduledAt: 1, order: 1 } },
    ),
  );

  if (!claimed) {
    return { published: false, reason: mode === "due" ? "Nothing is due" : "Nothing is scheduled" };
  }

  try {
    const account = await getAccount();
    if (!account) throw new Error("Connect LinkedIn before posting");
    const token = await accessToken(account);
    const linkedinId = await publishImagePost({
      account,
      token,
      caption: claimed.caption,
      image: imageBuffer(claimed.image),
      mime: claimed.mime,
    });
    await collection.updateOne(
      { _id: claimed._id },
      { $set: { status: "posted", postedAt: new Date(), linkedinId, error: null } },
    );
    return { published: true, id: claimed._id.toString() };
  } catch (error) {
    const message = safeMessage(error);
    await collection.updateOne(
      { _id: claimed._id },
      { $set: { status: "failed", error: message } },
    );
    return { published: false, id: claimed._id.toString(), error: message };
  }
}
