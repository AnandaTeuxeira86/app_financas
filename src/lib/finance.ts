import { convertAmount, type Currency } from "./currency"

export type TransactionType = "receita" | "despesa"

export const CATEGORIES = [
  "Supermercado",
  "Restaurante",
  "Transporte",
  "Aluguel",
  "Lazer",
  "Saúde",
  "Educação",
  "Diarista",
  "Salário",
  "Freelance",
  "Outros",
] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORIES_BY_TYPE: Record<TransactionType, Category[]> = {
  receita: ["Salário", "Freelance", "Outros"],
  despesa: [
    "Supermercado",
    "Restaurante",
    "Transporte",
    "Aluguel",
    "Lazer",
    "Saúde",
    "Educação",
    "Diarista",
    "Outros",
  ],
}

/**
 * Cor fixa por categoria (a cor segue a categoria, nunca a posição no ranking).
 * Aponta para variáveis CSS em globals.css, que mudam entre modo claro e escuro.
 */
export const CATEGORY_COLORS: Record<Category, string> = {
  Supermercado: "var(--series-7)",
  Restaurante: "var(--series-1)",
  Transporte: "var(--series-2)",
  Aluguel: "var(--series-3)",
  Lazer: "var(--series-4)",
  Saúde: "var(--series-5)",
  Educação: "var(--series-6)",
  Diarista: "var(--series-8)",
  Outros: "var(--series-other)",
  Salário: "var(--series-1)",
  Freelance: "var(--series-3)",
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
}

export type TransactionInput = Pick<
  Transaction,
  "description" | "amount" | "date" | "type" | "category" | "currency" | "exchange_rate"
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

export function summarize(transactions: Transaction[]) {
  let income = 0
  let expense = 0
  for (const t of transactions) {
    if (t.type === "receita") income += t.amount
    else expense += t.amount
  }
  return { income, expense, balance: income - expense }
}

export function expensesByCategory(transactions: Transaction[]) {
  const totals = new Map<Category, number>()
  for (const t of transactions) {
    if (t.type !== "despesa") continue
    totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount)
  }
  return [...totals.entries()]
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value)
}

export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3))

/** Mês (1-12) de uma data "YYYY-MM-DD". */
const monthOf = (iso: string) => Number(iso.slice(5, 7))

/** Receitas, despesas e saldo de cada mês (sempre 12 posições). */
export function monthlyTotals(transactions: Transaction[]) {
  const months = MONTHS_SHORT.map((label, i) => ({
    month: i + 1,
    label,
    income: 0,
    expense: 0,
    balance: 0,
  }))
  for (const t of transactions) {
    const m = months[monthOf(t.date) - 1]
    if (!m) continue
    if (t.type === "receita") m.income += t.amount
    else m.expense += t.amount
  }
  for (const m of months) m.balance = m.income - m.expense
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
 * uma linha por categoria (ou por descrição), separada em receitas e despesas.
 */
export function comparisonTable(transactions: Transaction[], groupBy: GroupBy) {
  const sections: Record<TransactionType, Map<string, ComparisonRow>> = {
    receita: new Map(),
    despesa: new Map(),
  }
  // Descrições com grafias diferentes ("Condomínio", "condominio ") viram uma só linha;
  // o rótulo exibido é a grafia mais usada (no empate, a mais recente).
  const spellings = new Map<string, Map<string, number>>()
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date))
  for (const t of sorted) {
    const label = groupBy === "categoria" ? t.category : t.description.trim()
    const key = normalizeKey(label)
    const rows = sections[t.type]
    let row = rows.get(key)
    if (!row) {
      row = { key, label, values: Array(12).fill(0), total: 0 }
      rows.set(key, row)
    }
    row.values[monthOf(t.date) - 1] += t.amount
    row.total += t.amount

    const counts = spellings.get(`${t.type}:${key}`) ?? new Map<string, number>()
    counts.set(label, (counts.get(label) ?? 0) + 1)
    spellings.set(`${t.type}:${key}`, counts)
  }
  for (const type of ["receita", "despesa"] as const) {
    for (const row of sections[type].values()) {
      const counts = spellings.get(`${type}:${row.key}`)!
      // Map preserva a ordem de inserção (mais recente primeiro), então o empate fica com a mais recente.
      let best = row.label
      for (const [label, n] of counts) if (n > (counts.get(best) ?? 0)) best = label
      row.label = best
    }
  }
  const byTotal = (map: Map<string, ComparisonRow>) =>
    [...map.values()].sort((a, b) => b.total - a.total)

  const monthly = monthlyTotals(transactions)
  return {
    income: byTotal(sections.receita),
    expense: byTotal(sections.despesa),
    totals: {
      income: monthly.map((m) => m.income),
      expense: monthly.map((m) => m.expense),
      balance: monthly.map((m) => m.balance),
    },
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
    "Tipo",
    "Categoria",
    "Moeda",
    "Valor original",
    "Cotação (1 EUR em BRL)",
    `Valor em ${display}`,
  ]
  const rows = transactions.map((t) => [
    formatDate(t.date),
    t.description,
    t.type === "receita" ? "Receita" : "Despesa",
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
