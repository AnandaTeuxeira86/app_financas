import { convertAmount, type Currency } from "./currency"

/**
 * O app registra apenas despesas. A coluna `type` continua no banco (sempre "despesa");
 * eventuais receitas antigas são ignoradas na consulta.
 */
export type TransactionType = "despesa"

export const CATEGORIES = [
  "Supermercado",
  "Restaurante",
  "Transporte",
  "Carro",
  "Aluguel",
  "Diarista",
  "Vestuário",
  "Beleza",
  "Lazer",
  "Esporte",
  "Saúde",
  "Educação",
  "Compras",
  "Seguros",
  "Telefone/Net",
  "Transf. Bancária",
  "Outros",
] as const

export type Category = (typeof CATEGORIES)[number]

/**
 * Cor fixa por categoria (a cor segue a categoria, nunca a posição no ranking).
 * Aponta para variáveis CSS em globals.css, que mudam entre modo claro e escuro.
 */
export const CATEGORY_COLORS: Record<Category, string> = {
  Supermercado: "var(--series-7)",
  Restaurante: "var(--series-1)",
  Transporte: "var(--series-2)",
  Carro: "var(--series-12)",
  Aluguel: "var(--series-3)",
  Diarista: "var(--series-8)",
  Vestuário: "var(--series-9)",
  Beleza: "var(--series-15)",
  Lazer: "var(--series-4)",
  Esporte: "var(--series-13)",
  Saúde: "var(--series-5)",
  Educação: "var(--series-6)",
  Compras: "var(--series-10)",
  Seguros: "var(--series-11)",
  "Telefone/Net": "var(--series-16)",
  "Transf. Bancária": "var(--series-14)",
  Outros: "var(--series-other)",
}

export interface Transaction {
  id: string
  user_id: string
  description: string
  /** Valor na moeda original da transação (`currency`). */
  amount: number
  date: string // YYYY-MM-DD
  type: TransactionType
  category: Category
  currency: Currency
  /** Cotação congelada no lançamento: quantos reais valia 1 euro. */
  exchange_rate: number | null
  created_at: string
  /** Família dona da despesa (todos os membros veem e editam). */
  household_id: string
  /** Quem fez a última alteração (preenchido pelo banco). */
  updated_by: string | null
  updated_at: string | null
}

export type TransactionInput = Pick<
  Transaction,
  "description" | "amount" | "date" | "category" | "currency" | "exchange_rate"
>

/**
 * Converte cada transação para a moeda de exibição (pela cotação congelada dela),
 * para que somas, gráficos e tabelas fiquem todos numa moeda só.
 */
export function convertAll(transactions: Transaction[], to: Currency): Transaction[] {
  return transactions.map((t) =>
    t.currency === to
      ? t
      : { ...t, amount: convertAmount(t.amount, t.currency, to, t.exchange_rate), currency: to }
  )
}

export const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
]

/** Formata "2026-11-25" como "25/11/2026" sem conversão de fuso horário. */
export function formatDate(iso: string) {
  const [y, m, d] = iso.split("-")
  return `${d}/${m}/${y}`
}

const pad = (n: number) => String(n).padStart(2, "0")

export function todayISO() {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** month: 1-12, ou 0 para o ano inteiro. Retorna [início, fim) em YYYY-MM-DD. */
export function periodRange(year: number, month: number): [string, string] {
  if (month === 0) return [`${year}-01-01`, `${year + 1}-01-01`]
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  return [`${year}-${pad(month)}-01`, `${nextYear}-${pad(nextMonth)}-01`]
}

export function periodLabel(year: number, month: number) {
  return month === 0 ? `${year}` : `${MONTHS[month - 1]} de ${year}`
}

/** Total gasto e número de lançamentos. */
export function summarize(transactions: Transaction[]) {
  let total = 0
  for (const t of transactions) total += t.amount
  return { total, count: transactions.length }
}

/**
 * Em quantas unidades (dias no mês, meses no ano) dividir o total para obter a média.
 * No período atual conta só o que já passou; períodos futuros usam o tamanho cheio.
 */
export function averageBase(year: number, month: number, todayIso = todayISO()) {
  const [ty, tm, td] = todayIso.split("-").map(Number)
  if (month === 0) return year === ty ? tm : 12
  const daysInMonth = new Date(year, month, 0).getDate()
  return year === ty && month === tm ? td : daysInMonth
}

export function expensesByCategory(transactions: Transaction[]) {
  const totals = new Map<Category, number>()
  for (const t of transactions) {
    totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount)
  }
  return [...totals.entries()]
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value)
}

