export const ROLES = ["ADMIN", "MEMBER", "VIEWER"] as const
export type Role = (typeof ROLES)[number]

export type Permission = "finance:read" | "finance:write" | "admin:read" | "admin:manage-roles"

const GRANTS: Record<Role, readonly Permission[]> = {
  VIEWER: ["finance:read"],
  MEMBER: ["finance:read", "finance:write"],
  ADMIN: ["finance:read", "finance:write", "admin:read", "admin:manage-roles"],
}

export const can = (role: Role, permission: Permission) => GRANTS[role].includes(permission)
