export {
  AccountSecurityPage,
  LoginEnrollmentPage,
  LoginSecondFactorPage,
  PasswordResetConfirmPage,
  PasswordResetPage,
} from "./screens/accountSecurity/index";
export { AuditLogPage } from "./screens/audit/index";
export { SubscriptionPage } from "./screens/billing/index";
export { TenantExportPage } from "./screens/lifecycle/index";
export {
  LegalPage,
  SignupAgreementPage,
  SignupConfirmPage,
  SignupPage,
  SignupPlanPage,
  SignupVerifyPage,
} from "./screens/signup/index";
export { SsoSettingsPage } from "./screens/sso/index";
export { UsagePage } from "./screens/usage/index";

import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiFailureNotice } from "./adapter/presentation/ApiFailureNotice";
import { FormResultNotice } from "./adapter/presentation/FormResultNotice";
import { Page } from "./adapter/presentation/layout";
import { useProductName } from "./adapter/presentation/productName";
import { useCanManageContract } from "./adapter/presentation/sessionPermissions";
import { Button, Card, Dialog, Input } from "./adapter/presentation/ui";
import {
  type ApiFailure,
  apiFailureMessage,
  readApiFailure,
} from "./adapter/repository/apiFailure";
import {
  type FormResult,
  responseResult,
  textResult,
} from "./adapter/repository/formResult";
import {
  loginErrorMessage,
  passwordLoginFailed,
} from "./screens/accountSecurity/domain/loginError";
import { useSignupOffering } from "./screens/signup/adapter/repository/useSignupOffering";

