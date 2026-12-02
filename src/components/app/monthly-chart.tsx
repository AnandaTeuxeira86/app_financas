"use client"

import { useMemo } from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useDisplayCurrency } from "@/hooks/use-display-currency"
import { MONTHS, monthlyTotals, type Transaction } from "@/lib/finance"

type MonthRow = ReturnType<typeof monthlyTotals>[number]

export function MonthlyChart({
  transactions,
  year,
  loading,
}: {
  transactions: Transaction[]
  year: number
  loading: boolean
}) {
  const { format, formatCompact } = useDisplayCurrency()
  const data = useMemo(() => monthlyTotals(transactions), [transactions])
  // Média só dos meses com gasto, para meses futuros (zerados) não puxarem a média para baixo.
  const withSpending = data.filter((d) => d.expense > 0)
  const average = withSpending.length
    ? withSpending.reduce((s, d) => s + d.expense, 0) / withSpending.length
    : 0

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>Gastos por mês</CardTitle>
          <CardDescription>Quanto você gastou em cada mês de {year}</CardDescription>
        </div>
        {average > 0 && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <span className="w-3.5 border-t-2 border-dashed border-muted-foreground" />
            Média mensal: <span className="font-medium text-foreground tabular-nums">{format(average)}</span>
          </p>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-72 w-full" />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  interval={0}
                  tickMargin={8}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={72}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  tickFormatter={(v: number) => formatCompact(v)}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const row = payload[0].payload as MonthRow
                    return (
                      <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <p className="mb-1.5 font-medium text-popover-foreground">
                          {MONTHS[row.month - 1]} de {year}
                        </p>
                        <div className="flex items-center gap-2 py-0.5">
                          <span className="size-2 rounded-full bg-expense" />
                          <span className="flex-1 text-muted-foreground">Despesas</span>
                          <span className="font-medium text-popover-foreground tabular-nums">
                            {format(row.expense)}
                          </span>
                        </div>
                      </div>
                    )
                  }}
                />
                {average > 0 && (
                  <ReferenceLine y={average} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
                )}
                <Bar dataKey="expense" name="Despesas" fill="var(--expense)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
