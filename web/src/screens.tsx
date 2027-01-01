export {
  AccountSecurityPage,
  LoginEnrollmentPage,
  LoginSecondFactorPage,
  PasswordResetConfirmPage,
  PasswordResetPage,
} from "./screens/accountSecurity/index";
export { AuditLogPage } from "./screens/audit/index";

import {
  LoginAlternatives,
  LoginLinks,
} from "./adapter/presentation/loginOptions";
import { useSignupOffering } from "./screens/signup/adapter/repository/useSignupOffering";

export { SubscriptionPage } from "./screens/billing/index";
export { TenantExportPage } from "./screens/lifecycle/index";
export {
  LegalPage,
  SignupConfirmPage,
  SignupPage,
  SignupPlanPage,
  SignupVerifyPage,
} from "./screens/signup/index";
export { SsoSettingsPage } from "./screens/sso/index";
export { UsagePage } from "./screens/usage/index";

import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Files,
  FileText,
  FolderOpen,
  Globe2,
  Users,
} from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ApiFailureNotice } from "./adapter/presentation/ApiFailureNotice";
import {
  canReadJudgmentCriteria,
  ownerTenantNameForRow,
  shouldLoadTenants,
} from "./adapter/presentation/accessGate";
import { useBrandName } from "./adapter/presentation/brandName";
import { buildLineChartModel } from "./adapter/presentation/chart";
import {
  ConsultSubmitButton,
  consultationFailureMessage,
} from "./adapter/presentation/consultSubmit";
import { deciderLabel } from "./adapter/presentation/deciderLabel";
import { DocumentDetailHeader } from "./adapter/presentation/documentDetailHeader";
import { DocumentExtractionControl } from "./adapter/presentation/documentExtractionControl";
import { DocumentExtractionNotice } from "./adapter/presentation/documentExtractionNotice";
import {
  type DocumentJudgment,
  DocumentJudgmentList,
} from "./adapter/presentation/documentJudgmentList";
import { DocumentSourceLink } from "./adapter/presentation/documentSourceLink";
import { FormResultNotice } from "./adapter/presentation/FormResultNotice";
import { JudgmentCaseContent } from "./adapter/presentation/judgmentCaseContent";
import { Page } from "./adapter/presentation/layout";
import { usePaidSaasEnabled } from "./adapter/presentation/productName";

import { useCanManageContract } from "./adapter/presentation/sessionPermissions";
import {
  Button,
  Card,
  Dialog,
  FileDropZone,
  Input,
  SearchField,
  Tabs,
} from "./adapter/presentation/ui";
import {
  type ApiFailure,
  apiFailureMessage,
  readApiFailure,
} from "./adapter/repository/apiFailure";
import { submitConsultation } from "./adapter/repository/consultations";
import {
  type FormResult,
  responseResult,
  textResult,
} from "./adapter/repository/formResult";
import {
  createDocument,
  deleteAttachment,
  redirectUnauthorized,
  useAttachmentRows,
} from "./adapter/repository/useApi";
import {
  loginErrorMessage,
  passwordLoginFailed,
} from "./screens/accountSecurity/domain/loginError";

import { apiResultReducer, initialApiResultState } from "./shared/apiResult";
import { safeNextPath } from "./shared/loginPath";

