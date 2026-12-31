import type { FileStorage } from "../../domain/usecase/adapter-interface/repository/FileStorage.js";
import type { R2Bucket } from "./createD1Dependencies.js";
export class R2FileStorage implements FileStorage {
  constructor(private readonly bucket: R2Bucket) {}
  async putFile(key: string, value: Uint8Array): Promise<void> {
    await this.bucket.put(key, value);
  }
  async getFile(key: string): Promise<Uint8Array | null> {
    const object = await this.bucket.get(key);
    return object === null ? null : new Uint8Array(await object.arrayBuffer());
  }
  async deleteFile(key: string): Promise<void> {
    await this.bucket.delete(key);
  }
}
