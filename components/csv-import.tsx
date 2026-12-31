"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import Papa from "papaparse"
import { commitCsv, previewCsv } from "@/app/actions/finance"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Panel, selectClass } from "@/components/ui/panel"
import { formatDate } from "@/lib/dates"
import { formatMoney } from "@/lib/money"

type Mapping = { date: string; description: string; amount: string; category: string }
type Preview = Extract<Awaited<ReturnType<typeof previewCsv>>, { ok: true }>["data"]
type Result = Extract<Awaited<ReturnType<typeof commitCsv>>, { ok: true }>["data"]

const guess = (headers: string[], pattern: RegExp) => headers.find((header) => pattern.test(header)) ?? ""
const plural = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`

export function CsvImport() {
  const [csv, setCsv] = useState("")
  const [headers, setHeaders] = useState<string[]>([])
  const [mapping, setMapping] = useState<Mapping>({ date: "", description: "", amount: "", category: "" })
  const [positive, setPositive] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  const input = { csv, mapping: { ...mapping, category: mapping.category || undefined }, expensesArePositive: positive }

  async function choose(file?: File) {
    setPreview(null); setResult(null); setError(""); setHeaders([])
    if (!file) return
    if (file.size > 1_000_000) return setError("Files are limited to 1 MB.")
    const text = await file.text()
    const fields = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { preview: 1 }).data[0]?.map((field) => field.trim()).filter(Boolean) ?? []
    if (fields.length < 3) return setError("This file needs a header row with date, description and amount columns.")
    setCsv(text)
    setHeaders(fields)
    setMapping({
      date: guess(fields, /date/i),
      description: guess(fields, /desc|merchant|payee|name|memo/i),
      amount: guess(fields, /amount|value/i),
      category: guess(fields, /category/i),
    })
  }

  if (result) {
    return (
      <Panel title="Import finished">
        <p className="text-sm">
          Added {plural(result.imported, "transaction")}.
          {result.duplicates > 0 && ` Skipped ${plural(result.duplicates, "duplicate")}.`}
          {result.errors > 0 && ` Couldn't read ${plural(result.errors, "row")}.`}
        </p>
        <Button className="mt-4" asChild><Link href="/transactions">View transactions</Link></Button>
      </Panel>
    )
  }

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Panel title="Choose a file">
        <Label htmlFor="file" className="sr-only">CSV file</Label>
        <Input id="file" type="file" accept=".csv,text/csv" onChange={(event) => choose(event.target.files?.[0])} />
      </Panel>

      {headers.length > 0 && (
        <Panel title="Match the columns">
          <div className="grid gap-4 sm:grid-cols-2">
            {(["date", "description", "amount", "category"] as const).map((field) => (
              <div key={field} className="space-y-1.5">
                <Label htmlFor={field} className="capitalize">{field}{field === "category" && " (optional)"}</Label>
                <select
                  id={field} className={`${selectClass} w-full`} value={mapping[field]}
                  onChange={(event) => { setMapping({ ...mapping, [field]: event.target.value }); setPreview(null) }}
                >
                  <option value="">{field === "category" ? "None" : "Choose a column"}</option>
                  {headers.map((header) => <option key={header}>{header}</option>)}
                </select>
              </div>
            ))}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={positive} onChange={(event) => { setPositive(event.target.checked); setPreview(null) }} />
            My bank lists spending as positive amounts
          </label>
          <Button
            className="mt-4" variant={preview ? "outline" : "default"}
            disabled={pending || !mapping.date || !mapping.description || !mapping.amount}
            onClick={() => start(async () => {
              setError("")
              const response = await previewCsv(input)
              if (response.ok) setPreview(response.data)
              else setError(response.error)
            })}
          >
            {pending && !preview ? "Checking…" : "Preview"}
          </Button>
        </Panel>
      )}

      {preview && (
        <Panel
          title={`${plural(preview.ready, "new transaction")} ready`}
          note={[
            preview.duplicates > 0 && `${plural(preview.duplicates, "duplicate")} will be skipped`,
            preview.errorCount > 0 && `${plural(preview.errorCount, "row")} can't be read`,
          ].filter(Boolean).join(". ") || undefined}
        >
          {preview.errors.length > 0 && (
            <ul className="mb-4 text-sm text-destructive">
              {preview.errors.map((row) => <li key={row.line}>{row.line > 0 && `Line ${row.line}: `}{row.message}</li>)}
              {preview.errorCount > preview.errors.length && <li>And {preview.errorCount - preview.errors.length} more</li>}
            </ul>
          )}
          {preview.sample.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <tbody>
                  {preview.sample.map((row) => (
                    <tr key={row.line} className="border-b last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap">{formatDate(row.date)}</td>
                      <td className="max-w-64 truncate py-2 pr-3">{row.description}</td>
                      <td className="py-2 text-right tabular-nums">{row.type === "INCOME" ? "+" : "−"}{formatMoney(row.cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Button
            className="mt-4" disabled={pending || preview.ready === 0}
            onClick={() => start(async () => {
              const response = await commitCsv(input)
              if (response.ok) setResult(response.data)
              else setError(response.error)
            })}
          >
            {pending ? "Importing…" : `Import ${plural(preview.ready, "transaction")}`}
          </Button>
        </Panel>
      )}
    </div>
  )
}
