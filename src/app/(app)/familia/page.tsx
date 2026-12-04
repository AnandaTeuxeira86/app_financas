import type { Metadata } from "next"
import { FamilyView } from "@/components/app/family-view"

export const metadata: Metadata = { title: "Família" }

export default function FamilyPage() {
  return <FamilyView />
}
