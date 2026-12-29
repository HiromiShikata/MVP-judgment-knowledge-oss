import type {
  LegalDocument,
  LegalDocumentKind,
  LegalDocumentPort,
  LegalVersions,
} from "../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { R2Bucket } from "./createD1Dependencies.js";

export class R2LegalDocuments implements LegalDocumentPort {
  constructor(
    private readonly bucket: R2Bucket,
    private readonly versions: LegalVersions,
  ) {}

  async get(kind: LegalDocumentKind): Promise<LegalDocument | null> {
    const version = this.versions[kind];
    const object = await this.bucket.get(`legal/${kind}/${version}.md`);
    if (object === null) return null;
    return {
      version,
      bodyMarkdown: new TextDecoder().decode(await object.arrayBuffer()),
    };
  }
}
