import { badRequest } from "./errors.js";
import { createSignedDownloadUrl, isR2Configured, uploadToR2 } from "./r2Storage.js";

export type StoredTcfDocument =
  | { kind: "bytes"; bytes: Buffer; contentType: string }
  | { kind: "redirect"; url: string };

export type TcfDocumentStorage = {
  put(objectKey: string, body: Buffer, contentType: string): Promise<void>;
  read(objectKey: string, contentType: string): Promise<StoredTcfDocument>;
};

let override: TcfDocumentStorage | null = null;

/** Tests inject memory or local storage. Production keeps the R2 client. */
export function setTcfDocumentStorageForTests(storage: TcfDocumentStorage | null) {
  override = storage;
}

export function tcfObjectKey(tcfId: string, storageKey: string) {
  return `tcf/${tcfId}/${storageKey}`;
}

export async function putTcfDocument(objectKey: string, body: Buffer, contentType: string) {
  if (override) {
    await override.put(objectKey, body, contentType);
    return;
  }
  if (!isR2Configured()) {
    throw badRequest("File storage is not configured", undefined, "STORAGE_NOT_CONFIGURED");
  }
  await uploadToR2(objectKey, body, contentType);
}

export async function readTcfDocument(
  objectKey: string,
  contentType: string,
): Promise<StoredTcfDocument> {
  if (override) return override.read(objectKey, contentType);
  if (!isR2Configured()) {
    throw badRequest("File storage is not configured", undefined, "STORAGE_NOT_CONFIGURED");
  }
  const url = await createSignedDownloadUrl(objectKey, { mimeType: contentType });
  return { kind: "redirect", url };
}
