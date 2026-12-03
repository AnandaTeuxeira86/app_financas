export type Currency = "EUR" | "BRL"

export const CURRENCIES: { value: Currency; symbol: string; label: string }[] = [
  { value: "EUR", symbol: "€", label: "Euro" },
  { value: "BRL", symbol: "R$", label: "Real" },
]

export const DEFAULT_CURRENCY: Currency = "EUR"

const formatters: Record<Currency, Intl.NumberFormat> = {
  EUR: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "EUR" }),
  BRL: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }),
}

const compactFormatters: Record<Currency, Intl.NumberFormat> = {
  EUR: new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "EUR",
    notation: "compact",
    maximumFractionDigits: 1,
  }),
  BRL: new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    notation: "compact",
    maximumFractionDigits: 1,
  }),
}

export const formatMoney = (value: number, currency: Currency) => formatters[currency].format(value)
export const formatMoneyCompact = (value: number, currency: Currency) =>
  compactFormatters[currency].format(value)

/**
 * Converte um valor usando a cotação congelada da transação.
 * `rate` = quantos reais vale 1 euro (EUR → BRL). Sem cotação, devolve o valor original.
 */
export function convertAmount(amount: number, from: Currency, to: Currency, rate: number | null) {
  if (from === to || !rate) return amount
  return from === "EUR" ? amount * rate : amount / rate
}

// ---------------------------------------------------------------------------
// Cotação automática (Banco Central Europeu via frankfurter.dev — gratuito, sem chave).
// Só a data é enviada. Fins de semana/feriados retornam o último dia útil.
// ---------------------------------------------------------------------------

export interface RateQuote {
  rate: number
  /** Data a que a cotação se refere (pode ser o último dia útil antes da data pedida). */
  date: string
}

const rateCache = new Map<string, Promise<RateQuote>>()

function localToday() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Cotação EUR → BRL de uma data (YYYY-MM-DD). Datas futuras usam a mais recente. */
export function fetchEurBrlRate(date: string): Promise<RateQuote> {
  const target = !date || date > localToday() ? "latest" : date
  let quote = rateCache.get(target)
  if (!quote) {
    quote = fetch(`https://api.frankfurter.dev/v1/${target}?base=EUR&symbols=BRL`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Cotação indisponível (${res.status})`)
        const json = (await res.json()) as { date: string; rates: { BRL?: number } }
        if (!json.rates?.BRL) throw new Error("Cotação indisponível")
        return { rate: json.rates.BRL, date: json.date }
      })
      .catch((err) => {
        rateCache.delete(target) // permite tentar de novo
        throw err
      })
    rateCache.set(target, quote)
  }
  return quote
}

/**
 * Cotações de várias datas numa única chamada (usado na importação de extratos).
 * Cada data recebe a cotação do próprio dia ou do último dia útil anterior.
 * Datas sem cotação (ex.: serviço fora do ar) ficam de fora do Map.
 */
export async function fetchEurBrlRates(dates: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>()
  const sorted = [...new Set(dates)].filter(Boolean).sort()
  if (sorted.length === 0) return result

  const today = localToday()
  const start = sorted[0] > today ? today : sorted[0]
  const end = sorted[sorted.length - 1] > today ? today : sorted[sorted.length - 1]
  const res = await fetch(`https://api.frankfurter.dev/v1/${start}..${end}?base=EUR&symbols=BRL`)
  if (!res.ok) throw new Error(`Cotação indisponível (${res.status})`)
  const json = (await res.json()) as { rates: Record<string, { BRL?: number }> }
  const days = Object.entries(json.rates ?? {})
    .filter(([, r]) => r.BRL)
    .map(([d, r]) => [d, r.BRL!] as const)
    .sort(([a], [b]) => a.localeCompare(b))

  // Para cada data, a última cotação publicada até ela.
  let i = 0
  let current: number | undefined
  for (const date of sorted) {
    while (i < days.length && days[i][0] <= date) current = days[i++][1]
    if (current) result.set(date, current)
  }
  return result
}