type ApiResult<T> = {
  data: T;
  loading: boolean;
  error: ApiFailure | null;
  reload: () => void;
};
function useApiResult<T>(path: string, fallback: T): ApiResult<T> {
  const [data, setData] = useState(fallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(path)
      .then(async (response) => {
        if (!response.ok) {
          const failure = await readApiFailure(
            response,
            "読み込みに失敗しました",
          );
          if (active) setError(failure);
          return;
        }
        const body = (await response.json()) as T;
        if (active) {
          setData(body);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError({ status: 0, message: "読み込みに失敗しました" });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path, version]);
  return {
    data,
    loading,
    error,
    reload: () => setVersion((value) => value + 1),
  };
}
async function request(
  path: string,
  method: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; message: string }> {
  const response = await fetch(path, {
    method,
    headers:
      body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  return {
    ok: response.ok,
    status: response.status,
    message: response.ok
      ? (result.error ?? "保存しました")
      : apiFailureMessage(response.status, result.error, "操作に失敗しました"),
  };
}
function Search({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <Input
      aria-label="検索"
      placeholder="検索"
      value={value}
      onChange={(event) => onChange?.(event.target.value)}
    />
  );
}
function State({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: ApiFailure | null;
  children: ReactNode;
}) {
  const canManageContract = useCanManageContract();
  if (loading)
    return (
      <Card>
        <p role="status">読み込み中</p>
      </Card>
    );
  if (error)
    return (
      <ApiFailureNotice failure={error} canManageContract={canManageContract} />
    );
  return <>{children}</>;
}
function ListTable({
  headers,
  rows,
  empty = "データがありません",
}: {
  headers: string[];
  rows: ReactNode[][];
  empty?: string;
}) {
  return (
    <table>
      <thead>
        <tr>
          {headers.map((header) => (
            <th key={header}>{header}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={headers.length}>{empty}</td>
          </tr>
        ) : (
          rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
export function LoginPage({
  errorCode = new URLSearchParams(window.location.search).get("error"),
}: {
  errorCode?: string | null;
} = {}) {
  const navigate = useNavigate();
  const { offering } = useSignupOffering();
  const productName = useProductName();
  const [passwordFailed, setPasswordFailed] = useState(false);
  const errorMessage = passwordFailed
    ? loginErrorMessage(passwordLoginFailed)
    : errorCode === null
      ? null
      : loginErrorMessage(errorCode);
  return (
    <div className="login-screen">
      <Card className="login-card">
        <h1>ログイン</h1>
        <p className="login-brand">{productName}</p>
        {errorMessage !== null && (
          <div role="alert" className="alert">
            {errorMessage}
          </div>
        )}
        <Button
          className="google"
          onClick={() => {
            window.location.href = "/api/auth/google/start";
          }}
        >
          Google でログイン
        </Button>
        <form action="/api/auth/oidc/start" method="get">
          <label htmlFor="login-sso-email">
            会社のアカウントでログイン
            <Input
              id="login-sso-email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </label>
          <Button type="submit">シングルサインオンへ進む</Button>
        </form>
        <div className="or">または</div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            void fetch("/api/session", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                email: (form.elements.namedItem("email") as HTMLInputElement)
                  .value,
                password: (
                  form.elements.namedItem("password") as HTMLInputElement
                ).value,
              }),
            }).then(async (response) => {
              if (!response.ok) return setPasswordFailed(true);
              const body = (await response.json()) as {
                totpRequired?: boolean;
                totpEnrollmentRequired?: boolean;
              };
              if (body.totpRequired) return navigate("/login/second-factor");
              if (body.totpEnrollmentRequired)
                return navigate("/login/enrollment");
              navigate("/");
            });
          }}
        >
          <label htmlFor="login-email">
            メールアドレス
            <Input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </label>
          <label htmlFor="login-password">
            パスワード
            <Input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <Button className="primary" type="submit">
            ログイン
          </Button>
        </form>
        <nav className="login-links">
          <Link to="/password-reset">パスワードを忘れた場合</Link>
          {offering !== null && <Link to="/signup">新規登録</Link>}
        </nav>
      </Card>
    </div>
  );
}
function ApiState({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: ApiFailure | null;
  children: ReactNode;
}) {
  const canManageContract = useCanManageContract();
  if (loading)
    return (
      <Card>
        <p role="status">読み込み中</p>
      </Card>
    );
  if (error)
    return (
      <ApiFailureNotice failure={error} canManageContract={canManageContract} />
    );
  return <>{children}</>;
}
export function DashboardPage() {
  const result = useApiResult<{
    unrecordedConsultationCount: number;
    documentsAwaitingReviewCount: number;
    judgmentCaseCount: number;
    judgmentCriterionCount: number;
    extractedDocumentCount: number | null;
    organizationCaseCounts: {
      organizationId: string;
      name: string;
      judgmentCaseCount: number;
    }[];
  }>("/api/dashboard", {
    unrecordedConsultationCount: 0,
    documentsAwaitingReviewCount: 0,
    judgmentCaseCount: 0,
    judgmentCriterionCount: 0,
    extractedDocumentCount: 0,
    organizationCaseCounts: [],
  });
  return (
    <Page title="ダッシュボード">
      <ApiState loading={result.loading} error={result.error}>
        <div className="metrics two">
          <Metric
            label="判断未記録の相談"
            value={String(result.data.unrecordedConsultationCount)}
            to="/consultations?status=unrecorded"
          />
          <Metric
            label="抽出結果の確認待ち資料"
            value={String(result.data.documentsAwaitingReviewCount)}
            to="/documents?status=review"
          />
        </div>
        <div className="metrics">
          <Metric
            label="判断の事例"
            value={String(result.data.judgmentCaseCount)}
            to="/judgment-cases"
          />
          <Metric
            label="判断軸"
            value={String(result.data.judgmentCriterionCount)}
            to="/judgment-criteria"
          />
          <Metric
            label="抽出済みの資料"
            value={
              result.data.extractedDocumentCount === null
                ? "—"
                : String(result.data.extractedDocumentCount)
            }
            to="/documents?status=extracted"
          />
        </div>
        <Card>
          <h2>組織ごとの判断の事例</h2>
          <ListTable
            headers={["組織", "事例数(件)"]}
            rows={result.data.organizationCaseCounts.map((item) => [
              item.name,
              <Link
                to={`/judgment-cases?organization=${item.organizationId}`}
                key={item.organizationId}
              >
                {item.judgmentCaseCount}
              </Link>,
            ])}
          />
        </Card>
      </ApiState>
    </Page>
  );
}
function Metric({
  label,
  value,
  to,
}: {
  label: string;
  value: string;
  to: string;
}) {
  return (
    <Link className="metric" to={to}>
      <span>{label}</span>
      <strong>{value}</strong>
    </Link>
  );
}
type JudgmentCaseItem = {
  id: string;
  situation: string;
  decision: string;
  reason: string;
  deciders: { name: string; organizationName: string }[];
  criteria: { id: string; name: string }[];
  citation: {
    documentId: string;
    documentTitle: string;
    page: number | null;
    quote: string;
    url: string | null;
  } | null;
};
type ConsultationItem = {
  id: string;
  situation: string;
  createdAt: string;
  askedBy: { id: string; name: string };
  judgmentCases: JudgmentCaseItem[];
  recordedJudgment: {
    judgmentCaseId: string;
    decision: string;
    reason: string;
  } | null;
};
export function ConsultNewPage() {
  const navigate = useNavigate();
  const canManageContract = useCanManageContract();
  const [situation, setSituation] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const orgs = useApiResult<{ items: OrganizationItem[]; total: number }>(
    "/api/organizations",
    { items: [], total: 0 },
  );
  return (
    <Page title="相談">
      <Card>
        <label>
          状況
          <textarea
            aria-label="状況"
            value={situation}
            onChange={(event) => setSituation(event.target.value)}
          />
        </label>
        <label>
          組織
          <select
            aria-label="組織"
            value={organizationId}
            onChange={(event) => setOrganizationId(event.target.value)}
          >
            <option value="">すべての組織</option>
            {orgs.data.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <Button
          className="primary"
          onClick={() => {
            void fetch("/api/consultations", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                situation,
                organizationId: organizationId || undefined,
              }),
            }).then(async (response) => {
              if (!response.ok) {
                setFailure(
                  await readApiFailure(response, "相談を送れませんでした"),
                );
                return;
              }
              const body = (await response.json()) as { id?: string };
              if (body.id) navigate(`/consultations/${body.id}`);
            });
          }}
        >
          相談する
        </Button>
        {failure !== null && (
          <ApiFailureNotice
            failure={failure}
            canManageContract={canManageContract}
          />
        )}
      </Card>
    </Page>
  );
}
export function ConsultAnswerPage() {
  const { consultationId } = useParams();
  const result = useApiResult<ConsultationItem>(
    `/api/consultations/${consultationId}`,
    {
      id: "",
      situation: "",
      createdAt: "",
      askedBy: { id: "", name: "" },
      judgmentCases: [],
      recordedJudgment: null,
    },
  );
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  return (
    <Page title="相談の回答">
      <ApiState loading={result.loading} error={result.error}>
        <Card>
          <h2>状況</h2>
          <p>{result.data.situation}</p>
        </Card>
        <Card>
          <h2>似た判断の事例</h2>
          {result.data.judgmentCases.map((item) => (
            <Link
              className="case-item"
              to={`/judgment-cases/${item.id}`}
              key={item.id}
            >
              <strong>{item.situation}</strong>
              <span>{item.decision}</span>
              <small>
                {item.citation?.documentTitle}{" "}
                {item.citation?.page == null ? "" : `p.${item.citation.page}`}
              </small>
            </Link>
          ))}
        </Card>
        <Card>
          <h2>最終判断を記録</h2>
          <label>
            判断
            <textarea
              aria-label="判断"
              value={decision}
              onChange={(event) => setDecision(event.target.value)}
            />
          </label>
          <label>
            理由
            <textarea
              aria-label="理由"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <Button
            className="primary"
            onClick={() => {
              void request(
                `/api/consultations/${consultationId}/judgment`,
                "PUT",
                { decision, reason },
              ).then((response) =>
                setFormResult(
                  response.ok
                    ? textResult("記録しました")
                    : responseResult(response),
                ),
              );
            }}
          >
            判断を記録
          </Button>
          {formResult && (
            <FormResultNotice
              result={formResult}
              canManageContract={canManageContract}
              role="status"
              className={
                formResult.kind === "text" && formResult.text === "記録しました"
                  ? "success"
                  : "alert"
              }
            />
          )}
        </Card>
      </ApiState>
    </Page>
  );
}
export function ConsultHistoryPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "";
  const result = useApiResult<{
    items: {
      id: string;
      situation: string;
      askedBy: { name: string };
      recorded: boolean;
    }[];
    total: number;
  }>(
    `/api/consultations?scope=${params.get("scope") ?? "mine"}&status=${status}&q=${encodeURIComponent(q)}`,
    { items: [], total: 0 },
  );
  return (
    <Page title="相談の履歴">
      <div className="toolbar">
        <Search
          value={q}
          onChange={(value) => {
            params.set("q", value);
            setParams(params);
          }}
        />
      </div>
      <ApiState loading={result.loading} error={result.error}>
        <ListTable
          headers={["状況", "作成者", "状態"]}
          rows={result.data.items.map((item) => [
            <Link to={`/consultations/${item.id}`} key={item.id}>
              {item.situation}
            </Link>,
            item.askedBy.name,
            item.recorded ? "記録済み" : "未記録",
          ])}
        />
      </ApiState>
    </Page>
  );
}
export function JudgmentCasesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const organization = params.get("organization") ?? "";
  const result = useApiResult<{ items: JudgmentCaseItem[]; total: number }>(
    `/api/judgment-cases?q=${encodeURIComponent(q)}${organization ? `&organization=${organization}` : ""}`,
    { items: [], total: 0 },
  );
  return (
    <Page title="判断の事例">
      <div className="toolbar">
        <Search
          value={q}
          onChange={(value) => {
            params.set("q", value);
            setParams(params);
          }}
        />
        <select
          aria-label="組織"
          value={organization}
          onChange={(event) => {
            params.set("organization", event.target.value);
            setParams(params);
          }}
        >
          <option value="">組織</option>
        </select>
      </div>
      <ApiState loading={result.loading} error={result.error}>
        <div className="case-grid">
          {result.data.items.map((item) => (
            <Link
              className="case-item"
              to={`/judgment-cases/${item.id}`}
              key={item.id}
            >
              <strong>{item.situation}</strong>
              <span>{item.decision}</span>
              <small>
                {item.criteria.map((criterion) => criterion.name).join("、")} ·{" "}
                {item.citation?.documentTitle}{" "}
                {item.citation?.page == null ? "" : `p.${item.citation.page}`}
              </small>
            </Link>
          ))}
        </div>
      </ApiState>
    </Page>
  );
}
export function JudgmentCaseDetailPage() {
  const { judgmentCaseId } = useParams();
  const result = useApiResult<JudgmentCaseItem>(
    `/api/judgment-cases/${judgmentCaseId}`,
    {
      id: "",
      situation: "",
      decision: "",
      reason: "",
      deciders: [],
      criteria: [],
      citation: null,
    },
  );
  const item = result.data;
  return (
    <Page title="判断の事例の詳細">
      <ApiState loading={result.loading} error={result.error}>
        <Card>
          <dl>
            <dt>状況</dt>
            <dd>{item.situation}</dd>
            <dt>判断</dt>
            <dd>{item.decision}</dd>
            <dt>理由</dt>
            <dd>{item.reason}</dd>
            <dt>判断者</dt>
            <dd>
              {item.deciders
                .map(
                  (decider) => `${decider.name}（${decider.organizationName}）`,
                )
                .join("、")}
            </dd>
            <dt>判断軸</dt>
            <dd>
              {item.criteria.map((criterion) => criterion.name).join("、")}
            </dd>
            <dt>出典</dt>
            <dd>
              {item.citation
                ? item.citation.page === null
                  ? item.citation.documentTitle
                  : `${item.citation.documentTitle} p.${item.citation.page}`
                : "なし"}
            </dd>
          </dl>
        </Card>
      </ApiState>
    </Page>
  );
}
export function CriteriaPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const result = useApiResult<{
    items: {
      id: string;
      name: string;
      judgmentCaseCount: number;
      organizationNames: string[];
    }[];
    total: number;
  }>(`/api/judgment-criteria?q=${encodeURIComponent(q)}`, {
    items: [],
    total: 0,
  });
  return (
    <Page title="判断軸">
      <div className="toolbar">
        <Search
          value={q}
          onChange={(value) => {
            params.set("q", value);
            setParams(params);
          }}
        />
      </div>
      <ApiState loading={result.loading} error={result.error}>
        <ListTable
          headers={["判断軸", "事例数", "組織"]}
          rows={result.data.items.map((item) => [
            <Link to={`/judgment-cases?criterion=${item.id}`} key={item.id}>
              {item.name}
            </Link>,
            String(item.judgmentCaseCount),
            item.organizationNames.join("、"),
          ])}
        />
      </ApiState>
    </Page>
  );
}

