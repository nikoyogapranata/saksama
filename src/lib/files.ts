import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import type { ImageType } from "./image";

const CASE_FOLDER = "cases/";
const extensions: Record<ImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const bucket = () => db().storage.from("evidence");

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export const caseFilePath = (caseId: string, evidenceId: string, type: ImageType) =>
  `${CASE_FOLDER}${caseId}/${evidenceId}.${extensions[type]}`;

/** True for the sample images that all visitors share. */
export const isSharedSample = (path: string) => path.startsWith("samples/");

export async function uploadCaseFile(path: string, bytes: Uint8Array, type: ImageType) {
  const { error } = await bucket().upload(path, bytes, { contentType: type, upsert: false });
  if (error) throw new Error("Could not store the file");
}

export async function downloadFile(path: string): Promise<Uint8Array> {
  const { data, error } = await bucket().download(path);
  if (error) throw new Error("Could not load the file");
  return new Uint8Array(await data.arrayBuffer());
}

/** The only way to delete files. It refuses everything outside cases/, so samples/ is safe. */
export async function deleteCaseFiles(paths: string[]) {
  if (paths.some((path) => !path.startsWith(CASE_FOLDER) || path.includes(".."))) {
    throw new Error("Only files in cases/ may be deleted");
  }
  const { error } = await bucket().remove(paths);
  if (error) throw new Error("Could not delete the files");
}
