import { userPreferences, type User } from "@stampcard/shared";
import type { UserRow } from "../auth/session";

export function toUser(u: UserRow): User {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    householdId: u.householdId,
    hasPassword: !!u.passwordHash,
    oidcLinked: !!u.oidcSubject,
    preferences: userPreferences.parse(u.preferences ?? {}),
    createdAt: u.createdAt.toISOString(),
  };
}