type DocumentItem = {
  id: string;
  title: string;
  kind: "pdf" | "url";
  pageCount: number | null;
  url: string | null;
  status: string;
  judgmentCaseCount: number;
  judgmentCriterionCount: number;
};
function DocumentDialog({
  onClose,
  reload,
}: {
  onClose: () => void;
  reload: () => void;
}) {
  const [kind, setKind] = useState<"pdf" | "url">("pdf");
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  return (
    <Dialog title="資料を登録" onClose={onClose}>
      <form
        className="dialog-body"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const title =
            (form.elements.namedItem("title") as HTMLInputElement | null)
              ?.value ?? "";
          const file = (
            form.elements.namedItem("file") as HTMLInputElement | null
          )?.files?.[0];
          const url =
            (form.elements.namedItem("url") as HTMLInputElement | null)
              ?.value ?? "";
          const body =
            kind === "pdf" && file
              ? (() => {
                  const data = new FormData();
                  data.set("title", title);
                  data.set("file", file);
                  return data;
                })()
              : JSON.stringify({ title, url });
          void fetch("/api/documents", {
            method: "POST",
            headers:
              body instanceof FormData
                ? undefined
                : { "content-type": "application/json" },
            body,
          })
            .then(async (response) => {
              if (!response.ok) {
                setFormResult(
                  responseResult(
                    await readApiFailure(response, "登録に失敗しました"),
                  ),
                );
                return;
              }
              reload();
              onClose();
            })
            .catch(() => {
              setFormResult(textResult("登録に失敗しました"));
            });
        }}
      >
        <div className="field">
          資料名
          <Input name="title" aria-label="資料名" required />
        </div>
        <fieldset>
          <legend>形式</legend>
          <div className="field">
            <label>
              <input
                type="radio"
                name="kind"
                checked={kind === "pdf"}
                onChange={() => setKind("pdf")}
              />
              PDF
            </label>
          </div>
          <div className="field">
            <label>
              <input
                type="radio"
                name="kind"
                checked={kind === "url"}
                onChange={() => setKind("url")}
              />
              URL
            </label>
          </div>
        </fieldset>
        {kind === "url" ? (
          <div className="field">
            URL
            <Input name="url" aria-label="URL" type="url" required />
          </div>
        ) : (
          <div className="field">
            PDF を選択
            <input
              name="file"
              aria-label="PDF を選択"
              type="file"
              accept="application/pdf"
              required
            />
          </div>
        )}
        {formResult && (
          <FormResultNotice
            result={formResult}
            canManageContract={canManageContract}
          />
        )}
        <Button className="primary" type="submit">
          登録
        </Button>
      </form>
    </Dialog>
  );
}
export function DocumentsPage() {
  const [params, setParams] = useSearchParams();
  const dialog = params.get("dialog");
  const q = params.get("q") ?? "";
  const result = useApiResult<{ items: DocumentItem[]; total: number }>(
    `/api/documents?q=${encodeURIComponent(q)}`,
    { items: [], total: 0 },
  );
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  return (
    <Page
      title="資料"
      actions={
        <Button
          className="primary"
          onClick={() => {
            params.set("dialog", "register");
            setParams(params);
          }}
        >
          登録
        </Button>
      }
    >
      <div className="toolbar">
        <Search
          value={q}
          onChange={(value) => {
            params.set("q", value);
            setParams(params);
          }}
        />
      </div>
      <State loading={result.loading} error={result.error}>
        <ListTable
          headers={["資料名", "状態", "事例数", "操作"]}
          rows={result.data.items
            .filter((item) => item.title.includes(q))
            .map((item) => [
              item.title,
              item.status,
              String(item.judgmentCaseCount),
              <Button
                key={item.id}
                onClick={() => {
                  void request(
                    `/api/documents/${item.id}/extractions`,
                    "POST",
                  ).then((response) => setFormResult(responseResult(response)));
                }}
              >
                抽出
              </Button>,
            ])}
        />
      </State>
      {formResult && (
        <FormResultNotice
          result={formResult}
          canManageContract={canManageContract}
        />
      )}
      {dialog === "register" && (
        <DocumentDialog
          reload={result.reload}
          onClose={() => {
            params.delete("dialog");
            setParams(params);
          }}
        />
      )}
    </Page>
  );
}

