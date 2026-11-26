import { Binary, Collection, Db } from "mongodb";

export type PostStatus = "queued" | "scheduled" | "posting" | "posted" | "failed";

export type PostDoc = {
  caption: string;
  image: Binary;
  mime: string;
  filename: string;
  order: number;
  status: PostStatus;
  scheduledAt: Date | null;
  createdAt: Date;
  postedAt?: Date | null;
  postingAt?: Date | null;
  error?: string | null;
  linkedinId?: string | null;
};

export type LinkedInAccount = {
  accessTokenEnc: string;
  refreshTokenEnc?: string | null;
  expiresAt: Date;
  personUrn: string;
  name: string;
};

export type ScheduleSettings = {
  startDate: string;
  hour: number;
  timeZone: string;
  days: number;
};

export type SettingsDoc = {
  _id: "app";
  linkedin?: LinkedInAccount | null;
  schedule?: ScheduleSettings | null;
};

export function posts(db: Db): Collection<PostDoc> {
  return db.collection<PostDoc>("posts");
}

export function settings(db: Db): Collection<SettingsDoc> {
  return db.collection<SettingsDoc>("settings");
}

export function imageBuffer(image: Binary | Buffer): Buffer {
  if (Buffer.isBuffer(image)) return image;
  return Buffer.from(image.buffer);
}
