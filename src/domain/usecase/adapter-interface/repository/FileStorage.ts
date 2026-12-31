export interface FileStorage {
  getFile(key: string): Promise<Uint8Array | null>;
  putFile(key: string, value: Uint8Array): Promise<void>;
  deleteFile(key: string): Promise<void>;
}
