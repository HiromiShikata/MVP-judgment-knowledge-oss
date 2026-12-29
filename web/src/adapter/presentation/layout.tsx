import { type ReactNode, useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { signedInLandingPath } from "../../screens/signup/domain/signupLanding";
import { useProductName } from "./productName";
import { SessionPermissionsContext } from "./sessionPermissions";
import { visibleSidebarGroups } from "./sidebarLinks";
import { Button } from "./ui";

type Session = {
  user: { name: string };
  tenant: { id: string; name: string } | null;
  isSuperAdmin: boolean;
  permissions: string[];
  tenants: { id: string; name: string }[];
  paidSaasEnabled: boolean;
  subscriptionStatus?: string | null;
};
export function Sidebar({
  open,
  onNavigate,
  session,
}: {
  open: boolean;
  onNavigate?: () => void;
  session: Session | null;
}) {
  const location = useLocation();
  return (
    <aside className={open ? "sidebar open" : "sidebar"}>
      <nav>
        {visibleSidebarGroups(session?.paidSaasEnabled ?? false, session).map(
          (group) => (
            <div key={group.title}>
              <div className="nav-group">{group.title}</div>
              {group.links.map(([to, label]) => (
                <Link
                  key={to}
                  to={to}
                  onClick={onNavigate}
                  className={location.pathname === to ? "active" : ""}
                >
                  {label}
                </Link>
              ))}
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
}: {
  onMenu: () => void;
  session: Session | null;
}) {
  const navigate = useNavigate();
  const productName = useProductName();
  return (
    <header className="header">
      <Button className="menu-button" aria-label="メニュー" onClick={onMenu}>
        ☰
      </Button>
      <Link to="/" className="brand">
        {productName}
      </Link>
      <span className="header-spacer" />
      {session?.isSuperAdmin && (
        <label className="tenant-select">
          テナント
          <select
            className="tenant-select-control"
            aria-label="テナント"
            value={session.tenant?.id ?? ""}
            onChange={(event) => {
              void fetch("/api/session/tenant", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ tenantId: event.target.value }),
              }).then(() => window.location.reload());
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
      <span className="user-name">{session?.user.name}</span>
      <Button
        onClick={() => {
          void fetch("/api/session", { method: "DELETE" });
          navigate("/login");
        }}
      >
        ログアウト
      </Button>
    </header>
  );
}
export function AppLayout({ children }: { children: ReactNode }) {
  const productName = useProductName();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.title = productName;
  }, [productName]);
  const [session, setSession] = useState<Session | null>(null);
  const [landing, setLanding] = useState<"/signup/plan" | null>(null);
  useEffect(() => {
    void fetch("/api/session")
      .then((response) =>
        response.ok ? (response.json() as Promise<Session>) : null,
      )
      .then((loaded) => {
        setSession(loaded);
        if (loaded === null) return;
        const path = signedInLandingPath(loaded);
        if (path !== "/") setLanding(path);
      });
  }, []);
  if (landing !== null) return <Navigate to={landing} replace />;
  return (
    <SessionPermissionsContext.Provider value={session?.permissions ?? []}>
      <div className="app-shell">
        <Header session={session} onMenu={() => setOpen(!open)} />
        <Sidebar
          session={session}
          open={open}
          onNavigate={() => setOpen(false)}
        />
        <main className="content">{children}</main>
      </div>
    </SessionPermissionsContext.Provider>
  );
}
export function Page({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <>
      <div className="page-head">
        <h1>{title}</h1>
        {actions}
      </div>
      {children}
    </>
  );
}
