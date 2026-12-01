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

