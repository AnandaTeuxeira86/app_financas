"use client"

import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { FileUpIcon, Loader2Icon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { createClient } from "@/lib/supabase/client"
import { errorMessage } from "@/lib/errors"
import { fetchEurBrlRates, formatMoney } from "@/lib/currency"
import { CATEGORIES, formatDate, type Category, type TransactionInput } from "@/lib/finance"
import { compactKey, isImportableDebit, suggestCategory } from "@/lib/import/categorize"
import { extractPdfText } from "@/lib/import/pdf"
import { parseStatement } from "@/lib/import/statement"
import { cn } from "@/lib/utils"

type Status = "novo" | "importado" | "possivel"

interface ReviewRow {
  id: number
  date: string
  description: string
  amount: number
  category: Category
  source: "historico" | "regra" | "banco"
  status: Status
  selected: boolean
}

interface Summary {
  ignoredCredits: number
  ignoredWithdrawals: number
}

const SOURCE_LABEL: Record<ReviewRow["source"], string> = {
  historico: "Como você já usou antes",
  regra: "Reconhecido pelo nome do estabelecimento",
  banco: "Categoria do banco",
}

/** Chaves para achar lançamentos que já estão no app (com e sem a descrição). */
const exactKey = (date: string, amount: number, description: string) =>
  `${date}|${amount.toFixed(2)}|${compactKey(description)}`
const looseKey = (date: string, amount: number) => `${date}|${amount.toFixed(2)}`

/** Conta quantas vezes cada chave aparece (o mesmo gasto pode se repetir no mesmo dia). */
function countKeys(keys: string[]) {
  const counts = new Map<string, number>()
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1)
  return counts
}

const take = (counts: Map<string, number>, key: string) => {
  const n = counts.get(key) ?? 0
  if (n > 0) counts.set(key, n - 1)
  return n > 0
}

