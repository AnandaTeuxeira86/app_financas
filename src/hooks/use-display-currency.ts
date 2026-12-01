"use client"

import { useCallback, useSyncExternalStore } from "react"
import { DEFAULT_CURRENCY, formatMoney, formatMoneyCompact, type Currency } from "@/lib/currency"

// ---------------------------------------------------------------------------
// Moeda de exibição (cards, gráficos e tabelas), salva no navegador. Padrão: euro.
// ---------------------------------------------------------------------------

const STORAGE_KEY = "financas:moeda-exibicao"
const listeners = new Set<() => void>()

function subscribe(callback: () => void) {
  listeners.add(callback)
  window.addEventListener("storage", callback)
  return () => {
    listeners.delete(callback)
    window.removeEventListener("storage", callback)
  }
}

function readDisplayCurrency(): Currency {
  return localStorage.getItem(STORAGE_KEY) === "BRL" ? "BRL" : "EUR"
}

export function setDisplayCurrency(currency: Currency) {
  localStorage.setItem(STORAGE_KEY, currency)
  listeners.forEach((l) => l())
}

/** Moeda em que o usuário quer ver os totais, e funções para converter/formatar nela. */
export function useDisplayCurrency() {
  const currency = useSyncExternalStore(subscribe, readDisplayCurrency, () => DEFAULT_CURRENCY)
  const format = useCallback((value: number) => formatMoney(value, currency), [currency])
  const formatCompact = useCallback((value: number) => formatMoneyCompact(value, currency), [currency])
  return { currency, format, formatCompact }
}
