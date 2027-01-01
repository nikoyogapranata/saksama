import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadAppeal } from "@/lib/appeal-page";
import { StatusScreen } from "./status-screen";

export const metadata: Metadata = { title: "Status banding | Saksama" };

export default async function Page({ params }: PageProps<"/kasus/[id]/status">) {
  const appeal = await loadAppeal(params);
  if (!appeal.submission) redirect(`/kasus/${appeal.caseId}/periksa`);
  return <StatusScreen caseId={appeal.caseId} initial={appeal.submission} />;
}
