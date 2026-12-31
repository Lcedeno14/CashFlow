import type { Metadata } from "next"
import { CsvImport } from "@/components/csv-import"
import { PageHeader } from "@/components/ui/panel"
import { requireUser } from "@/lib/auth"

export const metadata: Metadata = { title: "Import" }

export default async function ImportPage() {
  await requireUser("finance:write")
  return (
    <div className="max-w-3xl">
      <PageHeader title="Import a CSV" note="Export your activity from your bank, then choose the file here. Nothing is saved until you confirm." />
      <CsvImport />
    </div>
  )
}
