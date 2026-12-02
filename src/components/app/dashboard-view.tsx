"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { ArrowRightIcon, PlusIcon } from "lucide-react"
import { ExpenseChart } from "@/components/app/expense-chart"
import { MonthlyChart } from "@/components/app/monthly-chart"
import { PeriodFilter, WithCurrentPeriod, type Period } from "@/components/app/period-filter"
import { SummaryCards } from "@/components/app/summary-cards"
import { TransactionDialog } from "@/components/app/transaction-dialog"
import { TransactionList } from "@/components/app/transaction-list"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useTransactions } from "@/hooks/use-transactions"
import { useDisplayCurrency } from "@/hooks/use-display-currency"
import {
  convertAll,
  expensesByCategory,
  periodLabel,
  summarize,
  type Transaction,
} from "@/lib/finance"

export function DashboardView() {
  return <WithCurrentPeriod>{(period) => <Dashboard initial={period} />}</WithCurrentPeriod>
}

function Dashboard({ initial }: { initial: Period }) {
  const [period, setPeriod] = useState(initial)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const { transactions, loading, error, create, update, remove } = useTransactions(
    period.year,
    period.month
  )
  const isYear = period.month === 0

  function openNew() {
    setEditing(null)
    setDialogOpen(true)
  }

  function openEdit(t: Transaction) {
    setEditing(t)
    setDialogOpen(true)
  }

  // Totais e gráficos na moeda de exibição; a lista mostra o valor original de cada lançamento.
  const { currency } = useDisplayCurrency()
  const shown = useMemo(() => convertAll(transactions, currency), [transactions, currency])
  const totals = useMemo(() => summarize(shown), [shown])
  const byCategory = useMemo(() => expensesByCategory(shown), [shown])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Resumo de {periodLabel(period.year, period.month)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PeriodFilter
            year={period.year}
            month={period.month}
            onChange={(year, month) => setPeriod({ year, month })}
          />
          <Button onClick={openNew}>
            <PlusIcon /> Nova despesa
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Não foi possível carregar as despesas. {error}
        </p>
      )}

      <SummaryCards
        {...totals}
        top={byCategory[0] ?? null}
        year={period.year}
        month={period.month}
        loading={loading}
      />

      {/* No modo "Ano inteiro", mostra a evolução mês a mês */}
      {isYear && <MonthlyChart transactions={shown} year={period.year} loading={loading} />}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <ExpenseChart data={byCategory} loading={loading} />
        </div>
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Últimas despesas</CardTitle>
            <Link href="/transacoes" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Ver todas <ArrowRightIcon />
            </Link>
          </CardHeader>
          <CardContent>
            <TransactionList
              compact
              transactions={transactions.slice(0, 6)}
              loading={loading}
              onEdit={openEdit}
              onDelete={remove}
              emptyMessage="Nenhuma despesa neste período."
            />
          </CardContent>
        </Card>
      </div>

      <TransactionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        transaction={editing}
        onSubmit={(input) => (editing ? update(editing.id, input) : create(input))}
      />
    </div>
  )
}
