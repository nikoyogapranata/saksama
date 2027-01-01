import { randomUUID } from "node:crypto";
import { z } from "zod";
import { caseResponse, guarded, problem, visitorCase } from "@/lib/api";
import { caseFilePath, deleteCaseFiles, sha256, uploadCaseFile } from "@/lib/files";
import { checkImage, InvalidImageError, MAX_IMAGE_BYTES, type ImageType } from "@/lib/image";
import { addEvidence, getCase } from "@/lib/store";

const formSchema = z.object({
  file: z.instanceof(File),
  kind: z.enum(["photo", "chat", "call_log", "location", "order", "other"]),
  label: z.string().trim().min(1).max(80),
});

/** Stores one new image for this case. Reading it is a separate request. */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/cases/[id]/evidence">,
) {
  return guarded("POST /api/cases/[id]/evidence", async () => {
    const visitor = await visitorCase(params);
    // Check the owner before anything is uploaded.
    if (!visitor || !(await getCase(visitor.sessionId, visitor.caseId))) return problem("not_found");
    const { sessionId, caseId } = visitor;

    const form = await request.formData().catch(() => null);
    const body = formSchema.safeParse(form && Object.fromEntries(form));
    if (!body.success) return problem("bad_request");
    const { file, kind, label } = body.data;
    if (file.size > MAX_IMAGE_BYTES) return problem("invalid_image");
    const bytes = new Uint8Array(await file.arrayBuffer());

    let type: ImageType;
    try {
      type = checkImage(bytes);
    } catch (error) {
      if (error instanceof InvalidImageError) return problem("invalid_image");
      throw error;
    }

    const id = randomUUID();
    const path = caseFilePath(caseId, id, type);
    await uploadCaseFile(path, bytes, type);
    let result: Awaited<ReturnType<typeof addEvidence>> | undefined;
    try {
      result = await addEvidence(sessionId, caseId, {
        id,
        kind,
        label,
        storage_path: path,
        sha256: sha256(bytes),
      });
    } finally {
      if (result !== "ok") await deleteCaseFiles([path]);
    }
    return result === "ok" ? caseResponse(sessionId, caseId, 201) : problem(result);
  });
}
