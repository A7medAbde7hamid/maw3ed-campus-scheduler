import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
const options = {};
let clientPromise: Promise<MongoClient> | null = null;

if (uri) {
  const client = new MongoClient(uri, options);
  clientPromise = client.connect();
}

export async function getDatabase() {
  if (!clientPromise) return null;
  const client = await clientPromise;
  return client.db(process.env.MONGODB_DB || "maw3ed");
}

export function hasMongoConfiguration() {
  return Boolean(uri);
}
