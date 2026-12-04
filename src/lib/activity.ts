import { formatMoney, type Currency } from "./currency"
import { formatDate } from "./finance"

/** Uma linha do histórico, como gravada pelo banco (tabela transaction_log). */
export interface LogEntry {
  id: number
  transaction_id: string
  action: "criou" | "editou" | "excluiu"
  user_id: string | null
  description: string
  /** criou/excluiu: dados da despesa; editou: { campo: [antes, depois] } */
  changes: Record<string, unknown>
  created_at: string
}

/** Entradas agrupadas: uma importação de 273 despesas vira uma linha só. */
export type ActivityItem =
  | { kind: "single"; entry: LogEntry }
  | { kind: "batch"; entries: LogEntry[]; user_id: string | null; created_at: string }

/**
 * Agrupa criações feitas pela mesma pessoa na mesma operação
 * (o banco grava o mesmo horário para todas as linhas de uma importação).
 */
export function groupActivity(entries: LogEntry[]): ActivityItem[] {
  const items: ActivityItem[] = []
  for (const entry of entries) {
    const last = items[items.length - 1]
    const sameBatch = (e: LogEntry) =>
      e.action === "criou" && entry.action === "criou" && e.user_id === entry.user_id && e.created_at === entry.created_at
    if (last?.kind === "batch" && sameBatch(last.entries[0])) {
      last.entries.push(entry)
    } else if (last?.kind === "single" && sameBatch(last.entry)) {
      items[items.length - 1] = {
        kind: "batch",
        entries: [last.entry, entry],
        user_id: entry.user_id,
        created_at: entry.created_at,
      }
    } else {
      items.push({ kind: "single", entry })
    }
  }
  return items
}

const FIELD_LABELS: Record<string, string> = {
  description: "Descrição",
  amount: "Valor",
  date: "Data",
  category: "Categoria",
  currency: "Moeda",
  exchange_rate: "Cotação",
}

function formatValue(field: string, value: unknown, currency?: Currency): string {
  if (value === null || value === undefined || value === "") return "vazio"
  if (field === "amount") {
    const n = Number(value)
    return currency ? formatMoney(n, currency) : n.toFixed(2).replace(".", ",")
  }
  if (field === "exchange_rate") return Number(value).toFixed(4).replace(".", ",")
  if (field === "date") return formatDate(String(value))
  if (field === "currency") return value === "EUR" ? "Euro" : value === "BRL" ? "Real" : String(value)
  return String(value)
}

/** "Valor: 54,96 → 55,00" para cada campo alterado que faz sentido mostrar. */
export function describeChanges(changes: Record<string, unknown>) {
  return Object.entries(changes)
    .filter(([field, pair]) => field in FIELD_LABELS && Array.isArray(pair))
    .map(([field, pair]) => {
      const [before, after] = pair as [unknown, unknown]
      return { label: FIELD_LABELS[field], before: formatValue(field, before), after: formatValue(field, after) }
    })
}

/** Resumo de uma despesa criada/excluída: "54,96 € · Supermercado · 30/11/2026". */
export function describeSnapshot(changes: Record<string, unknown>) {
  const currency = (changes.currency as Currency | undefined) ?? "EUR"
  return [
    changes.amount !== undefined ? formatValue("amount", changes.amount, currency) : null,
    changes.category ? String(changes.category) : null,
    changes.date ? formatDate(String(changes.date)) : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** "04/12/2026 às 15:30" no fuso do navegador. */
export function formatDateTime(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} às ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
