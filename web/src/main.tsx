import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { AccessDeniedNotice } from "./adapter/presentation/accessDenied";
import {
  protectedPageState,
  requiredPermissionForPath,
} from "./adapter/presentation/accessGate";
import { AppLayout } from "./adapter/presentation/layout";
import { paidRouteDecision } from "./adapter/presentation/paidRouteGate";
import { usePaidSaasEnabled } from "./adapter/presentation/productName";
import {
  deleteSession,
  updateSessionTenant,
  useApi,
} from "./adapter/repository/useApi";
import {
  AccountSecurityPage,
  AuditLogPage,
  ConsultAnswerPage,
  ConsultHistoryPage,
  ConsultNewPage,
  CriteriaPage,
  DashboardPage,
  DocumentDetailPage,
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
import type { Session } from "./shared/session";
import "./styles.css";

function Authenticated({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    data: session,
    loading,
    error,
  } = useApi<Session | null>("/api/session", null);
  const required = requiredPermissionForPath(location.pathname);
  const gate = protectedPageState(session, loading, null, required, error);
  if (gate === "loading" || gate === "redirect") return null;
  return (
    <AppLayout
      session={session}
      pathname={location.pathname}
      onTenantChange={(tenantId) => void updateSessionTenant(tenantId)}
      onLogout={() => {
        void deleteSession();
        navigate("/login");
      }}
    >
      {gate === "error" ? (
        <p>読み込みに失敗しました。再読み込みしてください。</p>
      ) : gate === "denied" ? (
        <AccessDeniedNotice />
      ) : (
        children
      )}
    </AppLayout>
  );
}

function PaidRoute({ children }: { children: ReactNode }) {
  const enabled = usePaidSaasEnabled();
  const decision = paidRouteDecision(enabled);
  if (decision === "wait") return null;
  if (decision === "login") return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/login/second-factor"
        element={
          <PaidRoute>
            <LoginSecondFactorPage />
          </PaidRoute>
        }
      />
      <Route
        path="/login/enrollment"
        element={
          <PaidRoute>
            <LoginEnrollmentPage />
          </PaidRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PaidRoute>
            <SignupPage />
          </PaidRoute>
        }
      />
      <Route
        path="/signup/verify"
        element={
          <PaidRoute>
            <SignupVerifyPage />
          </PaidRoute>
        }
      />
      <Route
        path="/signup/plan"
        element={
          <PaidRoute>
            <SignupPlanPage />
          </PaidRoute>
        }
      />
      <Route
        path="/signup/confirm"
        element={
          <PaidRoute>
            <SignupConfirmPage />
          </PaidRoute>
        }
      />
      <Route
        path="/legal/:kind"
        element={
          <PaidRoute>
            <LegalPage />
          </PaidRoute>
        }
      />
      <Route
        path="/password-reset"
        element={
          <PaidRoute>
            <PasswordResetPage />
          </PaidRoute>
        }
      />
      <Route
        path="/password-reset/confirm"
        element={
          <PaidRoute>
            <PasswordResetConfirmPage />
          </PaidRoute>
        }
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
        path="/documents/:documentId"
        element={
          <Authenticated>
            <DocumentDetailPage />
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
          <PaidRoute>
            <Authenticated>
              <AccountSecurityPage />
            </Authenticated>
          </PaidRoute>
        }
      />
      <Route
        path="/subscription"
        element={
          <PaidRoute>
            <Authenticated>
              <SubscriptionPage />
            </Authenticated>
          </PaidRoute>
        }
      />
      <Route
        path="/usage"
        element={
          <PaidRoute>
            <Authenticated>
              <UsagePage />
            </Authenticated>
          </PaidRoute>
        }
      />
      <Route
        path="/tenant-export"
        element={
          <PaidRoute>
            <Authenticated>
              <TenantExportPage />
            </Authenticated>
          </PaidRoute>
        }
      />
      <Route
        path="/sso-settings"
        element={
          <PaidRoute>
            <Authenticated>
              <SsoSettingsPage />
            </Authenticated>
          </PaidRoute>
        }
      />
      <Route
        path="/audit-log"
        element={
          <PaidRoute>
            <Authenticated>
              <AuditLogPage />
            </Authenticated>
          </PaidRoute>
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
