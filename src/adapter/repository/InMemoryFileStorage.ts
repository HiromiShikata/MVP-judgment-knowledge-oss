import type { FileStorage } from "../../domain/usecase/adapter-interface/repository/FileStorage.js";
export class InMemoryFileStorage implements FileStorage {
  constructor(private readonly files: Map<string, Uint8Array> = new Map()) {}
  async getFile(key: string) {
    return this.files.get(key) ?? null;
  }
  async putFile(key: string, value: Uint8Array) {
    this.files.set(key, value);
  }
  async deleteFile(key: string) {
    this.files.delete(key);
  }
}
