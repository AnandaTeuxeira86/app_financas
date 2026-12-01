import type { Metadata } from "next"
import { AnnualView } from "@/components/app/annual-view"

export const metadata: Metadata = { title: "Visão anual" }

export default function AnnualPage() {
  return <AnnualView />
}
