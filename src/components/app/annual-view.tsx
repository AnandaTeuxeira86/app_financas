"use client"

import { useMemo, useState } from "react"
import { PlusIcon } from "lucide-react"
import { ComparisonTable } from "@/components/app/comparison-table"
import { MonthlyChart } from "@/components/app/monthly-chart"
import { WithCurrentPeriod, YearSelect, type Period } from "@/components/app/period-filter"
import { SummaryCards } from "@/components/app/summary-cards"
import { TransactionDialog } from "@/components/app/transaction-dialog"
import { Button } from "@/components/ui/button"
import { useTransactions } from "@/hooks/use-transactions"
import { useDisplayCurrency } from "@/hooks/use-display-currency"
import { convertAll, expensesByCategory, summarize } from "@/lib/finance"

export function AnnualView() {
  return <WithCurrentPeriod>{(today) => <Annual today={today} />}</WithCurrentPeriod>
}

function Annual({ today }: { today: Period }) {
  const [year, setYear] = useState(today.year)
  const [dialogOpen, setDialogOpen] = useState(false)
  // month = 0 carrega o ano inteiro
  const { transactions, loading, error, create } = useTransactions(year, 0)
  const { currency } = useDisplayCurrency()
  const shown = useMemo(() => convertAll(transactions, currency), [transactions, currency])
  const totals = useMemo(() => summarize(shown), [shown])
  const top = useMemo(() => expensesByCategory(shown)[0] ?? null, [shown])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Visão anual</h1>
          <p className="text-sm text-muted-foreground">Resumo e comparativo mês a mês de {year}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <YearSelect year={year} onChange={setYear} />
          <Button onClick={() => setDialogOpen(true)}>
            <PlusIcon /> Nova despesa
          </Button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Não foi possível carregar as despesas. {error}
        </p>
      )}

      <SummaryCards {...totals} top={top} year={year} month={0} loading={loading} />
      <MonthlyChart transactions={shown} year={year} loading={loading} />
      <ComparisonTable transactions={shown} year={year} today={today} loading={loading} />

      <TransactionDialog open={dialogOpen} onOpenChange={setDialogOpen} onSubmit={create} />
    </div>
  )
}
