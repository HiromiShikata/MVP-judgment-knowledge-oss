import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./adapter/presentation/layout";
import {
  AccountSecurityPage,
  AuditLogPage,
  ConsultAnswerPage,
  ConsultHistoryPage,
  ConsultNewPage,
  CriteriaPage,
  DashboardPage,
  DocumentsPage,
  JudgmentCaseDetailPage,
  JudgmentCasesPage,
  LegalPage,
  LoginEnrollmentPage,
  LoginPage,
  LoginSecondFactorPage,
  OrganizationsPage,
  PasswordResetConfirmPage,
  PasswordResetPage,
  RoleDetailPage,
  RolesPage,
  SettingsPage,
  SignupAgreementPage,
  SignupConfirmPage,
  SignupPage,
  SignupPlanPage,
  SignupVerifyPage,
  SsoSettingsPage,
  SubscriptionPage,
  TenantExportPage,
  TenantsPage,
  UsagePage,
  UsersPage,
} from "./screens";
import "./styles.css";

function Authenticated({ children }: { children: ReactNode }) {
  return <AppLayout>{children}</AppLayout>;
}
function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/login/second-factor" element={<LoginSecondFactorPage />} />
      <Route path="/login/enrollment" element={<LoginEnrollmentPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/signup/verify" element={<SignupVerifyPage />} />
      <Route path="/signup/plan" element={<SignupPlanPage />} />
      <Route path="/signup/agreement" element={<SignupAgreementPage />} />
      <Route path="/signup/confirm" element={<SignupConfirmPage />} />
      <Route path="/legal/:kind" element={<LegalPage />} />
      <Route path="/password-reset" element={<PasswordResetPage />} />
      <Route
        path="/password-reset/confirm"
        element={<PasswordResetConfirmPage />}
      />
      <Route
        path="/"
        element={
          <Authenticated>
            <DashboardPage />
          </Authenticated>
        }
      />
      <Route
        path="/consultations/new"
        element={
          <Authenticated>
            <ConsultNewPage />
          </Authenticated>
        }
      />
      <Route
        path="/consultations/:consultationId"
        element={
          <Authenticated>
            <ConsultAnswerPage />
          </Authenticated>
        }
      />
      <Route
        path="/consultations"
        element={
          <Authenticated>
            <ConsultHistoryPage />
          </Authenticated>
        }
      />
      <Route
        path="/judgment-cases/:judgmentCaseId"
        element={
          <Authenticated>
            <JudgmentCaseDetailPage />
          </Authenticated>
        }
      />
      <Route
        path="/judgment-cases"
        element={
          <Authenticated>
            <JudgmentCasesPage />
          </Authenticated>
        }
      />
      <Route
        path="/judgment-criteria"
        element={
          <Authenticated>
            <CriteriaPage />
          </Authenticated>
        }
      />
      <Route
        path="/documents"
        element={
          <Authenticated>
            <DocumentsPage />
          </Authenticated>
        }
      />
      <Route
        path="/users"
        element={
          <Authenticated>
            <UsersPage />
          </Authenticated>
        }
      />
      <Route
        path="/organizations"
        element={
          <Authenticated>
            <OrganizationsPage />
          </Authenticated>
        }
      />
      <Route
        path="/roles/:roleId"
        element={
          <Authenticated>
            <RoleDetailPage />
          </Authenticated>
        }
      />
      <Route
        path="/roles"
        element={
          <Authenticated>
            <RolesPage />
          </Authenticated>
        }
      />
      <Route
        path="/settings"
        element={
          <Authenticated>
            <SettingsPage />
          </Authenticated>
        }
      />
      <Route
        path="/tenants"
        element={
          <Authenticated>
            <TenantsPage />
          </Authenticated>
        }
      />
      <Route
        path="/account-security"
        element={
          <Authenticated>
            <AccountSecurityPage />
          </Authenticated>
        }
      />
      <Route
        path="/subscription"
        element={
          <Authenticated>
            <SubscriptionPage />
          </Authenticated>
        }
      />
      <Route
        path="/usage"
        element={
          <Authenticated>
            <UsagePage />
          </Authenticated>
        }
      />
      <Route
        path="/tenant-export"
        element={
          <Authenticated>
            <TenantExportPage />
          </Authenticated>
        }
      />
      <Route
        path="/sso-settings"
        element={
          <Authenticated>
            <SsoSettingsPage />
          </Authenticated>
        }
      />
      <Route
        path="/audit-log"
        element={
          <Authenticated>
            <AuditLogPage />
          </Authenticated>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element is missing");
createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
