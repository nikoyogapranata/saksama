import { z } from "zod";
import { guarded, problem, visitorCase } from "@/lib/api";
import { downloadFile } from "@/lib/files";
import { checkImage } from "@/lib/image";
import { getEvidenceFile } from "@/lib/store";

/** Shows one image to the visitor who owns the case. The storage itself stays private. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/cases/[id]/evidence/[evidenceId]/image">,
) {
  return guarded("GET /api/cases/[id]/evidence/[evidenceId]/image", async () => {
    const visitor = await visitorCase(params);
    const evidenceId = z.uuid().safeParse((await params).evidenceId);
    const path =
      visitor && evidenceId.success
        ? await getEvidenceFile(visitor.sessionId, visitor.caseId, evidenceId.data)
        : null;
    if (!path) return problem("not_found");
    const bytes = await downloadFile(path);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": checkImage(bytes),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  });
}