export function ImportDialog({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImport: (inputs: TransactionInput[]) => Promise<void>
}) {
  const [step, setStep] = useState<"escolher" | "lendo" | "revisar">("escolher")
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [summary, setSummary] = useState<Summary>({ ignoredCredits: 0, ignoredWithdrawals: 0 })
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function reset() {
    setStep("escolher")
    setRows([])
    setSaving(false)
  }

  function handleOpenChange(next: boolean) {
    if (saving) return
    onOpenChange(next)
    if (!next) reset()
  }

  async function readFile(file: File) {
    if (file.type && file.type !== "application/pdf") {
      toast.error("Escolha um arquivo PDF.")
      return
    }
    setStep("lendo")
    try {
      const statement = parseStatement(await extractPdfText(file))
      if (statement.length === 0) {
        toast.error(
          "Não encontrei lançamentos neste PDF. Por enquanto o app lê o extrato de movimentos da Caixa Directa (CGD)."
        )
        setStep("escolher")
        return
      }

      const debits = statement.filter((r) => isImportableDebit(r.bankCategory, r.debit))
      const withdrawals = statement.filter((r) => r.debit && !isImportableDebit(r.bankCategory, r.debit))

      // Seus lançamentos já salvos: servem para aprender categorias e para evitar duplicatas.
      const { data, error } = await createClient()
        .from("transactions")
        .select("date, amount, description, category")
        .eq("type", "despesa")
        .order("created_at", { ascending: false })
      if (error) throw error
      const existing = (data ?? []) as { date: string; amount: number; description: string; category: Category }[]

      const learned = new Map<string, Category>()
      for (const t of existing) {
        const key = compactKey(t.description)
        if (!learned.has(key) && (CATEGORIES as readonly string[]).includes(t.category)) learned.set(key, t.category)
      }
      const exact = countKeys(existing.map((t) => exactKey(t.date, Number(t.amount), t.description)))
      const loose = countKeys(existing.map((t) => looseKey(t.date, Number(t.amount))))

      setRows(
        debits.map((r, id) => {
          const amount = r.debit!
          const { category, source } = suggestCategory(r.description, r.bankCategory, learned)
          let status: Status = "novo"
          if (take(exact, exactKey(r.valueDate, amount, r.description))) {
            take(loose, looseKey(r.valueDate, amount))
            status = "importado"
          } else if (take(loose, looseKey(r.valueDate, amount))) {
            status = "possivel"
          }
          return {
            id,
            date: r.valueDate,
            description: r.description,
            amount,
            category,
            source,
            status,
            selected: status === "novo",
          }
        })
      )
      setSummary({
        ignoredCredits: statement.filter((r) => r.credit).length,
        ignoredWithdrawals: withdrawals.length,
      })
      setStep("revisar")
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível ler o PDF."))
      setStep("escolher")
    }
  }

  const selected = useMemo(() => rows.filter((r) => r.selected), [rows])
  const selectedTotal = selected.reduce((s, r) => s + r.amount, 0)
  const counts = useMemo(
    () => ({
      importado: rows.filter((r) => r.status === "importado").length,
      possivel: rows.filter((r) => r.status === "possivel").length,
    }),
    [rows]
  )
  const period = rows.length
    ? [rows.reduce((a, r) => (r.date < a ? r.date : a), rows[0].date), rows.reduce((a, r) => (r.date > a ? r.date : a), rows[0].date)]
    : null

  const updateRow = (id: number, patch: Partial<ReviewRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  /** "Marcar novos" marca só o que ainda não está no app; "Desmarcar todos" limpa tudo. */
  const selectNew = () => setRows((prev) => prev.map((r) => ({ ...r, selected: r.status === "novo" })))
  const clearAll = () => setRows((prev) => prev.map((r) => ({ ...r, selected: false })))

  async function save() {
    if (selected.length === 0) {
      toast.info("Nenhuma despesa selecionada.")
      return
    }
    setSaving(true)
    try {
      // Cotação de cada dia congelada no lançamento (se o serviço falhar, o app completa depois).
      const rates = await fetchEurBrlRates(selected.map((r) => r.date)).catch(() => new Map<string, number>())
      await onImport(
        selected.map((r) => ({
          description: r.description.trim().slice(0, 200) || "Sem descrição",
          amount: r.amount,
          date: r.date,
          category: r.category,
          currency: "EUR",
          exchange_rate: rates.get(r.date) ?? null,
        }))
      )
      toast.success(`${selected.length} ${selected.length === 1 ? "despesa importada" : "despesas importadas"}.`)
      onOpenChange(false)
      reset()
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível importar."))
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className={cn(step === "revisar" ? "sm:max-w-5xl" : "sm:max-w-md")}>
        <DialogHeader>
          <DialogTitle>Importar extrato</DialogTitle>
          <DialogDescription>
            {step === "revisar"
              ? "Confira as categorias e desmarque o que não quiser importar."
              : "Envie o PDF de movimentos da conta. Ele é lido aqui no seu navegador, sem ser enviado a nenhum servidor."}
          </DialogDescription>
        </DialogHeader>

        {step !== "revisar" && (
          <button
            type="button"
            disabled={step === "lendo"}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const file = e.dataTransfer.files[0]
              if (file) readFile(file)
            }}
            className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors hover:border-primary/50 hover:bg-muted/50 disabled:pointer-events-none"
          >
            {step === "lendo" ? (
              <>
                <Loader2Icon className="size-6 animate-spin text-primary" />
                <span className="text-sm font-medium">Lendo o extrato…</span>
              </>
            ) : (
              <>
                <FileUpIcon className="size-6 text-primary" />
                <span className="text-sm font-medium">Escolher PDF ou arrastar aqui</span>
                <span className="text-xs text-muted-foreground">Extrato de movimentos da Caixa Directa (CGD)</span>
              </>
            )}
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ""
            if (file) readFile(file)
          }}
        />

        {step === "revisar" && (
          <div className="grid min-w-0 gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>
                <span className="font-medium text-foreground">{rows.length} gastos</span>
                {period && ` de ${formatDate(period[0])} a ${formatDate(period[1])}`}
              </span>
              {counts.importado > 0 && <span>{counts.importado} já estão no app</span>}
              {counts.possivel > 0 && <span>{counts.possivel} possíveis duplicatas</span>}
              {(summary.ignoredCredits > 0 || summary.ignoredWithdrawals > 0) && (
                <span>
                  Ignorados: {summary.ignoredCredits} créditos/estornos
                  {summary.ignoredWithdrawals > 0 && ` e ${summary.ignoredWithdrawals} saques`}
                </span>
              )}
              <span className="ml-auto flex gap-1">
                <Button variant="ghost" size="sm" onClick={selectNew}>
                  Marcar novos
                </Button>
                <Button variant="ghost" size="sm" onClick={clearAll}>
                  Desmarcar todos
                </Button>
              </span>
            </div>

            <div className="max-h-[55vh] overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2">
                      <span className="sr-only">Importar</span>
                    </th>
                    <th className="px-2 py-2 font-medium">Data</th>
                    <th className="px-2 py-2 font-medium">Descrição</th>
                    <th className="px-2 py-2 text-right font-medium">Valor</th>
                    <th className="px-2 py-2 font-medium">Categoria</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.id} className={cn(!r.selected && "text-muted-foreground")}>
                      <td className="px-3 py-1.5">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--primary)]"
                          checked={r.selected}
                          onChange={(e) => updateRow(r.id, { selected: e.target.checked })}
                          aria-label={`Importar ${r.description}`}
                        />
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{formatDate(r.date)}</td>
                      <td className="min-w-48 px-2 py-1.5">
                        <div className="flex items-center gap-2">
                          <Input
                            value={r.description}
                            onChange={(e) => updateRow(r.id, { description: e.target.value })}
                            className="h-7 min-w-0 flex-1 text-sm"
                            aria-label="Descrição"
                            maxLength={200}
                          />
                          {r.status === "importado" && <Badge variant="secondary">Já no app</Badge>}
                          {r.status === "possivel" && (
                            <Badge variant="outline" title="Já existe um gasto com a mesma data e valor">
                              Duplicata?
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">
                        {formatMoney(r.amount, "EUR")}
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={r.category}
                          onChange={(e) => updateRow(r.id, { category: e.target.value as Category })}
                          title={SOURCE_LABEL[r.source]}
                          aria-label="Categoria"
                          className="h-7 w-full min-w-32 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {step === "revisar" && (
          <DialogFooter className="items-center gap-3 sm:justify-between">
            <span className="text-sm text-muted-foreground">
              {selected.length} selecionadas ·{" "}
              <span className="font-medium text-expense tabular-nums">{formatMoney(selectedTotal, "EUR")}</span>
            </span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={reset} disabled={saving}>
                Outro arquivo
              </Button>
              <Button onClick={save} disabled={saving || selected.length === 0}>
                {saving && <Loader2Icon className="animate-spin" />}
                Importar {selected.length} {selected.length === 1 ? "despesa" : "despesas"}
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