export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3))

/** Mês (1-12) de uma data "YYYY-MM-DD". */
const monthOf = (iso: string) => Number(iso.slice(5, 7))

/** Total gasto em cada mês (sempre 12 posições). */
export function monthlyTotals(transactions: Transaction[]) {
  const months = MONTHS_SHORT.map((label, i) => ({ month: i + 1, label, expense: 0 }))
  for (const t of transactions) {
    const m = months[monthOf(t.date) - 1]
    if (m) m.expense += t.amount
  }
  return months
}

export type GroupBy = "categoria" | "descricao"

export interface ComparisonRow {
  key: string
  label: string
  /** Valor de cada mês, índice 0 = janeiro. */
  values: number[]
  total: number
}

const normalizeKey = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()

/**
 * Tabela comparativa mês a mês, no formato de planilha:
 * uma linha por categoria (ou por descrição) e o total de cada mês.
 */
export function comparisonTable(transactions: Transaction[], groupBy: GroupBy) {
  const rows = new Map<string, ComparisonRow>()
  // Descrições com grafias diferentes ("Condomínio", "condominio ") viram uma só linha;
  // o rótulo exibido é a grafia mais usada (no empate, a mais recente).
  const spellings = new Map<string, Map<string, number>>()
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date))
  for (const t of sorted) {
    const label = groupBy === "categoria" ? t.category : t.description.trim()
    const key = normalizeKey(label)
    let row = rows.get(key)
    if (!row) {
      row = { key, label, values: Array(12).fill(0), total: 0 }
      rows.set(key, row)
    }
    row.values[monthOf(t.date) - 1] += t.amount
    row.total += t.amount

    const counts = spellings.get(key) ?? new Map<string, number>()
    counts.set(label, (counts.get(label) ?? 0) + 1)
    spellings.set(key, counts)
  }
  for (const row of rows.values()) {
    const counts = spellings.get(row.key)!
    // Map preserva a ordem de inserção (mais recente primeiro), então o empate fica com a mais recente.
    let best = row.label
    for (const [label, n] of counts) if (n > (counts.get(best) ?? 0)) best = label
    row.label = best
  }
  return {
    rows: [...rows.values()].sort((a, b) => b.total - a.total),
    totals: monthlyTotals(transactions).map((m) => m.expense),
  }
}

function csvCell(value: string) {
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** Linhas → texto CSV com ";" como separador (padrão do Excel em pt-BR). */
const rowsToCSV = (rows: string[][]) => rows.map((r) => r.map(csvCell).join(";")).join("\r\n")

const decimal = (v: number, digits = 2) => v.toFixed(digits).replace(".", ",")

/** CSV com o valor original, a cotação congelada e o valor na moeda de exibição. */
export function toCSV(transactions: Transaction[], display: Currency) {
  const header = [
    "Data",
    "Descrição",
    "Categoria",
    "Moeda",
    "Valor original",
    "Cotação (1 EUR em BRL)",
    `Valor em ${display}`,
  ]
  const rows = transactions.map((t) => [
    formatDate(t.date),
    t.description,
    t.category,
    t.currency,
    decimal(t.amount),
    t.exchange_rate ? decimal(t.exchange_rate, 4) : "",
    decimal(convertAmount(t.amount, t.currency, display, t.exchange_rate)),
  ])
  return rowsToCSV([header, ...rows])
}

export function downloadCSV(transactions: Transaction[], filename: string, display: Currency) {
  saveFile(toCSV(transactions, display), filename)
}

/** Baixa uma tabela qualquer (linhas de texto) como CSV. */
export function downloadText(rows: string[][], filename: string) {
  saveFile(rowsToCSV(rows), filename)
}

function saveFile(csv: string, filename: string) {
  // BOM para o Excel reconhecer UTF-8 (acentos)
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
