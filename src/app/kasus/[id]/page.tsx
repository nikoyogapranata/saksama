import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { caseView } from "@/lib/case-view";
import { currentSession } from "@/lib/session";
import { getCase } from "@/lib/store";
import { CaseScreen } from "./case-screen";

export const metadata: Metadata = { title: "Kasus Budi | Saksama" };

export default async function Page({ params }: PageProps<"/kasus/[id]">) {
  const id = z.uuid().safeParse((await params).id);
  const sessionId = id.success ? await currentSession() : null;
  const found = id.success && sessionId ? await getCase(sessionId, id.data) : null;
  if (!found) notFound();
  return <CaseScreen initial={caseView(found)} />;
}
