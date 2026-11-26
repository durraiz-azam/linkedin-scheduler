import { Db, MongoClient } from "mongodb";

const globalForMongo = globalThis as typeof globalThis & {
  daylineMongo?: Promise<MongoClient>;
};

let indexesReady = false;

export function databaseConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI);
}

export function unwrap<T>(result: unknown): T | null {
  if (!result || typeof result !== "object") return null;
  const record = result as Record<string, unknown>;
  if ("value" in record && ("ok" in record || "lastErrorObject" in record)) {
    return (record.value as T | null) ?? null;
  }
  return result as T;
}

export async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!globalForMongo.daylineMongo) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
    globalForMongo.daylineMongo = client.connect();
  }
  const client = await globalForMongo.daylineMongo;
  const db = client.db(process.env.MONGODB_DB || "dayline");
  if (!indexesReady) {
    await db.collection("posts").createIndex({ status: 1, scheduledAt: 1 });
    await db.collection("posts").createIndex({ order: 1 });
    indexesReady = true;
  }
  return db;
}
