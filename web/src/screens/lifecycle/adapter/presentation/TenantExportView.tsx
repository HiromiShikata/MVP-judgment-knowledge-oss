import type { OriginalDocumentFile } from "../../domain/tenantExportDisplay.js";
import { deletionDateSentence } from "../../domain/tenantExportDisplay.js";

export function TenantExportView({
  documents,
  deletionDate,
  loading,
}: {
  documents: OriginalDocumentFile[];
  deletionDate: string | null;
  loading: boolean;
}) {
  return (
    <div className="export-cards">
      <section className="card" aria-labelledby="export-all-heading">
        <h2 id="export-all-heading">全データ</h2>
        <p>
          テナントのデータをすべて JSON
          で書き出します。パスワードや秘密の値は含みません。
        </p>
        <a className="button primary" href="/api/tenant-export" download>
          JSON で書き出す
        </a>
      </section>
      <section className="card" aria-labelledby="deletion-heading">
        <h2 id="deletion-heading">データの削除</h2>
        <p>
          {loading ? "読み込み中です。" : deletionDateSentence(deletionDate)}
        </p>
      </section>
      <section className="card" aria-labelledby="documents-heading">
        <h2 id="documents-heading">原本のファイル</h2>
        {loading ? (
          <p>読み込み中です。</p>
        ) : documents.length === 0 ? (
          <p>原本のファイルはありません。</p>
        ) : (
          <div className="overflow-x-auto">
            <table>
              <caption className="sr-only">取り込んだ原本のファイル</caption>
              <thead>
                <tr>
                  <th scope="col">資料</th>
                  <th scope="col">原本</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((document) => (
                  <tr key={document.id}>
                    <td>{document.title}</td>
                    <td>
                      <a
                        href={`/api/tenant-export/documents/${encodeURIComponent(document.id)}`}
                        download
                        aria-label={`${document.title} の原本をダウンロード`}
                      >
                        ダウンロード
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
