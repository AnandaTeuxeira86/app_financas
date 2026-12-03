"use client"

import { useCallback, useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { errorMessage } from "@/lib/errors"
import { fetchEurBrlRate } from "@/lib/currency"
import { periodRange, type Category, type Transaction, type TransactionInput } from "@/lib/finance"

const RENAMED_CATEGORIES: Record<string, Category> = {
  Moradia: "Aluguel",
  Alimentação: "Restaurante",
}

/**
 * Transações antigas (de antes da moeda existir) não têm cotação: busca a cotação
 * da data de cada uma, salva no banco uma única vez e, a partir daí, ela fica congelada.
 */
async function fillMissingRates(rows: Transaction[]) {
  const missing = rows.filter((t) => t.exchange_rate == null)
  if (missing.length === 0) return rows

  const dates = [...new Set(missing.map((t) => t.date))]
  const quotes = new Map<string, number>()
  await Promise.all(
    dates.map((d) =>
      fetchEurBrlRate(d)
        .then((q) => quotes.set(d, q.rate))
        .catch(() => {}) // sem internet/serviço fora: tenta de novo na próxima carga
    )
  )

  const supabase = createClient()
  await Promise.all(
    missing
      .filter((t) => quotes.has(t.date))
      .map((t) =>
        supabase.from("transactions").update({ exchange_rate: quotes.get(t.date) }).eq("id", t.id)
      )
  )
  return rows.map((t) =>
    t.exchange_rate == null && quotes.has(t.date) ? { ...t, exchange_rate: quotes.get(t.date)! } : t
  )
}

export function useTransactions(year: number, month: number) {
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [start, end] = periodRange(year, month)
    const { data, error } = await createClient()
      .from("transactions")
      .select("*")
      .eq("type", "despesa") // o app é só de gastos; receitas antigas ficam de fora
      .gte("date", start)
      .lt("date", end)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })

    if (error) {
      setError(errorMessage(error))
    } else {
      setError(null)
      const rows = ((data ?? []) as Transaction[]).map((t) => ({
        ...t,
        amount: Number(t.amount),
        // Categorias renomeadas (o schema.sql converte no banco; aqui é só uma garantia).
        category: RENAMED_CATEGORIES[t.category as string] ?? t.category,
        currency: t.currency ?? "EUR",
        exchange_rate: t.exchange_rate == null ? null : Number(t.exchange_rate),
      }))
      setTransactions(await fillMissingRates(rows))
    }
    setLoading(false)
  }, [year, month])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) {
        setLoading(true)
        load()
      }
    })
    return () => {
      active = false
    }
  }, [load])

  const create = async (input: TransactionInput) => {
    const { error } = await createClient().from("transactions").insert({ ...input, type: "despesa" })
    if (error) throw error
    await load()
  }

  const update = async (id: string, input: TransactionInput) => {
    const { error } = await createClient().from("transactions").update({ ...input, type: "despesa" }).eq("id", id)
    if (error) throw error
    await load()
  }

  /** Vários lançamentos de uma vez (importação de extrato): tudo ou nada. */
  const createMany = async (inputs: TransactionInput[]) => {
    if (inputs.length === 0) return
    const { error } = await createClient()
      .from("transactions")
      .insert(inputs.map((input) => ({ ...input, type: "despesa" })))
    if (error) throw error
    await load()
  }

  const remove = async (id: string) => {
    const { error } = await createClient().from("transactions").delete().eq("id", id)
    if (error) throw error
    await load()
  }

  return { transactions, loading, error, create, createMany, update, remove }
}
