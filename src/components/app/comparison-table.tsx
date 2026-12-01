"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { DownloadIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { Period } from "@/components/app/period-filter"
import {
  comparisonTable,
  downloadText,
  MONTHS,
  MONTHS_SHORT,
  type ComparisonRow,
  type GroupBy,
  type Transaction,
} from "@/lib/finance"
import { cn } from "@/lib/utils"
import { useDisplayCurrency } from "@/hooks/use-display-currency"

const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: "categoria", label: "Por categoria" },
  { value: "descricao", label: "Por descrição" },
]

/** Coluna fixa à esquerda ao rolar a tabela para o lado. */
const stickyCell = "sticky left-0 z-10 bg-card"

export function ComparisonTable({
  transactions,
  year,
  today,
  loading,
}: {
  transactions: Transaction[]
  year: number
  /** Mês/ano atuais: destaca o mês corrente e esmaece os meses futuros. */
  today: Period
  loading: boolean
}) {
  const { currency, format } = useDisplayCurrency()
  const [groupBy, setGroupBy] = useState<GroupBy>("categoria")
  const table = useMemo(() => comparisonTable(transactions, groupBy), [transactions, groupBy])

  const isCurrent = (i: number) => year === today.year && i + 1 === today.month
  const isFuture = (i: number) =>
    year > today.year || (year === today.year && i + 1 > today.month)

  function exportCSV() {
    if (transactions.length === 0) {
      toast.info("Não há dados para exportar neste ano.")
      return
    }
    const money = (v: number) => (v ? v.toFixed(2).replace(".", ",") : "")
    const line = (label: string, values: number[]) =>
      [label, ...values.map(money), money(values.reduce((a, b) => a + b, 0))]
    const rows = [
      [`Item (valores em ${currency})`, ...MONTHS, "Total"],
      ["RECEITAS"],
      ...table.income.map((r) => line(r.label, r.values)),
      ["DESPESAS"],
      ...table.expense.map((r) => line(r.label, r.values)),
      [],
      line("Total receitas", table.totals.income),
      line("Total despesas", table.totals.expense),
      line("Saldo", table.totals.balance),
    ]
    downloadText(rows, `comparativo-${year}-${currency}.csv`)
  }

  const renderValues = ({
    values,
    className,
    showZero = false,
  }: {
    values: number[]
    className?: string
    showZero?: boolean
  }) => (
    <>
      {values.map((v, i) => (
        <TableCell
          key={i}
          className={cn(
            "text-right tabular-nums",
            isCurrent(i) && "bg-primary/5",
            isFuture(i) && "opacity-50",
            className
          )}
        >
          {v === 0 && !showZero ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            format(v)
          )}
        </TableCell>
      ))}
    </>
  )

  const total = (values: number[]) => values.reduce((a, b) => a + b, 0)

  const renderSection = (title: string, rows: ComparisonRow[], tone: string) =>
    rows.length === 0 ? null : (
      <>
        <TableRow className="hover:bg-transparent">
          <TableCell
            colSpan={14}
            className={cn("pt-4 text-xs font-semibold tracking-wide uppercase", tone)}
          >
            <span className="sticky left-2">{title}</span>
          </TableCell>
        </TableRow>
        {rows.map((r) => (
          <TableRow key={r.key}>
            <TableCell className={cn(stickyCell, "max-w-48 truncate font-medium")} title={r.label}>
              {r.label}
            </TableCell>
            {renderValues({ values: r.values })}
            <TableCell className="text-right font-medium tabular-nums">
              {format(r.total)}
            </TableCell>
          </TableRow>
        ))}
      </>
    )

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>Comparativo mensal</CardTitle>
          <CardDescription>Quanto entrou e saiu em cada mês de {year}</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Agrupar">
            {GROUP_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={groupBy === o.value}
                onClick={() => setGroupBy(o.value)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap transition-colors",
                  groupBy === o.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
          <Button variant="outline" onClick={exportCSV}>
            <DownloadIcon /> Exportar
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : transactions.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nenhuma transação registrada em {year}.
          </p>
        ) : (
          <Table className="text-sm whitespace-nowrap">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(stickyCell, "min-w-36")}>Item</TableHead>
                {MONTHS_SHORT.map((m, i) => (
                  <TableHead
                    key={m}
                    title={MONTHS[i]}
                    className={cn(
                      "min-w-28 text-right",
                      isCurrent(i) && "bg-primary/5 text-primary",
                      isFuture(i) && "opacity-50"
                    )}
                  >
                    {m}
                  </TableHead>
                ))}
                <TableHead className="min-w-32 text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {renderSection("Receitas", table.income, "text-income")}
              {renderSection("Despesas", table.expense, "text-expense")}

              {/* Totais */}
              <TableRow className="border-t-2 hover:bg-transparent">
                <TableCell className={cn(stickyCell, "font-medium text-income")}>Total receitas</TableCell>
                {renderValues({ values: table.totals.income, className: "text-income" })}
                <TableCell className="text-right font-semibold text-income tabular-nums">
                  {format(total(table.totals.income))}
                </TableCell>
              </TableRow>
              <TableRow className="hover:bg-transparent">
                <TableCell className={cn(stickyCell, "font-medium text-expense")}>Total despesas</TableCell>
                {renderValues({ values: table.totals.expense, className: "text-expense" })}
                <TableCell className="text-right font-semibold text-expense tabular-nums">
                  {format(total(table.totals.expense))}
                </TableCell>
              </TableRow>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableCell className={cn(stickyCell, "bg-muted font-semibold")}>Saldo</TableCell>
                {table.totals.balance.map((v, i) => (
                  <TableCell
                    key={i}
                    className={cn(
                      "text-right font-semibold tabular-nums",
                      v < 0 && "text-expense",
                      isFuture(i) && "opacity-50"
                    )}
                  >
                    {format(v)}
                  </TableCell>
                ))}
                <TableCell
                  className={cn(
                    "text-right font-semibold tabular-nums",
                    total(table.totals.balance) < 0 && "text-expense"
                  )}
                >
                  {format(total(table.totals.balance))}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
