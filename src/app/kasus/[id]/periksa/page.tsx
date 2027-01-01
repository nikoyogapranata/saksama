import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadAppeal } from "@/lib/appeal-page";
import { ReviewScreen } from "./review-screen";

export const metadata: Metadata = { title: "Periksa surat | Saksama" };

export default async function Page({ params }: PageProps<"/kasus/[id]/periksa">) {
  const appeal = await loadAppeal(params);
  if (appeal.submission) redirect(`/kasus/${appeal.caseId}/status`);
  const nothingToShow =
    !appeal.letter && !appeal.canWrite && !appeal.writing && appeal.stage !== "cancelled";
  if (nothingToShow) redirect(`/kasus/${appeal.caseId}`);
  // A new stage is a new screen, so nothing from the old one stays behind.
  return <ReviewScreen key={appeal.stage} initial={appeal} />;
}
