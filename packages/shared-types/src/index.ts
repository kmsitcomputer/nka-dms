export type RoleCode =
  | "CENTRAL"
  | "BRANCH_OWNER"
  | "BRANCH_ADMIN"
  | "WAREHOUSE"
  | "SALES"
  | "SALES_RETAIL"
  | "PARTNER";

export interface AuthContext {
  userId: string;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  branchId?: string;
  branchCode?: string;
  permissions: Record<string, boolean>;
}

export interface ApiEnvelope<T> {
  data?: T;
  meta?: { requestId?: string; page?: number; pageSize?: number; total?: number };
  error?: { code: string; message: string; details?: unknown };
}