type OrganizationItem = {
  id: string;
  name: string;
  userCount: number;
  judgmentCaseCount: number;
};
type RoleItem = {
  id: string;
  name: string;
  kind: string;
  permissions: string[];
  userCount: number;
};
type UserItem = {
  id: string;
  name: string;
  email: string;
  status: "invited" | "active";
  roles: { id: string; name: string }[];
  organizations: { id: string; name: string }[];
  viewableOrganizations: { id: string; name: string }[];
};
function CsvImport({
  kind,
  onResult,
}: {
  kind: "organizations" | "users";
  onResult: (result: FormResult) => void;
}) {
  return (
    <div className="csv-import">
      <div className="field">
        CSV ファイル
        <input
          type="file"
          aria-label="CSV ファイル"
          accept=".csv,text/csv"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            void file
              .text()
              .then((content) =>
                request("/api/csv-imports", "POST", { kind, content }),
              )
              .then((result) => onResult(responseResult(result)))
              .catch(() => onResult(textResult("読み込みに失敗しました")));
          }}
        />
      </div>
    </div>
  );
}
function UserForm({
  user,
  roles,
  organizations,
  onClose,
  onSaved,
}: {
  user?: UserItem;
  roles: RoleItem[];
  organizations: OrganizationItem[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const [selectedRoles, setSelectedRoles] = useState(
    user?.roles.map((item) => item.id) ?? [],
  );
  const [selectedOrganizations, setSelectedOrganizations] = useState(
    user?.organizations.map((item) => item.id) ?? [],
  );
  const [selectedViewable, setSelectedViewable] = useState(
    user?.viewableOrganizations.map((item) => item.id) ?? [],
  );
  const toggle = (
    values: string[],
    setValues: (value: string[]) => void,
    id: string,
  ) =>
    setValues(
      values.includes(id)
        ? values.filter((value) => value !== id)
        : [...values, id],
    );
  return (
    <Dialog title={user ? "利用者を編集" : "利用者を発行"} onClose={onClose}>
      <form
        className="dialog-body"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const body = {
            email: (form.elements.namedItem("email") as HTMLInputElement).value,
            name: (form.elements.namedItem("name") as HTMLInputElement).value,
            password:
              (form.elements.namedItem("password") as HTMLInputElement).value ||
              undefined,
            roleIds: selectedRoles,
            organizationIds: selectedOrganizations,
            viewableOrganizationIds: selectedViewable,
          };
          void request(
            user ? `/api/users/${user.id}` : "/api/users",
            user ? "PUT" : "POST",
            body,
          ).then((result) =>
            result.ok
              ? (() => {
                  onSaved();
                  onClose();
                })()
              : setFormResult(responseResult(result, grantMessage(result))),
          );
        }}
      >
        {formResult && (
          <FormResultNotice
            result={formResult}
            canManageContract={canManageContract}
            className="alert"
          />
        )}
        <div className="field">
          メールアドレス
          <Input
            name="email"
            aria-label="メールアドレス"
            type="email"
            defaultValue={user?.email}
            required={!user}
            disabled={Boolean(user)}
          />
        </div>
        <div className="field">
          名前
          <Input
            name="name"
            aria-label="名前"
            defaultValue={user?.name}
            required
          />
        </div>
        <div className="field">
          パスワード
          <Input
            name="password"
            aria-label="パスワード"
            type="password"
            required={!user}
            minLength={12}
          />
        </div>
        {[
          ["ロール", roles, selectedRoles, setSelectedRoles],
          [
            "所属組織",
            organizations,
            selectedOrganizations,
            setSelectedOrganizations,
          ],
          [
            "閲覧できる組織",
            organizations,
            selectedViewable,
            setSelectedViewable,
          ],
        ].map(([legend, items, selected, setSelected]) => (
          <fieldset key={legend as string}>
            <legend>{legend as string}</legend>
            {(items as (RoleItem | OrganizationItem)[]).map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={(selected as string[]).includes(item.id)}
                  onChange={() =>
                    toggle(
                      selected as string[],
                      setSelected as (value: string[]) => void,
                      item.id,
                    )
                  }
                />
                {item.name}
              </label>
            ))}
          </fieldset>
        ))}
        <Button className="primary" type="submit">
          {user ? "保存" : "発行"}
        </Button>
      </form>
    </Dialog>
  );
}
export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const result = useApiResult<{ items: UserItem[]; total: number }>(
    `/api/users?q=${encodeURIComponent(q)}`,
    { items: [], total: 0 },
  );
  const roles = useApiResult<{ items: RoleItem[]; total: number }>(
    "/api/roles",
    { items: [], total: 0 },
  );
  const orgs = useApiResult<{ items: OrganizationItem[]; total: number }>(
    "/api/organizations",
    { items: [], total: 0 },
  );
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const selectedUser = result.data.items.find(
    (item) => item.id === params.get("edit"),
  );
  return (
    <Page
      title="利用者"
      actions={
        <Button
          className="primary"
          onClick={() => {
            params.set("dialog", "invite");
            setParams(params);
          }}
        >
          発行
        </Button>
      }
    >
      <div className="toolbar">
        <Search
          value={q}
          onChange={(value) => {
            params.set("q", value);
            setParams(params);
          }}
        />
      </div>
      <State loading={result.loading} error={result.error}>
        <ListTable
          headers={["名前", "メールアドレス", "状態", "ロール", "操作"]}
          rows={result.data.items
            .filter((item) => `${item.name}${item.email}`.includes(q))
            .map((item) => [
              <button
                type="button"
                className="link-button"
                key={item.id}
                onClick={() => {
                  params.set("edit", item.id);
                  setParams(params);
                }}
              >
                {item.name}
              </button>,
              item.email,
              item.status === "active" ? "有効" : "招待中",
              item.roles.map((role) => role.name).join("、"),
              <Button
                key={item.id}
                onClick={() => {
                  params.set("edit", item.id);
                  setParams(params);
                }}
              >
                編集
              </Button>,
            ])}
        />
      </State>
      {formResult && (
        <FormResultNotice
          result={formResult}
          canManageContract={canManageContract}
          role="status"
        />
      )}
      <CsvImport
        kind="users"
        onResult={(next) => {
          setFormResult(next);
          result.reload();
        }}
      />
      {params.get("dialog") === "invite" && (
        <UserForm
          roles={roles.data.items}
          organizations={orgs.data.items}
          onClose={() => {
            params.delete("dialog");
            setParams(params);
          }}
          onSaved={result.reload}
        />
      )}
      {selectedUser && (
        <UserForm
          user={selectedUser}
          roles={roles.data.items}
          organizations={orgs.data.items}
          onClose={() => {
            params.delete("edit");
            setParams(params);
          }}
          onSaved={result.reload}
        />
      )}
    </Page>
  );
}
function OrganizationForm({
  organization,
  onClose,
  onSaved,
}: {
  organization?: OrganizationItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  return (
    <Dialog
      title={organization ? "組織を編集" : "組織を追加"}
      onClose={onClose}
    >
      <form
        className="dialog-body"
        onSubmit={(event) => {
          event.preventDefault();
          const name = (
            event.currentTarget.elements.namedItem("name") as HTMLInputElement
          ).value;
          void request(
            organization
              ? `/api/organizations/${organization.id}`
              : "/api/organizations",
            organization ? "PUT" : "POST",
            { name },
          ).then((result) =>
            result.ok
              ? (() => {
                  onSaved();
                  onClose();
                })()
              : setFormResult(responseResult(result)),
          );
        }}
      >
        <div className="field">
          組織名
          <Input
            name="name"
            aria-label="組織名"
            defaultValue={organization?.name}
            required
          />
        </div>
        {formResult && (
          <FormResultNotice
            result={formResult}
            canManageContract={canManageContract}
          />
        )}
        <Button className="primary" type="submit">
          {organization ? "保存" : "追加"}
        </Button>
      </form>
    </Dialog>
  );
}
export function OrganizationsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const result = useApiResult<{ items: OrganizationItem[]; total: number }>(
    `/api/organizations?q=${encodeURIComponent(q)}`,
    { items: [], total: 0 },
  );
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const editing = result.data.items.find(
    (item) => item.id === params.get("edit"),
  );
  return (
    <Page
      title="組織"
      actions={
        <Button
          className="primary"
          onClick={() => {
            params.set("dialog", "add");
            setParams(params);
          }}
        >
          追加
        </Button>
      }
    >
      <div className="toolbar">
        <Search
          value={q}
          onChange={(value) => {
            params.set("q", value);
            setParams(params);
          }}
        />
      </div>
      <Card>
        <CsvImport
          kind="organizations"
          onResult={(next) => {
            setFormResult(next);
            result.reload();
          }}
        />
        {formResult && (
          <FormResultNotice
            result={formResult}
            canManageContract={canManageContract}
            role="status"
          />
        )}
      </Card>
      <State loading={result.loading} error={result.error}>
        <ListTable
          headers={["組織", "利用者数", "事例数", "操作"]}
          rows={result.data.items
            .filter((item) => item.name.includes(q))
            .map((item) => [
              <button
                type="button"
                className="link-button"
                key={item.id}
                onClick={() => {
                  params.set("edit", item.id);
                  setParams(params);
                }}
              >
                {item.name}
              </button>,
              String(item.userCount),
              String(item.judgmentCaseCount),
              <Button
                key={item.id}
                onClick={() => {
                  params.set("edit", item.id);
                  setParams(params);
                }}
              >
                編集
              </Button>,
            ])}
        />
      </State>
      {(params.get("dialog") === "add" || editing) && (
        <OrganizationForm
          organization={editing}
          onClose={() => {
            params.delete("dialog");
            params.delete("edit");
            setParams(params);
          }}
          onSaved={result.reload}
        />
      )}
    </Page>
  );
}
const permissionLabels: Record<string, string> = {
  viewJudgmentCases: "判断の事例の閲覧",
  viewJudgmentCriteria: "判断軸の閲覧",
  consult: "相談",
  recordJudgment: "判断の記録",
  registerDocuments: "資料の登録",
  manageUsers: "利用者の発行と変更",
  manageOrganizations: "組織の取り込みと変更",
  manageTenantSettings: "テナントの設定",
  manageTenants: "テナントの管理",
};
const paidPermissionLabels: Record<string, string> = {
  manageSubscription: "契約の管理",
  viewAuditLog: "監査ログの閲覧",
  exportTenantData: "データのエクスポート",
};
const grantForbiddenMessage =
  "この権限を割り当てる権限がありません。管理者に確認してください。";
