import { useQuery } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "./components/AppShell";
import { ApiError, getToken, fetchMe } from "./lib/api";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ResourceListPage } from "./pages/ResourceListPage";
import { ProductsPage } from "./pages/ProductsPage";
import { CustomersPage } from "./pages/CustomersPage";
import { CustomerMapPage } from "./pages/CustomerMapPage";
import { SalesPage } from "./pages/SalesPage";
import { PartnerOrdersPage } from "./pages/PartnerOrdersPage";
import { PartnerAccountsPage } from "./pages/PartnerAccountsPage";
import { useThemeStore } from "./stores/theme";
import { ReturnsPage } from "./pages/ReturnsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { CustomerTransferPage } from "./pages/CustomerTransferPage";
import { CustomerRegisterPage } from "./pages/CustomerRegisterPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { RemittancesPage } from "./pages/RemittancesPage";
import { BranchesPage } from "./pages/BranchesPage";
import { EmployeeManagementPage } from "./pages/EmployeeManagementPage";
import { InventoryPage } from "./pages/InventoryPage";
import { ManifestsPage } from "./pages/ManifestsPage";
import { SalesRoutesPage } from "./pages/SalesRoutesPage";
import { SystemSettingsPage } from "./pages/SystemSettingsPage";
import { BiopPage } from "./pages/BiopPage";
import { DailyClosingPage } from "./pages/DailyClosingPage";
import { FeesPage } from "./pages/FeesPage";
import { CompanyProfilePage } from "./pages/CompanyProfilePage";
import { DistributionPage } from "./pages/DistributionPage";
import { SupplierReceivingPage } from "./pages/SupplierReceivingPage";
import { AuditBackupPage } from "./pages/AuditBackupPage";
import { FinancePage } from "./pages/FinancePage";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";
import { AccountPage } from "./pages/AccountPage";
import { PublicLandingPage } from "./pages/PublicLandingPage";

export default function App() {
  const theme = useThemeStore((s) => s.theme);
  const token = getToken();

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: fetchMe,
    enabled: !!token,
    retry: false,
  });

  if (!token) {
    return (
      <div data-theme={theme}>
        <Routes>
          <Route path="/" element={<PublicLandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    );
  }

  if (meQuery.isLoading) {
    return <div data-theme={theme} className="p-8 text-emerald-800 dark:text-emerald-200">Memuat sesi…</div>;
  }

  if (meQuery.isError && meQuery.error instanceof ApiError && meQuery.error.code === "PASSWORD_CHANGE_REQUIRED") {
    return <div data-theme={theme}><ChangePasswordPage /></div>;
  }

  if (meQuery.isError || !meQuery.data) {
    return <LoginPage />;
  }

  return (
    <div data-theme={theme}>
      <AppShell user={meQuery.data}>
        <Routes>
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/" element={<DashboardPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/account" element={<AccountPage username={meQuery.data.username} roleName={meQuery.data.roleCode.replace(/_/g, " ")} />} />
          <Route path="/branches" element={<BranchesPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/employees" element={<EmployeeManagementPage roleCode={meQuery.data.roleCode} branchId={meQuery.data.branchId} />} />
          <Route path="/products" element={<ProductsPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/customers" element={meQuery.data.roleCode === "SALES_RETAIL" ? <Navigate to="/" replace /> : <CustomersPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/customers/transfer" element={meQuery.data.roleCode === "SALES_RETAIL" ? <Navigate to="/" replace /> : <CustomerTransferPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/customers/map" element={meQuery.data.roleCode === "SALES_RETAIL" ? <Navigate to="/" replace /> : <CustomerMapPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/customers/register" element={meQuery.data.roleCode === "SALES_RETAIL" ? <Navigate to="/" replace /> : <CustomerRegisterPage />} />
          <Route path="/inventory" element={<InventoryPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/distribution" element={["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "WAREHOUSE"].includes(meQuery.data.roleCode) ? <DistributionPage roleCode={meQuery.data.roleCode} /> : <Navigate to="/" replace />} />
          <Route path="/suppliers" element={["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "WAREHOUSE"].includes(meQuery.data.roleCode) ? <SupplierReceivingPage roleCode={meQuery.data.roleCode} branchId={meQuery.data.branchId ?? null} /> : <Navigate to="/" replace />} />
          <Route path="/manifests" element={<ManifestsPage roleCode={meQuery.data.roleCode} branchId={meQuery.data.branchId ?? null} />} />
          <Route path="/routes" element={meQuery.data.roleCode === "SALES" ? <SalesRoutesPage /> : <Navigate to="/" replace />} />
          <Route path="/system-settings" element={meQuery.data.roleCode === "CENTRAL" ? <SystemSettingsPage roleCode={meQuery.data.roleCode} /> : <Navigate to="/" replace />} />
          <Route path="/company" element={meQuery.data.roleCode === "CENTRAL" ? <CompanyProfilePage roleCode={meQuery.data.roleCode} /> : <Navigate to="/" replace />} />
          <Route path="/audit-backup" element={meQuery.data.roleCode === "CENTRAL" ? <AuditBackupPage roleCode={meQuery.data.roleCode} /> : <Navigate to="/" replace />} />
          <Route path="/financial" element={["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(meQuery.data.roleCode) ? <FinancePage roleCode={meQuery.data.roleCode} /> : <Navigate to="/" replace />} />
          <Route path="/sales" element={<SalesPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/verifications" element={<ResourceListPage title="Verifikasi" path="/api/v1/sales-verifications/pending" roleCode={meQuery.data.roleCode} />} />
          <Route path="/daily-closing" element={["BRANCH_ADMIN", "BRANCH_OWNER"].includes(meQuery.data.roleCode) ? <DailyClosingPage roleCode={meQuery.data.roleCode} /> : <Navigate to="/" replace />} />
          <Route path="/fees" element={["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "SALES"].includes(meQuery.data.roleCode) ? <FeesPage roleCode={meQuery.data.roleCode} /> : <Navigate to="/" replace />} />
          <Route path="/remittances" element={<RemittancesPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/biop" element={meQuery.data.roleCode === "SALES_RETAIL" ? <Navigate to="/" replace /> : <BiopPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/returns" element={meQuery.data.roleCode === "SALES_RETAIL" ? <Navigate to="/" replace /> : <ReturnsPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/reports" element={<ReportsPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/notifications" element={<NotificationsPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/orders" element={meQuery.data.roleCode === "SALES_RETAIL" ? <Navigate to="/" replace /> : <PartnerOrdersPage roleCode={meQuery.data.roleCode} />} />
          <Route path="/partner-accounts" element={<PartnerAccountsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </div>
  );
}
