import {
  Building2,
  Clock3,
  FileText,
  Gauge,
  Globe2,
  Home,
  List,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  Shield,
  Tag,
  UserCircle,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import type { Session } from "../../shared/session";
import { UsersPrevious } from "./icons";
import { Button } from "./ui";

const groups = [
  { title: "ホーム", links: [["/", "ダッシュボード", Home]] },
  {
    title: "相談",
    links: [
      ["/consultations/new", "相談", MessageCircle],
      ["/consultations", "相談の履歴", Clock3],
    ],
  },
  {
    title: "知識",
    links: [
      ["/judgment-cases", "判断の事例", List],
      ["/judgment-criteria", "判断軸", Tag],
      ["/documents", "資料", FileText],
    ],
  },
  {
    title: "管理",
    links: [
      ["/users", "利用者", UsersPrevious],
      ["/organizations", "組織", Building2],
      ["/roles", "ロール", Shield],
      ["/settings", "設定", Settings],
    ],
  },
  { title: "運営", links: [["/tenants", "テナント", Globe2]] },
] as const;
const requiredPermission: Record<string, string> = {
  "/consultations/new": "consult",
  "/consultations": "consult",
  "/judgment-cases": "viewJudgmentCases",
  "/judgment-criteria": "viewJudgmentCriteria",
  "/documents": "registerDocuments",
  "/users": "manageUsers",
  "/organizations": "manageOrganizations",
  "/roles": "manageUsers",
  "/settings": "manageTenantSettings",
  "/tenants": "manageTenants",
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
        {groups.map((group) => {
          const links = group.links.filter(
            ([to]) =>
              to === "/" ||
              session?.isSuperAdmin ||
              session?.permissions.includes(requiredPermission[to]),
          );
          if (!links.length) return null;
          return (
            <div key={group.title}>
              <div className="grp">{group.title}</div>
              {links.map(([to, label, Icon]) => (
                <Link
                  key={to}
                  to={to}
                  onClick={onNavigate}
                  className={pathname === to ? "active" : ""}
                >
                  <Icon className="i" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          );
        })}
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
  return (
    <header className="header top">
      <Button className="menu-button" aria-label="メニュー" onClick={onMenu}>
        <Menu aria-hidden="true" />
      </Button>
      <Link to="/" className="brand">
        設計判断ライブラリ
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
  const [open, setOpen] = useState(false);
  return (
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
  );
}
const icons: Record<string, typeof Gauge> = {
  ダッシュボード: Gauge,
  相談: MessageCircle,
  相談の履歴: Clock3,
  判断の事例: List,
  判断軸: Tag,
  資料: FileText,
  利用者: UsersPrevious,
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