function grantMessage(result: { status: number; message: string }): string {
  return result.status === 403 ? grantForbiddenMessage : result.message;
}
function RolePermissionForm({
  role,
  paidSaasEnabled,
  onSaved,
}: {
  role: RoleItem;
  paidSaasEnabled: boolean;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState(role.permissions);
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const labels = paidSaasEnabled
    ? { ...permissionLabels, ...paidPermissionLabels }
    : permissionLabels;
  return (
    <Card>
      <h2>{role.name}</h2>
      <fieldset>
        {Object.entries(labels).map(([code, label]) => (
          <label className="check" key={code}>
            <input
              type="checkbox"
              name={label}
              checked={selected.includes(code)}
              disabled={role.kind !== "custom"}
              onChange={() =>
                setSelected(
                  selected.includes(code)
                    ? selected.filter((value) => value !== code)
                    : [...selected, code],
                )
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      {role.kind === "custom" && (
        <Button
          className="primary"
          onClick={() => {
            void request(`/api/roles/${role.id}`, "PUT", {
              name: role.name,
              permissions: selected,
            }).then((result) =>
              result.ok
                ? onSaved()
                : setFormResult(responseResult(result, grantMessage(result))),
            );
          }}
        >
          保存
        </Button>
      )}
      {formResult && (
        <FormResultNotice
          result={formResult}
          canManageContract={canManageContract}
        />
      )}
    </Card>
  );
}
export function RolesPage() {
  const result = useApiResult<{ items: RoleItem[]; total: number }>(
    "/api/roles",
    { items: [], total: 0 },
  );
  const [name, setName] = useState("");
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const create = () => {
    void request("/api/roles", "POST", { name, permissions: [] }).then(
      (response) => {
        setFormResult(responseResult(response));
        if (response.ok) {
          setName("");
          result.reload();
        }
      },
    );
  };
  return (
    <Page title="ロール">
      <Card>
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            create();
          }}
        >
          <div className="field">
            ロール名
            <Input
              aria-label="ロール名"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>
          <Button className="primary inline-submit" type="submit">
            作成
          </Button>
        </form>
        {formResult && (
          <FormResultNotice
            result={formResult}
            canManageContract={canManageContract}
            role="status"
          />
        )}
      </Card>
      <State loading={result.loading} error={result.error}>
        <ListTable
          headers={["ロール", "種別", "利用者数"]}
          rows={result.data.items.map((item) => [
            <Link to={`/roles/${item.id}`} key={item.id}>
              {item.name}
            </Link>,
            item.kind === "custom" ? "カスタム" : item.kind,
            String(item.userCount),
          ])}
        />
      </State>
    </Page>
  );
}
export function RoleDetailPage() {
  const { roleId } = useParams();
  const result = useApiResult<RoleItem | null>(`/api/roles/${roleId}`, null);
  const session = useApiResult<{ paidSaasEnabled: boolean }>("/api/session", {
    paidSaasEnabled: false,
  });
  return (
    <Page title="ロールの詳細">
      <State loading={result.loading} error={result.error}>
        {result.data ? (
          <RolePermissionForm
            role={result.data}
            paidSaasEnabled={session.data.paidSaasEnabled}
            onSaved={result.reload}
          />
        ) : (
          <Card>
            <p>データがありません</p>
          </Card>
        )}
      </State>
    </Page>
  );
}
export function SettingsPage() {
  const session = useApiResult<{ user: { name: string } }>("/api/session", {
    user: { name: "" },
  });
  const settings = useApiResult<{
    loginMethods: ("google" | "password")[];
    allowedEmailDomain: string | null;
    totpRequired?: boolean;
  }>("/api/tenant-settings", {
    loginMethods: ["google", "password"],
    allowedEmailDomain: null,
  });
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const saveName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = (
      event.currentTarget.elements.namedItem("name") as HTMLInputElement
    ).value;
    void request("/api/me", "PUT", { name }).then((result) =>
      setFormResult(responseResult(result)),
    );
  };
  const saveSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const methods = ["google", "password"].filter(
      (method) => (form.elements.namedItem(method) as HTMLInputElement).checked,
    ) as ("google" | "password")[];
    const allowedEmailDomain =
      (form.elements.namedItem("domain") as HTMLInputElement).value || null;
    const totpRequired = (
      form.elements.namedItem("totpRequired") as HTMLInputElement | null
    )?.checked;
    void request("/api/tenant-settings", "PUT", {
      loginMethods: methods,
      allowedEmailDomain,
      ...(totpRequired === undefined ? {} : { totpRequired }),
    }).then((result) => setFormResult(responseResult(result)));
  };
  return (
    <Page title="設定">
      <Card>
        <form onSubmit={saveName}>
          <div className="field">
            表示名
            <Input
              name="name"
              aria-label="表示名"
              defaultValue={session.data.user.name}
            />
          </div>
          <Button className="primary" type="submit">
            保存
          </Button>
        </form>
      </Card>
      <Card>
        <form onSubmit={saveSettings}>
          <fieldset>
            <legend>ログイン方法</legend>
            <div className="field">
              <label>
                <input
                  name="google"
                  type="checkbox"
                  defaultChecked={settings.data.loginMethods.includes("google")}
                />
                Google
              </label>
            </div>
            <div className="field">
              <label>
                <input
                  name="password"
                  type="checkbox"
                  defaultChecked={settings.data.loginMethods.includes(
                    "password",
                  )}
                />
                パスワード
              </label>
            </div>
          </fieldset>
          {settings.data.totpRequired !== undefined && (
            <div className="field">
              <label>
                <input
                  name="totpRequired"
                  type="checkbox"
                  defaultChecked={settings.data.totpRequired}
                />
                二要素認証を全員に必須にする
              </label>
            </div>
          )}
          <div className="field">
            許可するメールドメイン
            <Input
              name="domain"
              aria-label="許可するメールドメイン"
              defaultValue={settings.data.allowedEmailDomain ?? ""}
            />
          </div>
          <Button className="primary" type="submit">
            設定を保存
          </Button>
        </form>
        {formResult && (
          <FormResultNotice
            result={formResult}
            canManageContract={canManageContract}
            role="status"
          />
        )}
      </Card>
    </Page>
  );
}
type TenantItem = {
  id: string;
  name: string;
  userCount: number;
  ownerEmails: string[];
};
export function TenantsPage() {
  const result = useApiResult<{ items: TenantItem[]; total: number }>(
    "/api/tenants",
    { items: [], total: 0 },
  );
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    void request("/api/tenants", "POST", {
      name: (form.elements.namedItem("name") as HTMLInputElement).value,
      ownerEmail: (form.elements.namedItem("email") as HTMLInputElement).value,
      ownerName: (form.elements.namedItem("ownerName") as HTMLInputElement)
        .value,
      ownerPassword:
        (form.elements.namedItem("password") as HTMLInputElement).value ||
        undefined,
    }).then((response) => {
      setFormResult(responseResult(response));
      if (response.ok) {
        form.reset();
        result.reload();
      }
    });
  };
  return (
    <Page title="テナント">
      <Card>
        <form onSubmit={create}>
          <div className="field">
            テナント名
            <Input name="name" aria-label="テナント名" required />
          </div>
          <div className="field">
            Owner のメールアドレス
            <Input
              name="email"
              aria-label="Owner のメールアドレス"
              type="email"
              required
            />
          </div>
          <div className="field">
            Owner の名前
            <Input name="ownerName" aria-label="Owner の名前" required />
          </div>
          <div className="field">
            Owner のパスワード
            <Input
              name="password"
              aria-label="Owner のパスワード"
              type="password"
              minLength={12}
            />
          </div>
          <Button className="primary" type="submit">
            作成
          </Button>
        </form>
        {formResult && (
          <FormResultNotice
            result={formResult}
            canManageContract={canManageContract}
            role="status"
          />
        )}
      </Card>
      <State loading={result.loading} error={result.error}>
        <ListTable
          headers={["テナント", "利用者数", "Owner"]}
          rows={result.data.items.map((item) => [
            item.name,
            String(item.userCount),
            item.ownerEmails.join("、"),
          ])}
        />
      </State>
    </Page>
  );
}
