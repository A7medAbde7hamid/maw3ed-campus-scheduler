import { betterAuth } from "better-auth/minimal";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { admin } from "better-auth/plugins";
import { MongoClient } from "mongodb";

const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/maw3ed";
const mongo = new MongoClient(mongoUri);
const database = mongo.db(process.env.MONGODB_DB || "maw3ed");

export const auth = betterAuth({
  appName: "مَوعد | كلية حلوان التكنولوجية الدولية",
  baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET || (process.env.NODE_ENV === "production" ? "" : "development-only-change-me-before-deployment-32chars"),
  database: mongodbAdapter(database, { client: mongo }),
  emailAndPassword: { enabled: true, disableSignUp: false, minPasswordLength: 12 },
  plugins: [admin()],
  user: {
    additionalFields: {
      campusRole: { type: "string", required: true, defaultValue: "student", input: false },
      departmentId: { type: "string", required: false, input: false },
      groupId: { type: "string", required: false, input: false },
      active: { type: "boolean", required: true, defaultValue: true, input: false },
    },
  },
  advanced: { database: { generateId: "uuid" }, cookiePrefix: "maw3ed" },
});

export type CampusRole = "system_admin" | "department_head" | "schedule_coordinator" | "student";

export type CampusSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
