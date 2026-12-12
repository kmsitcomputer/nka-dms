import type { RoleCode } from "@nka/shared-types";

import { CentralDashboard } from "../components/dashboard/CentralDashboard";
import { BranchDashboard } from "../components/dashboard/BranchDashboard";
import { AdminDashboard } from "../components/dashboard/AdminDashboard";
import { WarehouseDashboard } from "../components/dashboard/WarehouseDashboard";
import { SalesDashboard } from "../components/dashboard/SalesDashboard";
import { PartnerDashboard } from "../components/dashboard/PartnerDashboard";

export function DashboardPage({ roleCode }: { roleCode: string }) {
  const role = roleCode as RoleCode;
  switch (role) {
    case "CENTRAL":
      return <CentralDashboard />;
    case "BRANCH_OWNER":
      return <BranchDashboard />;
    case "BRANCH_ADMIN":
      return <AdminDashboard />;
    case "WAREHOUSE":
      return <WarehouseDashboard />;
    case "SALES":
      return <SalesDashboard />;
    case "SALES_RETAIL":
      return <SalesDashboard retail />;
    case "PARTNER":
      return <PartnerDashboard />;
    default:
      return <CentralDashboard />;
  }
}
