import {
  Building2,
  Clock3,
  CreditCard,
  Download,
  FileText,
  Gauge,
  Globe2,
  Home,
  KeyRound,
  List,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  ScrollText,
  Settings,
  Shield,
  Tag,
  UserCircle,
  Users,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { signedInLandingPath } from "../../screens/signup/domain/signupLanding";
import type { Session as SessionBase } from "../../shared/session";
import { usePaidSaasEnabled, useProductName } from "./productName";
import { SessionPermissionsContext } from "./sessionPermissions";
import { visibleSidebarGroups } from "./sidebarLinks";
import { Button } from "./ui";

const linkIcons: Record<string, typeof Gauge> = {
  "/": Home,
  "/consultations/new": MessageCircle,
  "/consultations": Clock3,
  "/judgment-cases": List,
  "/judgment-criteria": Tag,
  "/documents": FileText,
  "/users": Users,
  "/organizations": Building2,
  "/roles": Shield,
  "/settings": Settings,
  "/tenants": Globe2,
  "/account-security": Lock,
  "/subscription": CreditCard,
  "/usage": Gauge,
  "/tenant-export": Download,
  "/sso-settings": KeyRound,
  "/audit-log": ScrollText,
};

type Session = SessionBase & {
  paidSaasEnabled?: boolean;
  subscriptionStatus?: string | null;
};
export function Sidebar({
  open,
  onNavigate,
  session,
  pathname,
  onTenantChange,
}: {
  open: boolean;
  onNavigate?: () => void;
  session: Session | null;
  pathname: string;
  onTenantChange: (tenantId: string) => void;
}) {
  return (
    <aside className={open ? "sidebar open" : "sidebar"}>
      <nav className="nav">
        {session?.isSuperAdmin && (
          <label className="mobile-tenant-select">
            テナント
            <select
              aria-label="テナント"
              value={session.tenant?.id ?? ""}
              onChange={(event) => {
                onTenantChange(event.target.value);
              }}
            >
              {session.tenants.map((tenant) => (
                <option value={tenant.id} key={tenant.id}>
                  {tenant.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {visibleSidebarGroups(session?.paidSaasEnabled ?? false, session).map(
          (group) => (
            <div key={group.title}>
              <div className="grp">{group.title}</div>
              {group.links.map(([to, label]) => {
                const Icon = linkIcons[to];
                return (
                  <Link
                    key={to}
                    to={to}
                    onClick={onNavigate}
                    className={pathname === to ? "active" : ""}
                  >
                    <Icon className="i" aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>
          ),
        )}
      </nav>
    </aside>
  );
}
export function Header({
  onMenu,
  session,
  onTenantChange,
  onLogout,
}: {
  onMenu: () => void;
  session: Session | null;
  onTenantChange: (tenantId: string) => void;
  onLogout: () => void;
}) {
  const configuredProductName = useProductName();
  const paidSaasEnabled = usePaidSaasEnabled();
  // The configured product name is shown in the brand only with the paid features on;
  // otherwise the brand keeps the name the mvp has always shown.
  const brandName =
    paidSaasEnabled === true && configuredProductName !== ""
      ? configuredProductName
      : "設計判断ライブラリ";
  return (
    <header className="header top">
      <Button className="menu-button" aria-label="メニュー" onClick={onMenu}>
        <Menu aria-hidden="true" />
      </Button>
      <Link to="/" className="brand">
        {brandName}
      </Link>
      <span className="header-spacer spacer" />
      {session?.isSuperAdmin && (
        <select
          className="tenant-select-control tsel"
          aria-label="テナント"
          value={session.tenant?.id ?? ""}
          onChange={(event) => {
            onTenantChange(event.target.value);
          }}
        >
          {session.tenants.map((tenant) => (
            <option value={tenant.id} key={tenant.id}>
              {tenant.name}
            </option>
          ))}
        </select>
      )}
      <span className="user-name user">
        <UserCircle className="i" aria-hidden="true" />
        <span>{session?.user.name}</span>
      </span>
      <Button
        className="btn-icon"
        aria-label="ログアウト"
        title="ログアウト"
        onClick={onLogout}
      >
        <LogOut aria-hidden="true" />
      </Button>
    </header>
  );
}
export function AppLayout({
  children,
  session,
  pathname,
  onTenantChange,
  onLogout,
}: {
  children: ReactNode;
  session: Session | null;
  pathname: string;
  onTenantChange: (tenantId: string) => void;
  onLogout: () => void;
}) {
  const productName = useProductName();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.title = productName;
  }, [productName]);
  const landingPath = session === null ? "/" : signedInLandingPath(session);
  if (landingPath !== "/") return <Navigate to={landingPath} replace />;
  return (
    <SessionPermissionsContext.Provider value={session?.permissions ?? []}>
      <div className="app-shell app">
        <Header
          session={session}
          onMenu={() => setOpen(!open)}
          onTenantChange={onTenantChange}
          onLogout={onLogout}
        />
        <main className="content">{children}</main>
        <Sidebar
          session={session}
          open={open}
          pathname={pathname}
          onTenantChange={onTenantChange}
          onNavigate={() => setOpen(false)}
        />
      </div>
    </SessionPermissionsContext.Provider>
  );
}
const icons: Record<string, typeof Gauge> = {
  ダッシュボード: Gauge,
  相談: MessageCircle,
  相談の履歴: Clock3,
  判断の事例: List,
  判断軸: Tag,
  資料: FileText,
  利用者: Users,
  組織: Building2,
  ロール: Shield,
  設定: Settings,
  テナント: Globe2,
};
export function Page({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const Icon = icons[title] ?? Gauge;
  return (
    <>
      <div className="page-head">
        <h1 className="page-title">
          <Icon className="i" aria-hidden="true" />
          <span>{title}</span>
        </h1>
        {actions && <div className="actions">{actions}</div>}
      </div>
      {children}
    </>
  );
}
export { Button } from "../../components/ui/button";
