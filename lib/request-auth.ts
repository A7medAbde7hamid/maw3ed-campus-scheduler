import { headers } from "next/headers";
import { auth, type CampusRole } from "@/lib/auth";
import { hasMongoConfiguration } from "@/lib/mongodb";
import { hasMongoConfiguration } from "@/lib/mongodb";

type UserWithCampusRole = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>["user"] & {
  campusRole?: CampusRole; departmentId?: string; groupId?: string; active?: boolean;
};

export async function currentUser(): Promise<UserWithCampusRole | null> {
  if (!hasMongoConfiguration()) return null;
  if (!hasMongoConfiguration()) return null;
  const session = await auth.api.getSession({ headers: await headers() });
  const user = session?.user as UserWithCampusRole | undefined;
  return user?.active ? user : null;
}

export async function requireRoles(...roles: CampusRole[]) {
  const user = await currentUser();
  if (!user) return { user: null, status: 401 as const };
  if (roles.length && !roles.includes(user.campusRole ?? "student")) return { user: null, status: 403 as const };
  return { user, status: 200 as const };
}