type ApiResult<T> = {
  data: T;
  loading: boolean;
  error: ApiFailure | null;
  reload: () => void;
};
function useApiResult<T>(path: string | null, fallback: T): ApiResult<T> {
  const [state, dispatch] = useReducer(
    apiResultReducer<T>,
    initialApiResultState(fallback, path !== null),
  );
  const sequence = useRef(0);
  const failureStatus = useRef(0);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (path === null) {
      dispatch({ type: "reset", data: fallback });
      return;
    }
    sequence.current += 1;
    const current = sequence.current;
    let responseFailureStatus = 0;
    dispatch({ type: "requested", path, sequence: current });
    fetch(path)
      .then(async (response) => {
        if (redirectUnauthorized(response.status)) {
          dispatch({ type: "abandoned", path, sequence: current });
          return;
        }
        if (!response.ok) {
          const failure = await readApiFailure(
            response,
            "読み込みに失敗しました",
          );
          responseFailureStatus = failure.status;
          throw new Error(failure.message);
        }
        const body = (await response.json()) as T;
        dispatch({ type: "succeeded", path, sequence: current, data: body });
      })
      .catch((reason: unknown) => {
        if (current === sequence.current)
          failureStatus.current = responseFailureStatus;
        dispatch({
          type: "failed",
          path,
          sequence: current,
          message:
            reason instanceof Error ? reason.message : "読み込みに失敗しました",
        });
      });
  }, [path, version]);
  return {
    data: state.data,
    loading: state.loading,
    error: state.error
      ? { status: failureStatus.current, message: state.error }
      : null,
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
  if (redirectUnauthorized(response.status))
    return { ok: false, status: response.status, message: "" };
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
export function Search({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <SearchField value={value ?? ""} onChange={(next) => onChange?.(next)} />
  );
}
export function State({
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
export function ListTable({
  headers,
  rows,
  empty = "データがありません",
  className,
}: {
  headers: string[];
  rows: ReactNode[][];
  empty?: string;
  className?: string;
}) {
  return (
    <>
      <table className={className ? `t ${className}` : "t"}>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length > 0
            ? rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      className={
                        className === "user-list-table"
                          ? [
                              "short-cell user-column-name",
                              "short-cell user-column-email",
                              "short-cell user-column-tenant",
                              "short-cell user-column-role",
                              "long-cell user-column-organizations",
                              "long-cell user-column-viewable-organizations",
                              "short-cell user-column-status",
                              "short-cell user-column-actions",
                            ][cellIndex]
                          : className === "organization-list-table"
                            ? [
                                "short-cell organization-column-name",
                                "short-cell organization-column-tenant",
                                "long-cell organization-column-documents",
                                "short-cell organization-column-count",
                                "short-cell organization-column-actions",
                              ][cellIndex]
                            : undefined
                      }
                      data-label={headers[cellIndex]}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            : null}
        </tbody>
      </table>
      {rows.length === 0 && <div className="empty-state">{empty}</div>}
      <div className="count">{rows.length} 件</div>
    </>
  );
}
export function LoginPage({
  errorCode = new URLSearchParams(window.location.search).get("error"),
}: {
  errorCode?: string | null;
} = {}) {
  const navigate = useNavigate();
  const { offering } = useSignupOffering();
  const paidFeaturesOn = offering !== null;
  const brandName = useBrandName();
  const paidSaasEnabled = usePaidSaasEnabled();
  const googleError =
    new URLSearchParams(window.location.search).get("error") === "google";
  const [passwordFailed, setPasswordFailed] = useState(false);
  const errorMessage = passwordFailed
    ? loginErrorMessage(passwordLoginFailed)
    : errorCode === null || googleError
      ? null
      : loginErrorMessage(errorCode);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/auth/google")
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Google login availability request failed");
        return (await response.json()) as { configured?: unknown };
      })
      .then((result) => {
        if (active) setGoogleConfigured(result.configured === true);
      })
      .catch((reason: unknown) => {
        console.error("Google login availability request failed", reason);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <main className="login-screen">
      <Card
        className={
          paidSaasEnabled === true ? "login-card stacked-form" : "login-card"
        }
      >
        <h1>{brandName || "\u00a0"}</h1>
        {googleError && (
          <div role="alert" className="alert">
            Google でログインできませんでした
          </div>
        )}
        {errorMessage !== null && (
          <div role="alert" className="alert">
            {errorMessage}
          </div>
        )}
        <LoginAlternatives
          googleLogin={googleConfigured ? <GoogleLoginButton /> : null}
          paidFeaturesOn={paidFeaturesOn}
        />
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
              navigate(safeNextPath(window.location.search));
            });
          }}
        >
          <label htmlFor="login-email">
            メール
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
        <LoginLinks paidFeaturesOn={paidFeaturesOn} />
      </Card>
    </main>
  );
}
export function GoogleLoginButton() {
  return (
    <a className="btn btn-google w100" href="/api/auth/google/start">
      Google でログイン
    </a>
  );
}
export function ApiState({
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
        <div className="kpi-row two">
          <Metric
            label="判断未記録の相談"
            value={String(result.data.unrecordedConsultationCount)}
            to="/consultations?status=unrecorded"
            Icon={AlertCircle}
          />
          <Metric
            label="抽出結果の確認待ち資料"
            value={String(result.data.documentsAwaitingReviewCount)}
            to="/documents?status=review"
            Icon={FolderOpen}
          />
        </div>
        <div className="kpi-row">
          <Metric
            label="判断の事例"
            value={String(result.data.judgmentCaseCount)}
            to="/judgment-cases"
            Icon={BookOpen}
          />
          <Metric
            label="判断軸"
            value={String(result.data.judgmentCriterionCount)}
            to="/judgment-criteria"
            Icon={CheckCircle2}
          />
          <Metric
            label="抽出済みの資料"
            value={
              result.data.extractedDocumentCount === null
                ? "—"
                : String(result.data.extractedDocumentCount)
            }
            to="/documents?status=extracted"
            Icon={FileText}
          />
        </div>
        <Card aria-label="組織ごとの判断の事例">
          <h2>
            <Building2 aria-hidden="true" />
            組織ごとの判断の事例
          </h2>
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
export function Metric({
  label,
  value,
  to,
  Icon,
}: {
  label: string;
  value: string;
  to: string;
  Icon: typeof AlertCircle;
}) {
  return (
    <Link className="metric" to={to}>
      <span className="kpi-l">
        <Icon className="i" aria-hidden="true" />
        {label}
      </span>
      <strong className="metric-number num">{value}</strong>
    </Link>
  );
}
type JudgmentCaseItem = {
  id: string;
  situation: string;
  decision: string;
  reason: string;
  similarity?: string | null;
  decidedOn?: string | null;
  deciders: { name: string; organizationName: string }[];
  criteria: ({ id: string; name: string } | string)[];
  citation: {
    documentId: string;
    documentTitle: string;
    page: number | null;
    quote: string;
    url: string | null;
  } | null;
  attachments?: AttachmentItem[];
  createdAt?: string;
};
const EMPTY_MARKER = "—";
type AttachmentItem = {
  id: string;
  kind: "image" | "csv";
  fileName: string;
  mediaType: string;
  byteSize: number;
  url: string;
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
    organizationId: string;
    decidedOn: string;
    criteria: string[];
    deciders: { id: string; name: string; organizationId: string }[];
  } | null;
  attachments?: AttachmentItem[];
};

function repositoryName(url: string | null) {
  if (!url) return "—";
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "github.com") return "—";
    const parts = parsed.pathname.split("/").filter(Boolean);
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : "—";
  } catch {
    return "—";
  }
}
function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
export function SimilarJudgmentCaseCard({ item }: { item: JudgmentCaseItem }) {
  return (
    <div className="item case">
      <dl className="dl2">
        {item.similarity && (
          <>
            <dt>似ている点</dt>
            <dd>{item.similarity}</dd>
          </>
        )}
        <dt>状況</dt>
        <dd>{item.situation}</dd>
        <dt>判断</dt>
        <dd className="clamp3 strong-t">{item.decision}</dd>
        <dt>理由</dt>
        <dd className="clamp3">{item.reason || EMPTY_MARKER}</dd>
        <dt>判断軸</dt>
        <dd>
          {item.criteria.length > 0 ? (
            <span className="badges">
              {item.criteria.map((criterionItem) => (
                <span
                  className="badge b-crit"
                  key={
                    typeof criterionItem === "string"
                      ? criterionItem
                      : criterionItem.id
                  }
                >
                  {typeof criterionItem === "string"
                    ? criterionItem
                    : criterionItem.name}
                </span>
              ))}
            </span>
          ) : (
            "—"
          )}
        </dd>
        <dt>原文の引用</dt>
        <dd>
          {item.citation?.quote ? (
            <blockquote className="quote">{item.citation.quote}</blockquote>
          ) : (
            "—"
          )}
        </dd>
      </dl>
      <div className="meta case-meta">
        {(item.deciders.length === 0 ||
          item.deciders.some(
            (decider) => decider.name !== decider.organizationName,
          )) && <span>判断者: {item.deciders[0]?.name || EMPTY_MARKER}</span>}
        {item.deciders[0]?.organizationName && (
          <span>
            組織:{" "}
            <span className="badge">{item.deciders[0].organizationName}</span>
          </span>
        )}
        {item.createdAt && (
          <time dateTime={item.createdAt}>
            {new Date(item.createdAt).toLocaleDateString("ja-JP")}
          </time>
        )}
        {item.citation?.url && (
          <span>
            <span>出所</span>: <DocumentSourceLink url={item.citation.url} />
          </span>
        )}
        {item.decidedOn && (
          <span>
            <span>日付</span>:{" "}
            <time dateTime={item.decidedOn}>{item.decidedOn}</time>
          </span>
        )}
        <Link className="link" to={`/judgment-cases/${item.id}`}>
          詳細
        </Link>
      </div>
    </div>
  );
}
const chartColors = ["#2f5e9e", "#2e6b4f", "#b05a3c", "#7b4f9d"];
export function LineChart({ rows }: { rows: string[][] }) {
  const model = buildLineChartModel(rows);
  const maximum = model.yTicks.at(-1) ?? 1;
  const chartLeft = 70;
  const chartRight = 530;
  const chartBottom = 190;
  const paths = model.series.map((series) =>
    series.values
      .map(
        (value, rowIndex) =>
          `${rowIndex ? "L" : "M"}${chartLeft + (rowIndex * (chartRight - chartLeft)) / Math.max(series.values.length - 1, 1)},${chartBottom - (value / maximum) * 155}`,
      )
      .join(" "),
  );
  return (
    <div className="csv-chart-wrap">
      <div
        role="img"
        aria-label="CSV 数値列の折れ線グラフ"
        className="csv-chart"
      >
        <svg viewBox="0 0 560 270">
          <title>折れ線グラフ</title>
          <path
            d={`M${chartLeft} 25V${chartBottom}H${chartRight}`}
            className="chart-axis"
          />
          <text x={chartLeft} y="15">
            {model.yAxisName}
          </text>
          {model.yTicks.map((tick) => (
            <text key={tick} x="2" y={chartBottom - (tick / maximum) * 155}>
              {tick}
            </text>
          ))}
          {paths.map((path, index) => (
            <path
              key={path}
              d={path}
              className="chart-line"
              style={{ stroke: chartColors[index % chartColors.length] }}
            />
          ))}
          <text x={(chartLeft + chartRight) / 2} y="250" textAnchor="middle">
            {model.xAxisName}
          </text>
          {model.xLabels.map((label, index) => (
            <text
              key={label}
              x={
                chartLeft +
                (index * (chartRight - chartLeft)) /
                  Math.max(model.xLabels.length - 1, 1)
              }
              y="220"
              textAnchor="middle"
            >
              {label.match(/^\d{4}-(\d{2}-\d{2})$/u)?.[1] ?? label}
            </text>
          ))}
        </svg>
        <div className="chart-legend">
          {model.series.map((series) => (
            <span key={series.name}>
              <i
                style={{
                  backgroundColor:
                    chartColors[
                      model.series.indexOf(series) % chartColors.length
                    ],
                }}
              />
              {series.name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
export function CsvAttachment({
  attachment,
  rows,
  compact = false,
}: {
  attachment: AttachmentItem;
  rows: string[][] | null;
  compact?: boolean;
}) {
  if (!rows) return <p role="status">CSVを読み込み中</p>;
  const headers = rows[0] ?? [];
  if (compact)
    return (
      <details className="history-csv">
        <summary>{attachment.fileName}</summary>
        <div className="attachment-csv compact">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {headers.map((header) => (
                    <th key={header}>{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(1, 6).map((row, index) => (
                  <tr key={index}>
                    {headers.map((_, cellIndex) => (
                      <td key={cellIndex}>{row[cellIndex] ?? ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <LineChart rows={rows} />
        </div>
      </details>
    );
  return (
    <div className="attachment-csv">
      <div className="attachment-meta">
        <strong className="break-all">{attachment.fileName}</strong>
        <span>
          {formatBytes(attachment.byteSize)}・{Math.max(rows.length - 1, 0)} 行
        </span>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {headers.map((header) => (
                <th key={header}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(1, 51).map((row, index) => (
              <tr key={index}>
                {headers.map((_, cellIndex) => (
                  <td key={cellIndex}>{row[cellIndex] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!compact && <LineChart rows={rows} />}
    </div>
  );
}
export function AttachmentList({
  attachments = [],
  canDelete = false,
  rowsById = {},
  onDelete,
}: {
  attachments?: AttachmentItem[];
  canDelete?: boolean;
  rowsById?: Record<string, string[][] | null>;
  onDelete?: (attachment: AttachmentItem) => void;
}) {
  if (!attachments.length) return null;
  return (
    <div className="attachments">
      <h2>添付資料（{attachments.length}件）</h2>
      {attachments.map((attachment) => (
        <article className="attachment" key={attachment.id}>
          {attachment.kind === "image" ? (
            <img src={attachment.url} alt={attachment.fileName} />
          ) : (
            <CsvAttachment
              attachment={attachment}
              rows={rowsById[attachment.id] ?? null}
            />
          )}
          {attachment.kind === "image" && (
            <div className="attachment-meta">
              <strong className="break-all">{attachment.fileName}</strong>
              <span>{formatBytes(attachment.byteSize)}</span>
            </div>
          )}
          {canDelete && (
            <Button
              className="destructive"
              onClick={() => {
                onDelete?.(attachment);
              }}
            >
              添付を削除
            </Button>
          )}
        </article>
      ))}
    </div>
  );
}
function AttachmentListContainer({
  attachments = [],
  canDelete = false,
  rowsById = {},
  onDelete,
}: {
  attachments?: AttachmentItem[];
  canDelete?: boolean;
  rowsById?: Record<string, string[][] | null>;
  onDelete?: (attachment: AttachmentItem) => void;
}) {
  return (
    <AttachmentList
      attachments={attachments}
      canDelete={canDelete}
      rowsById={rowsById}
      onDelete={onDelete}
    />
  );
}
export function ConsultNewPage() {
  const navigate = useNavigate();
  const [situation, setSituation] = useState("");
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [organizationId, setOrganizationId] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [error, setError] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const orgs = useApiResult<{ items: OrganizationItem[]; total: number }>(
    "/api/organizations",
    { items: [], total: 0 },
  );
  return (
    <Page title="相談">
      <div className="consult-grid">
        <div className="consult-left">
          <Card
            className="area-situation"
            aria-labelledby="consult-situation-title"
          >
            <h2 id="consult-situation-title">
              <ClipboardList aria-hidden="true" />
              状況
            </h2>
            <label>
              <span className="sr-only">状況</span>
              <textarea
                className="ta"
                aria-label="状況"
                value={situation}
                onChange={(event) => setSituation(event.target.value)}
              />
            </label>
            <div className="consult-controls">
              <label>
                <span className="sr-only">組織</span>
                <select
                  aria-label="組織"
                  value={organizationId}
                  onChange={(event) => setOrganizationId(event.target.value)}
                >
                  <option value="">組織: すべて</option>
                  {orgs.data.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <ConsultSubmitButton
                pending={pending}
                onClick={() => {
                  if (pendingRef.current) return;
                  pendingRef.current = true;
                  setPending(true);
                  setError(null);
                  const body = attachments.length
                    ? (() => {
                        const data = new FormData();
                        data.set("situation", situation);
                        if (organizationId)
                          data.set("organizationId", organizationId);
                        attachments.forEach((file) => {
                          data.append("attachment", file);
                        });
                        return data;
                      })()
                    : JSON.stringify({
                        situation,
                        organizationId: organizationId || undefined,
                      });
                  void submitConsultation(body, consultationFailureMessage)
                    .then((result) => {
                      if (result.kind === "saved")
                        navigate(`/consultations/${result.id}`);
                      else if (result.kind === "failed")
                        setError(
                          responseResult(
                            { status: result.status, message: result.message },
                            result.message,
                          ),
                        );
                    })
                    .finally(() => {
                      pendingRef.current = false;
                      setPending(false);
                    });
                }}
              />
            </div>
            <FileDropZone
              label="画像・CSV を選択"
              inputLabel="添付資料"
              accept="image/png,image/jpeg,image/webp,.csv"
              multiple
              onChange={(event) =>
                setAttachments(Array.from(event.target.files ?? []))
              }
            />
            {attachments.length > 0 && (
              <ul className="file-list">
                {attachments.map((file, index) => (
                  <li key={`${file.name}-${index}`}>
                    <span className="break-all">{file.name}</span>
                    <span>{formatBytes(file.size)}</span>
                    <Button
                      type="button"
                      onClick={() =>
                        setAttachments((current) =>
                          current.filter((_, fileIndex) => fileIndex !== index),
                        )
                      }
                    >
                      削除
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {error && (
              <FormResultNotice
                result={error}
                canManageContract={canManageContract}
                className="alert"
              />
            )}
          </Card>
        </div>
        <Card className="area-similar" aria-labelledby="consult-similar-title">
          <div className="card-h with-count">
            <h2 id="consult-similar-title">
              <BookOpen aria-hidden="true" />
              似た判断の事例
            </h2>
            <span className="count">0 件</span>
          </div>
          <div className="empty-state">
            相談すると、似た判断の事例が表示されます
          </div>
        </Card>
      </div>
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
  const [organizationId, setOrganizationId] = useState("");
  const [criterionIds, setCriterionIds] = useState<string[]>([]);
  const [newCriterionName, setNewCriterionName] = useState("");
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const rowsById = useAttachmentRows(attachments);
  const session = useApiResult<{
    user: { id: string; organizationIds: string[] };
    permissions: string[];
  }>("/api/session", {
    user: { id: "", organizationIds: [] },
    permissions: [],
  });
  const organizations = useApiResult<{ items: OrganizationItem[] }>(
    "/api/organizations",
    { items: [] },
  );
  const criteria = useApiResult<{ items: { id: string; name: string }[] }>(
    canReadJudgmentCriteria(session.data.permissions)
      ? "/api/judgment-criteria"
      : null,
    { items: [] },
  );
  const memberOrganizations = organizations.data.items.filter((organization) =>
    session.data.user.organizationIds.includes(organization.id),
  );
  const todayJst = new Date(Date.now() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  useEffect(
    () => setAttachments(result.data.attachments ?? []),
    [result.data.attachments],
  );
  return (
    <Page title="相談">
      <ApiState loading={result.loading} error={result.error}>
        <div className="consult-grid">
          <Card
            className="area-situation"
            aria-labelledby="answer-situation-title"
          >
            <div className="card-h">
              <h2 id="answer-situation-title">
                <ClipboardList aria-hidden="true" />
                状況
              </h2>
            </div>
            <p>{result.data.situation}</p>
            <div className="situation-attachments">
              <AttachmentListContainer
                attachments={attachments}
                rowsById={rowsById}
                canDelete={session.data.user.id === result.data.askedBy.id}
                onDelete={(attachment) => {
                  if (!window.confirm("この添付を削除しますか？")) return;
                  void deleteAttachment(attachment.url).then((deleted) => {
                    if (deleted)
                      setAttachments((current) =>
                        current.filter((item) => item.id !== attachment.id),
                      );
                  });
                }}
              />
            </div>
          </Card>
          <Card className="area-similar" aria-label="似た判断の事例">
            <div className="card-h with-count">
              <h2>
                <BookOpen aria-hidden="true" />
                似た判断の事例
              </h2>
              <span className="count">
                {result.data.judgmentCases.length} 件
              </span>
            </div>
            <div className="cards">
              {result.data.judgmentCases.length === 0 && (
                <p className="empty-state">似た判断の事例はありません</p>
              )}
              {result.data.judgmentCases.map((item) => (
                <SimilarJudgmentCaseCard key={item.id} item={item} />
              ))}
            </div>
          </Card>
          <Card className="area-record" aria-label="判断の記録">
            <div className="card-h">
              <h2>
                <ClipboardList aria-hidden="true" />
                判断の記録
              </h2>
            </div>
            {session.loading || organizations.loading ? (
              <p role="status">読み込み中</p>
            ) : session.error || organizations.error ? (
              <p role="alert">
                {(session.error ?? organizations.error)?.message}
              </p>
            ) : memberOrganizations.length === 0 ? (
              <JudgmentRecordNoMembershipNotice />
            ) : (
              <JudgmentRecordForm
                organizations={memberOrganizations}
                organizationId={
                  organizationId ||
                  (memberOrganizations.length === 1
                    ? memberOrganizations[0].id
                    : "")
                }
                date={todayJst}
                criteria={criteria.data.items}
                criterionIds={criterionIds}
                newCriterionName={newCriterionName}
                decision={decision}
                reason={reason}
                onOrganizationChange={setOrganizationId}
                onCriterionChange={(id) =>
                  setCriterionIds((current) =>
                    current.includes(id)
                      ? current.filter((value) => value !== id)
                      : [...current, id],
                  )
                }
                onNewCriterionNameChange={setNewCriterionName}
                onDecisionChange={setDecision}
                onReasonChange={setReason}
                onSubmit={() => {
                  void request(
                    `/api/consultations/${consultationId}/judgment`,
                    "PUT",
                    {
                      decision,
                      reason,
                      organizationId:
                        organizationId || memberOrganizations[0]?.id,
                      criterionIds,
                      newCriterionNames: newCriterionName.trim()
                        ? [newCriterionName]
                        : [],
                    },
                  ).then((response) =>
                    setFormResult(
                      responseResult(
                        response,
                        response.ok ? "記録しました" : response.message,
                      ),
                    ),
                  );
                }}
              />
            )}
            {formResult && (
              <FormResultNotice
                result={formResult}
                canManageContract={canManageContract}
                role="status"
                className={
                  formResult.kind === "text" &&
                  formResult.text === "記録しました"
                    ? "success"
                    : "alert"
                }
              />
            )}
          </Card>
        </div>
      </ApiState>
    </Page>
  );
}
export function JudgmentRecordNoMembershipNotice() {
  return (
    <p>
      判断の記録には<span>組織への所属</span>が必要です。
      <span>テナントの Owner</span>
      に所属の追加を依頼してください。
    </p>
  );
}
export function JudgmentRecordForm({
  organizations,
  organizationId,
  date,
  criteria,
  criterionIds,
  newCriterionName,
  decision,
  reason,
  onOrganizationChange,
  onCriterionChange,
  onNewCriterionNameChange,
  onDecisionChange,
  onReasonChange,
  onSubmit,
}: {
  organizations: OrganizationItem[];
  organizationId: string;
  date: string;
  criteria: { id: string; name: string }[];
  criterionIds: string[];
  newCriterionName: string;
  decision: string;
  reason: string;
  onOrganizationChange: (value: string) => void;
  onCriterionChange: (value: string) => void;
  onNewCriterionNameChange: (value: string) => void;
  onDecisionChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <>
      <label>
        組織
        <select
          aria-label="組織"
          value={organizationId}
          onChange={(event) => onOrganizationChange(event.target.value)}
        >
          <option value="">組織を選択</option>
          {organizations.map((organization) => (
            <option value={organization.id} key={organization.id}>
              {organization.name}
            </option>
          ))}
        </select>
      </label>
      <p>
        日付: <time>{date}</time>
      </p>
      <fieldset aria-label="判断軸">
        <legend>判断軸</legend>
        <div className="judgment-record-criteria">
          {criteria.map((criterion) => (
            <label className="check" key={criterion.id}>
              <input
                type="checkbox"
                checked={criterionIds.includes(criterion.id)}
                onChange={() => onCriterionChange(criterion.id)}
              />
              {criterion.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label
        className="judgment-record-new-criterion"
        htmlFor="judgment-record-new-criterion"
      >
        判断軸を追加
        <Input
          id="judgment-record-new-criterion"
          aria-label="判断軸を追加"
          value={newCriterionName}
          onChange={(event) => onNewCriterionNameChange(event.target.value)}
          maxLength={50}
        />
      </label>
      <div className="two-col">
        <label>
          判断
          <textarea
            aria-label="判断"
            value={decision}
            onChange={(event) => onDecisionChange(event.target.value)}
          />
        </label>
        <label>
          理由
          <textarea
            aria-label="理由"
            value={reason}
            onChange={(event) => onReasonChange(event.target.value)}
          />
        </label>
      </div>
      <div className="row-btns">
        <Button className="primary" onClick={onSubmit}>
          判断を記録
        </Button>
      </div>
    </>
  );
}
export function ConsultHistoryPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "";
  const scope = params.get("scope") ?? "mine";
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
  const [consultations, setConsultations] = useState<
    Record<string, ConsultationItem>
  >({});
  useEffect(() => {
    let active = true;
    Promise.all(
      result.data.items.map(async (item) => {
        const response = await fetch(`/api/consultations/${item.id}`);
        return [item.id, (await response.json()) as ConsultationItem] as const;
      }),
    ).then((entries) => {
      if (active) setConsultations(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [result.data.items]);
  const historyAttachments = result.data.items.flatMap(
    (item) => consultations[item.id]?.attachments ?? [],
  );
  const rowsById = useAttachmentRows(historyAttachments);
  return (
    <Page title="相談の履歴">
      <Tabs
        value={scope}
        items={[
          { value: "mine", label: "自分の相談" },
          { value: "organization", label: "組織の相談" },
        ]}
        onChange={(value) => {
          params.set("scope", value);
          setParams(params);
        }}
      />
      <div className="toolbar">
        <Search
          value={q}
          onChange={(value) => {
            params.set("q", value);
            setParams(params);
          }}
        />
        <select
          aria-label="状態"
          value={status}
          onChange={(event) => {
            params.set("status", event.target.value);
            setParams(params);
          }}
        >
          <option value="">状態: すべて</option>
          <option value="recorded">状態: 記録済み</option>
          <option value="unrecorded">状態: 未記録</option>
        </select>
      </div>
      <ApiState loading={result.loading} error={result.error}>
        <ListTable
          headers={["相談の内容", "判断軸", "状態"]}
          rows={result.data.items.map((item) => [
            <>
              <Link to={`/consultations/${item.id}`}>{item.situation}</Link>
              {scope === "organization" && (
                <span className="history-asker">{item.askedBy.name}</span>
              )}
              <HistoryAttachments
                attachments={consultations[item.id]?.attachments ?? []}
                rowsById={rowsById}
              />
            </>,
            [
              ...new Set(
                consultations[item.id]?.judgmentCases.flatMap((judgmentCase) =>
                  judgmentCase.criteria.map((criterion) =>
                    typeof criterion === "string" ? criterion : criterion.name,
                  ),
                ) ?? [],
              ),
            ].join("、") || "—",
            item.recorded ? "記録済み" : "未記録",
          ])}
        />
      </ApiState>
    </Page>
  );
}
export function HistoryAttachments({
  attachments,
  rowsById,
}: {
  attachments: AttachmentItem[];
  rowsById: Record<string, string[][] | null>;
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="history-attachments">
      {attachments.map((attachment) =>
        attachment.kind === "image" ? (
          <img
            key={attachment.id}
            src={attachment.url}
            alt={attachment.fileName}
          />
        ) : (
          <CsvAttachment
            key={attachment.id}
            attachment={attachment}
            rows={rowsById[attachment.id] ?? null}
            compact
          />
        ),
      )}
    </div>
  );
}
export function JudgmentCasesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const organization = params.get("organization") ?? "";
  const criterion = params.get("criterion") ?? "";
  const orgs = useApiResult<{ items: OrganizationItem[]; total: number }>(
    "/api/organizations",
    { items: [], total: 0 },
  );
  const criteria = useApiResult<{
    items: { id: string; name: string }[];
    total: number;
  }>("/api/judgment-criteria", { items: [], total: 0 });
  const result = useApiResult<{ items: JudgmentCaseItem[]; total: number }>(
    `/api/judgment-cases?q=${encodeURIComponent(q)}${organization ? `&organization=${organization}` : ""}${criterion ? `&criterion=${criterion}` : ""}`,
    { items: [], total: 0 },
  );
  return (
    <Page
      title="判断の事例"
      actions={
        <Link className="button primary" to="/consultations/new">
          相談へ
        </Link>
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
        <select
          aria-label="組織"
          value={organization}
          onChange={(event) => {
            params.set("organization", event.target.value);
            setParams(params);
          }}
        >
          <option value="">組織: すべて</option>
          {orgs.data.items.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          aria-label="判断軸"
          value={criterion}
          onChange={(event) => {
            params.set("criterion", event.target.value);
            setParams(params);
          }}
        >
          <option value="">判断軸: すべて</option>
          {criteria.data.items.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <ApiState loading={result.loading} error={result.error}>
        <div className="cards cols2">
          {result.data.items.map((item) => (
            <div className="item case" key={item.id}>
              <dl className="dl2">
                <dt>判断</dt>
                <dd className="clamp3 strong-t">{item.decision}</dd>
                <dt>理由</dt>
                <dd className="clamp3">{item.reason || EMPTY_MARKER}</dd>
              </dl>
              {item.citation?.quote && (
                <blockquote className="quote">{item.citation.quote}</blockquote>
              )}
              {item.criteria.length > 0 && (
                <div className="badges">
                  {item.criteria.map((criterionItem) => (
                    <span
                      className="badge b-crit"
                      key={
                        typeof criterionItem === "string"
                          ? criterionItem
                          : criterionItem.id
                      }
                    >
                      {typeof criterionItem === "string"
                        ? criterionItem
                        : criterionItem.name}
                    </span>
                  ))}
                </div>
              )}
              <div className="meta case-meta">
                {item.deciders[0]?.organizationName && (
                  <span className="badge">
                    {item.deciders[0].organizationName}
                  </span>
                )}
                {item.createdAt && (
                  <time dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleDateString("ja-JP")}
                  </time>
                )}
                {item.decidedOn && (
                  <time dateTime={item.decidedOn}>
                    {item.decidedOn.slice(0, 10)}
                  </time>
                )}
                {item.citation &&
                  (item.citation.url ? (
                    <DocumentSourceLink url={item.citation.url} />
                  ) : null)}
                <Link className="link" to={`/judgment-cases/${item.id}`}>
                  詳細
                </Link>
              </div>
            </div>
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
  const rowsById = useAttachmentRows(item.attachments ?? []);
  return (
    <Page
      title="判断の事例"
      actions={
        <Link className="button" to="/judgment-cases">
          一覧へ
        </Link>
      }
    >
      <ApiState loading={result.loading} error={result.error}>
        <div className="two-col">
          <Card aria-label="内容">
            <div className="card-h">
              <h2>
                <ClipboardList aria-hidden="true" />
                内容
              </h2>
            </div>
            <dl className="dl">
              <JudgmentCaseContent
                situation={item.situation}
                decision={item.decision}
                reason={item.reason}
                deciders={item.deciders}
              />
              {item.decidedOn && (
                <>
                  <dt>日付</dt>
                  <dd>{item.decidedOn.slice(0, 10)}</dd>
                </>
              )}
              {item.deciders.length > 0 && (
                <>
                  <dt>{deciderLabel(item.deciders)}</dt>
                  <dd>
                    {item.deciders
                      .map((decider) =>
                        decider.name === decider.organizationName
                          ? decider.name
                          : `${decider.name}（${decider.organizationName}）`,
                      )
                      .join("、")}
                  </dd>
                </>
              )}
            </dl>
            {item.criteria.length > 0 && (
              <>
                <div className="card-h sub">
                  <h2>判断軸</h2>
                </div>
                <p className="judgment-case-axis-meta">
                  組織: {item.deciders[0]?.organizationName ?? "—"}　日付:{" "}
                  {item.decidedOn?.slice(0, 10) ?? "—"}
                </p>
                <div className="badges">
                  {item.criteria.map((criterion) => (
                    <span
                      className="badge b-crit"
                      key={
                        typeof criterion === "string" ? criterion : criterion.id
                      }
                    >
                      {typeof criterion === "string"
                        ? criterion
                        : criterion.name}
                    </span>
                  ))}
                </div>
              </>
            )}
          </Card>
          <Card aria-label="資料">
            <div className="card-h">
              <h2>
                <Files aria-hidden="true" />
                資料
              </h2>
            </div>
            {!item.citation && (item.attachments ?? []).length === 0 ? (
              <p className="muted">資料はありません</p>
            ) : (
              <>
                {item.citation && (
                  <>
                    <span className="badge document-title-badge">
                      {item.citation.documentTitle}
                    </span>
                    <blockquote className="quote">
                      {item.citation.quote}
                    </blockquote>
                    {item.citation.url ? (
                      <a className="link" href={item.citation.url}>
                        原文を開く
                      </a>
                    ) : null}
                  </>
                )}
                <AttachmentListContainer
                  attachments={item.attachments}
                  rowsById={rowsById}
                />
              </>
            )}
          </Card>
        </div>
      </ApiState>
    </Page>
  );
}
export function CriteriaPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const organization = params.get("organization") ?? "";
  const orgs = useApiResult<{ items: OrganizationItem[]; total: number }>(
    "/api/organizations",
    { items: [], total: 0 },
  );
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
        <select
          aria-label="組織"
          value={organization}
          onChange={(event) => {
            params.set("organization", event.target.value);
            setParams(params);
          }}
        >
          <option value="">組織: すべて</option>
          {orgs.data.items.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <ApiState loading={result.loading} error={result.error}>
        <ListTable
          headers={["判断軸", "組織", "事例数(件)"]}
          rows={result.data.items
            .filter(
              (item) =>
                !organization ||
                item.organizationNames.includes(
                  orgs.data.items.find((org) => org.id === organization)
                    ?.name ?? "",
                ),
            )
            .map((item) => [
              <Link to={`/judgment-cases?criterion=${item.id}`} key={item.id}>
                {item.name}
              </Link>,
              item.organizationNames.join("、"),
              String(item.judgmentCaseCount),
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
export function DocumentDialog({
  onClose,
  reload,
  onSubmit,
}: {
  onClose: () => void;
  reload: () => void;
  onSubmit: (
    body: FormData | string,
  ) => Promise<{ ok: boolean; status: number; message: string }>;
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
          void onSubmit(body)
            .then((result) => {
              if (!result.ok) {
                setFormResult(responseResult(result));
                return;
              }
              reload();
              onClose();
            })
            .catch(() => setFormResult(textResult("登録に失敗しました")));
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
const documentExtractions = new Set<string>();
const documentExtractionFailures = new Set<string>();
const documentExtractionListeners = new Set<() => void>();
const documentExtractionNotify = () =>
  documentExtractionListeners.forEach((listener) => {
    listener();
  });

const documentExtractionFailureMessage =
  "判断を抽出できませんでした。もう一度抽出できます。";
const documentExtractionOrganizationMessage =
  "所属組織を割り当ててから抽出してください。";

export function DocumentsPage() {
  const [params, setParams] = useSearchParams();
  const dialog = params.get("dialog");
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "";
  const result = useApiResult<{ items: DocumentItem[]; total: number }>(
    `/api/documents?q=${encodeURIComponent(q)}${status ? `&status=${encodeURIComponent(status)}` : ""}`,
    { items: [], total: 0 },
  );
  const session = useApiResult<{
    features?: { documentExtraction: boolean };
    user: { organizationIds: string[] };
  }>("/api/session", { user: { organizationIds: [] } });
  const hasOrganization = session.data.user.organizationIds.length > 0;
  const canExtract = session.loading || hasOrganization;
  const extractionEnabled = session.data.features?.documentExtraction === true;
  const [pendingExtractionId, setPendingExtractionId] = useState<string | null>(
    null,
  );
  const [notices, setNotices] = useState<
    Record<string, { message: string; resumeAt: string }>
  >({});
  const [, setExtractionVersion] = useState(0);
  useEffect(() => {
    const listener = () => {
      setExtractionVersion((version) => version + 1);
      result.reload();
    };
    documentExtractionListeners.add(listener);
    return () => {
      documentExtractionListeners.delete(listener);
    };
  }, []);
  const extractDocument = async (id: string) => {
    if (session.loading) {
      setPendingExtractionId(id);
      return;
    }
    if (!hasOrganization) {
      setNotices((current) => ({
        ...current,
        [id]: { message: documentExtractionOrganizationMessage, resumeAt: "" },
      }));
      return;
    }
    if (documentExtractions.has(id)) return;
    documentExtractions.add(id);
    documentExtractionFailures.delete(id);
    documentExtractionNotify();
    setNotices((current) => ({
      ...current,
      [id]: { message: "", resumeAt: "" },
    }));
    try {
      const response = await fetch(
        `/api/documents/${encodeURIComponent(id)}/extractions`,
        { method: "POST" },
      );
      if (redirectUnauthorized(response.status)) return;
      if (response.status === 429) {
        const body = (await response.json()) as {
          error: string;
          resumeAt: string;
        };
        setNotices((current) => ({
          ...current,
          [id]: { message: body.error, resumeAt: body.resumeAt },
        }));
      } else if (!response.ok) {
        documentExtractionFailures.add(id);
        setNotices((current) => ({
          ...current,
          [id]: { message: documentExtractionFailureMessage, resumeAt: "" },
        }));
      } else
        setNotices((current) => ({
          ...current,
          [id]: { message: "判断を抽出しました", resumeAt: "" },
        }));
    } catch {
      documentExtractionFailures.add(id);
      setNotices((current) => ({
        ...current,
        [id]: { message: documentExtractionFailureMessage, resumeAt: "" },
      }));
    } finally {
      documentExtractions.delete(id);
      documentExtractionNotify();
    }
  };
  useEffect(() => {
    if (session.loading || !pendingExtractionId) return;
    const id = pendingExtractionId;
    setPendingExtractionId(null);
    if (!extractionEnabled) return;
    void extractDocument(id);
  }, [
    pendingExtractionId,
    session.loading,
    hasOrganization,
    extractionEnabled,
  ]);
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
        <select
          aria-label="状態"
          value={status}
          onChange={(event) => {
            params.set("status", event.target.value);
            setParams(params);
          }}
        >
          <option value="">状態: すべて</option>
          <option value="registered">状態: 登録済み</option>
          <option value="review">状態: 確認待ち</option>
          <option value="extracted">状態: 抽出済み</option>
        </select>
      </div>
      <State loading={result.loading} error={result.error}>
        <ListTable
          headers={[
            "資料名",
            "リポジトリ",
            "原文",
            "状態",
            "判断の事例(件)",
            "判断軸(件)",
          ]}
          rows={result.data.items
            .filter((item) => item.title.includes(q))
            .map((item) => [
              item.title,
              repositoryName(item.url),
              <DocumentSourceLink url={item.url} />,
              extractionEnabled ? (
                <>
                  <div>
                    <DocumentExtractionControl
                      status={
                        documentExtractionFailures.has(item.id) &&
                        item.status !== "review" &&
                        item.status !== "extracted"
                          ? "failed"
                          : item.status
                      }
                      stale={
                        (item as DocumentItem & { extractionStale: boolean })
                          .extractionStale
                      }
                      emptyReview={
                        item.status === "review" && item.judgmentCaseCount === 0
                      }
                      pending={documentExtractions.has(item.id)}
                      documentId={item.id}
                      onExtract={() => void extractDocument(item.id)}
                      canExtract={canExtract}
                      extractionBlockedMessage={
                        documentExtractionOrganizationMessage
                      }
                    />
                  </div>
                  <DocumentExtractionNotice
                    message={notices[item.id]?.message ?? ""}
                  />
                </>
              ) : (
                <span className="status-badge">
                  {item.status === "extracted"
                    ? "抽出済み"
                    : item.status === "review"
                      ? "確認待ち"
                      : "登録済み"}
                </span>
              ),
              String(item.judgmentCaseCount),
              String(item.judgmentCriterionCount),
            ])}
        />
      </State>
      {dialog === "register" && (
        <DocumentDialog
          reload={result.reload}
          onSubmit={async (body) => {
            const created = await createDocument(body);
            if (
              created.ok &&
              created.id &&
              (session.loading || extractionEnabled)
            )
              setPendingExtractionId(created.id);
            return created;
          }}
          onClose={() => {
            params.delete("dialog");
            setParams(params);
          }}
        />
      )}
    </Page>
  );
}

export function DocumentDetailPage() {
  const { documentId } = useParams();
  const documents = useApiResult<{ items: DocumentItem[]; total: number }>(
    "/api/documents",
    { items: [], total: 0 },
  );
  const session = useApiResult<{
    features?: { documentExtraction: boolean };
    user: { organizationIds: string[] };
  }>("/api/session", { user: { organizationIds: [] } });
  const extractionEnabled = session.data.features?.documentExtraction === true;
  const judgments = useApiResult<{ items: DocumentJudgment[] }>(
    extractionEnabled
      ? `/api/documents/${encodeURIComponent(documentId ?? "")}/judgment-cases`
      : null,
    { items: [] },
  );
  const [message, setMessage] = useState("");
  const [retrying, setRetrying] = useState(false);
  const document = documents.data.items.find((item) => item.id === documentId);
  const canExtract =
    session.loading || session.data.user.organizationIds.length > 0;
  return (
    <>
      <div className="page-head">
        <h1 className="page-title">
          <FileText className="i" aria-hidden="true" />
          <span>資料の詳細</span>
        </h1>
        <div className="actions">
          <Link className="button" to="/documents">
            一覧へ
          </Link>
        </div>
      </div>
      <State
        loading={documents.loading || (extractionEnabled && judgments.loading)}
        error={documents.error || (extractionEnabled ? judgments.error : null)}
      >
        {document ? (
          <div className="cards">
            <DocumentDetailHeader title={document.title} url={document.url} />
            <p>
              {document.status === "review"
                ? "確認待ち"
                : document.status === "extracted"
                  ? "抽出済み"
                  : document.status === "failed"
                    ? "抽出に失敗"
                    : document.status === "extracting"
                      ? "判断を抽出しています"
                      : "登録済み"}
            </p>
            {extractionEnabled && (
              <DocumentJudgmentList
                judgments={judgments.data.items}
                canExtract={canExtract}
                extractionBlockedMessage={documentExtractionOrganizationMessage}
                canConfirm={
                  document.status === "review" && document.judgmentCaseCount > 0
                }
                onRetry={
                  document.status === "review" &&
                  document.judgmentCaseCount === 0 &&
                  !retrying
                    ? () => {
                        setRetrying(true);
                        setMessage("");
                        void request(
                          `/api/documents/${encodeURIComponent(document.id)}/extractions`,
                          "POST",
                        )
                          .then((response) => {
                            if (!response.ok) setMessage(response.message);
                            documents.reload();
                            judgments.reload();
                          })
                          .catch(() =>
                            setMessage(documentExtractionFailureMessage),
                          )
                          .finally(() => setRetrying(false));
                      }
                    : undefined
                }
                onConfirm={() => {
                  void request(
                    `/api/documents/${encodeURIComponent(document.id)}/status`,
                    "PUT",
                    { status: "extracted" },
                  )
                    .then((response) => {
                      if (response.ok) documents.reload();
                      else setMessage(response.message);
                    })
                    .catch(() => setMessage("更新に失敗しました"));
                }}
              />
            )}
            {message && <p role="alert">{message}</p>}
          </div>
        ) : (
          <p>資料がありません</p>
        )}
      </State>
    </>
  );
}

type OrganizationItem = {
  id: string;
  name: string;
  userCount: number;
  judgmentCaseCount: number;
  documentTitles: string[];
};
type RoleItem = {
  id: string;
  name: string;
  kind: string;
  permissions: string[];
  userCount: number;
  tenantId?: string | null;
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
export function CsvImport({
  kind,
  onResult,
  onSubmit,
}: {
  kind: "organizations" | "users";
  onResult: (result: { status: number; message: string }) => void;
  onSubmit: (
    kind: "organizations" | "users",
    content: string,
  ) => Promise<{ status: number; message: string }>;
}) {
  return (
    <div className="csv-import">
      <FileDropZone
        label="CSV を選択"
        inputLabel="CSV ファイル"
        accept=".csv,text/csv"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          void file
            .text()
            .then((content) => onSubmit(kind, content))
            .then((result) => onResult(result))
            .catch(() =>
              onResult({ status: 0, message: "読み込みに失敗しました" }),
            );
        }}
      />
      <div className="row-btns">
        <Button className="primary" type="button">
          取り込み
        </Button>
      </div>
    </div>
  );
}
export function UserForm({
  user,
  roles,
  organizations,
  onClose,
  onSaved,
  onSubmit,
}: {
  user?: UserItem;
  roles: RoleItem[];
  organizations: OrganizationItem[];
  onClose: () => void;
  onSaved: () => void;
  onSubmit: (
    userId: string | undefined,
    body: unknown,
  ) => Promise<{ ok: boolean; status: number; message: string }>;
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
          void onSubmit(user?.id, body).then((result) =>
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
          メール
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
            {(items as (RoleItem | OrganizationItem)[])
              .filter(
                (item) =>
                  !("kind" in item) ||
                  (item.kind !== "superAdmin" && item.kind !== "superadmin"),
              )
              .map((item) => (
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
  const showGoogleAccount = usePaidSaasEnabled() === false;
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
  const session = useApiResult<{
    user: { id: string; name: string };
    tenant: { id: string; name: string } | null;
    isSuperAdmin: boolean;
    permissions: string[];
    tenants: { id: string; name: string }[];
  }>("/api/session", {
    user: { id: "", name: "" },
    tenant: null,
    isSuperAdmin: false,
    permissions: [],
    tenants: [],
  });
  const ownerNames = useApiResult<{ items: string[] }>(
    session.data.permissions.includes("manageUsers") &&
      !session.data.permissions.includes("manageTenants")
      ? "/api/tenant-owners"
      : null,
    { items: [] },
  );
  const tenants = useApiResult<{ items: TenantItem[]; total: number }>(
    shouldLoadTenants(session.data.permissions) ? "/api/tenants" : null,
    { items: [], total: 0 },
  );
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const selectedUser = result.data.items.find(
    (item) => item.id === params.get("edit"),
  );
  const userStatus = params.get("userStatus") ?? "active";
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
      <Tabs
        value={userStatus}
        items={[
          { value: "active", label: "利用者" },
          { value: "invited", label: "招待中" },
        ]}
        onChange={(value) => {
          params.set("userStatus", value);
          setParams(params);
        }}
      />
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
          className="user-list-table"
          headers={[
            "氏名",
            ...(showGoogleAccount ? ["Google アカウント"] : []),
            "テナント",
            "ロール",
            "所属組織",
            "閲覧組織",
            "状態",
            "操作",
          ]}
          rows={result.data.items
            .filter(
              (item) =>
                item.status === userStatus &&
                `${item.name}${item.email}`.includes(q),
            )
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
              ...(showGoogleAccount
                ? [item.status === "active" ? "登録済み" : "招待済み"]
                : []),
              session.data.tenant?.name ?? "—",
              item.roles.map((role) => role.name).join("、"),
              item.organizations
                .map((organization) => organization.name)
                .join("、") || "—",
              item.roles.some((role) => role.name === "SuperAdmin")
                ? "全テナント"
                : item.viewableOrganizations
                    .map((organization) => organization.name)
                    .join("、") || "—",
              item.status === "active" ? "有効" : "招待中",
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
      <Card aria-label="CSV の取り込み" className="csv-import-card">
        <div className="card-h">
          <h2>
            <FileText aria-hidden="true" />
            CSV の取り込み
          </h2>
        </div>
        <CsvImport
          kind="users"
          onSubmit={(kind, content) =>
            request("/api/csv-imports", "POST", { kind, content })
          }
          onResult={(csvResult) => {
            setFormResult(responseResult(csvResult));
            result.reload();
          }}
        />
        <table className="t mt">
          <thead>
            <tr>
              <th>列名</th>
              <th>必須</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td data-label="列名">メールアドレス</td>
              <td data-label="必須">必須</td>
            </tr>
          </tbody>
        </table>
      </Card>
      <Card aria-label="テナントの Owner" className="tenant-owner-card">
        <div className="card-h">
          <h2>
            <Users aria-hidden="true" />
            テナントの Owner
          </h2>
        </div>
        <ListTable
          headers={["テナント", "Owner"]}
          rows={[
            [
              ownerTenantNameForRow(session.data) ?? "—",
              (session.data.permissions.includes("manageTenants")
                ? tenants.data.items.find(
                    (item) => item.id === session.data.tenant?.id,
                  )?.ownerNames
                : ownerNames.data.items
              )?.join("、") || "—",
            ],
          ]}
        />
      </Card>
      {params.get("dialog") === "invite" && (
        <UserForm
          roles={roles.data.items}
          organizations={orgs.data.items}
          onSubmit={(userId, body) =>
            request(
              userId ? `/api/users/${userId}` : "/api/users",
              userId ? "PUT" : "POST",
              body,
            )
          }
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
          onSubmit={(userId, body) =>
            request(
              userId ? `/api/users/${userId}` : "/api/users",
              userId ? "PUT" : "POST",
              body,
            )
          }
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
export function OrganizationForm({
  organization,
  onClose,
  onSaved,
  onSubmit,
}: {
  organization?: OrganizationItem;
  onClose: () => void;
  onSaved: () => void;
  onSubmit: (
    organizationId: string | undefined,
    name: string,
  ) => Promise<{ ok: boolean; status: number; message: string }>;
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
          void onSubmit(organization?.id, name).then((result) =>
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
    q ? `/api/organizations?q=${encodeURIComponent(q)}` : "/api/organizations",
    { items: [], total: 0 },
  );
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const session = useApiResult<{ tenant: { id: string; name: string } | null }>(
    "/api/session",
    { tenant: null },
  );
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
      <div className="two-col">
        <Card aria-label="CSV の取り込み">
          <div className="card-h">
            <h2>
              <FileText aria-hidden="true" />
              CSV の取り込み
            </h2>
          </div>
          <CsvImport
            kind="organizations"
            onSubmit={(kind, content) =>
              request("/api/csv-imports", "POST", { kind, content })
            }
            onResult={(csvResult) => {
              setFormResult(responseResult(csvResult));
              result.reload();
            }}
          />
          <table className="t mt">
            <thead>
              <tr>
                <th>列名</th>
                <th>必須</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="列名">組織名</td>
                <td data-label="必須">必須</td>
              </tr>
            </tbody>
          </table>
        </Card>
        <Card aria-label="取り込みの結果">
          <div className="card-h">
            <h2>
              <ClipboardList aria-hidden="true" />
              取り込みの結果
            </h2>
          </div>
          {formResult ? (
            <FormResultNotice
              result={formResult}
              canManageContract={canManageContract}
              role="status"
            />
          ) : (
            <div className="empty-state">取り込み結果はありません</div>
          )}
        </Card>
      </div>
      <div className="toolbar organization-list-toolbar">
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
          className="organization-list-table"
          headers={[
            "組織名",
            "テナント",
            "出典の資料",
            "判断の事例(件)",
            "操作",
          ]}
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
              <span
                className="organization-cell-value"
                key={`${item.id}-tenant`}
              >
                {session.data.tenant?.name ?? "—"}
              </span>,
              <span
                className="organization-cell-value"
                key={`${item.id}-documents`}
              >
                {item.documentTitles.join("、") || "—"}
              </span>,
              <span
                className="organization-cell-value"
                key={`${item.id}-cases`}
              >
                {String(item.judgmentCaseCount)}
              </span>,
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
          onSubmit={(organizationId, name) =>
            request(
              organizationId
                ? `/api/organizations/${organizationId}`
                : "/api/organizations",
              organizationId ? "PUT" : "POST",
              { name },
            )
          }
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
export function RolePermissionForm({
  role,
  paidSaasEnabled,
  onSaved,
  onSubmit,
}: {
  role: RoleItem;
  paidSaasEnabled: boolean;
  onSaved: () => void;
  onSubmit: (
    roleId: string,
    body: unknown,
  ) => Promise<{ ok: boolean; status: number; message: string }>;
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
            void onSubmit(role.id, {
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
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const session = useApiResult<{ isSuperAdmin: boolean }>("/api/session", {
    isSuperAdmin: false,
  });
  const result = useApiResult<{ items: RoleItem[]; total: number }>(
    "/api/roles",
    { items: [], total: 0 },
  );
  const [name, setName] = useState("");
  const [formResult, setFormResult] = useState<FormResult | null>(null);
  const canManageContract = useCanManageContract();
  const [dialogOpen, setDialogOpen] = useState(false);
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
    <Page
      title="ロール"
      actions={
        <Button className="primary" onClick={() => setDialogOpen(true)}>
          ロールを作成
        </Button>
      }
    >
      {dialogOpen && (
        <Dialog title="ロールを作成" onClose={() => setDialogOpen(false)}>
          <form
            className="dialog-body"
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
        </Dialog>
      )}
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
          headers={["ロール", "種別", "操作", "削除"]}
          rows={[
            ...(session.data.isSuperAdmin && "SuperAdmin".includes(q)
              ? [
                  [
                    <span className="badge badge-solid" key="super-admin-role">
                      SuperAdmin
                    </span>,
                    "固定",
                    "—",
                    "不可",
                  ],
                ]
              : []),
            ...result.data.items
              .filter((item) => item.name.includes(q))
              .map((item) => [
                <span className="badge badge-solid" key={item.id}>
                  {item.name}
                </span>,
                item.kind === "superAdmin" || item.kind === "superadmin"
                  ? "固定"
                  : item.kind === "owner"
                    ? "テナントごとに固定"
                    : "カスタム",
                item.kind === "superAdmin" || item.kind === "superadmin" ? (
                  "—"
                ) : (
                  <Link to={`/roles/${item.id}`} key={item.id}>
                    編集
                  </Link>
                ),
                item.kind === "superAdmin" || item.kind === "superadmin" ? (
                  "不可"
                ) : item.kind === "custom" ? (
                  <Button
                    onClick={() => {
                      if (!window.confirm("このロールを削除しますか？")) return;
                      void request(`/api/roles/${item.id}`, "DELETE").then(
                        (response) => {
                          setFormResult(responseResult(response));
                          if (response.ok) result.reload();
                        },
                      );
                    }}
                  >
                    削除
                  </Button>
                ) : (
                  "—"
                ),
              ]),
          ]}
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
    <Page title="ロール">
      <State loading={result.loading} error={result.error}>
        {result.data ? (
          <RolePermissionForm
            role={result.data}
            paidSaasEnabled={session.data.paidSaasEnabled}
            onSaved={result.reload}
            onSubmit={(roleId, body) =>
              request(`/api/roles/${roleId}`, "PUT", body)
            }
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
  const session = useApiResult<{
    user: { id: string; name: string };
    tenant: { id: string; name: string } | null;
    isSuperAdmin: boolean;
  }>("/api/session", {
    user: { id: "", name: "" },
    tenant: null,
    isSuperAdmin: false,
  });
  const users = useApiResult<{ items: UserItem[]; total: number }>(
    "/api/users?q=",
    { items: [], total: 0 },
  );
  const settings = useApiResult<{
    loginMethods: ("google" | "password")[];
    allowedEmailDomain: string | null;
    totpRequired?: boolean;
    googleLoginAvailable?: boolean;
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
      (method) =>
        (form.elements.namedItem(method) as HTMLInputElement | null)
          ?.checked === true,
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
      <div className="settings-grid">
        <Card aria-label="利用者">
          <div className="card-h">
            <h2>
              <Users aria-hidden="true" />
              利用者
            </h2>
          </div>
          <form onSubmit={saveName}>
            <div className="field">
              氏名
              <Input
                name="name"
                aria-label="氏名"
                defaultValue={session.data.user.name}
              />
            </div>
            <div className="field">
              所属テナント
              <Input
                aria-label="所属テナント"
                value={session.data.tenant?.name ?? "—"}
                readOnly
              />
            </div>
            <div className="field">
              ロール
              <Input
                aria-label="ロール"
                value={
                  [
                    ...(session.data.isSuperAdmin ? ["SuperAdmin"] : []),
                    ...(users.data.items
                      .find((item) => item.id === session.data.user.id)
                      ?.roles.map((role) => role.name) ?? []),
                  ].join("・") || "—"
                }
                readOnly
              />
            </div>
            <Button className="primary" type="submit">
              保存
            </Button>
          </form>
        </Card>
        <Card aria-label="テナントのログイン" className="tenant-login-card">
          <div className="card-h">
            <h2>
              <Globe2 aria-hidden="true" />
              テナントのログイン
              {session.data.tenant?.name && (
                <span className="muted">（{session.data.tenant.name}）</span>
              )}
            </h2>
          </div>
          <form onSubmit={saveSettings}>
            <fieldset>
              <legend>ログイン方法</legend>
              {settings.data.googleLoginAvailable === true && (
                <div className="field">
                  <label>
                    <input
                      name="google"
                      type="checkbox"
                      defaultChecked={settings.data.loginMethods.includes(
                        "google",
                      )}
                    />
                    Google
                  </label>
                </div>
              )}
              <div className="field">
                <label>
                  <input
                    name="password"
                    type="checkbox"
                    disabled={
                      settings.data.googleLoginAvailable === false &&
                      settings.data.loginMethods.includes("password")
                    }
                    defaultChecked={settings.data.loginMethods.includes(
                      "password",
                    )}
                  />
                  パスワード
                </label>
                {settings.data.googleLoginAvailable === false &&
                  settings.data.loginMethods.includes("password") && (
                    <p className="muted">
                      Google
                      でのログインを使えないため、パスワードは外せません。
                    </p>
                  )}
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
      </div>
    </Page>
  );
}
type TenantItem = {
  id: string;
  name: string;
  userCount: number;
  ownerEmails: string[];
  ownerNames?: string[];
};
export function TenantsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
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
      <State loading={result.loading} error={result.error}>
        <div className="toolbar">
          <Search
            value={q}
            onChange={(value) => {
              params.set("q", value);
              setParams(params);
            }}
          />
        </div>
        <ListTable
          headers={["テナント", "Owner", "利用者数(人)"]}
          rows={result.data.items
            .filter((item) => item.name.includes(q))
            .map((item) => [
              item.name,
              (item.ownerNames ?? []).join("、") || "—",
              String(item.userCount),
            ])}
        />
      </State>
      <Card aria-label="テナントの作成" className="tenant-create-card">
        <div className="card-h">
          <h2>
            <Globe2 aria-hidden="true" />
            テナントの作成
          </h2>
        </div>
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
    </Page>
  );
}
