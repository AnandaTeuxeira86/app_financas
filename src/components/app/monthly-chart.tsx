"use client"

import { useMemo } from "react"
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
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

const SERIES = [
  { key: "income", label: "Receitas", color: "var(--income)", shape: "bar" },
  { key: "expense", label: "Despesas", color: "var(--expense)", shape: "bar" },
  { key: "balance", label: "Saldo", color: "var(--primary)", shape: "line" },
] as const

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
  const hasNegative = data.some((d) => d.balance < 0)

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>Evolução mensal</CardTitle>
          <CardDescription>Receitas, despesas e saldo de cada mês de {year}</CardDescription>
        </div>
        {/* Legenda: identidade nunca só pela cor (barra vs. linha + rótulo) */}
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              {s.shape === "bar" ? (
                <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: s.color }} />
              ) : (
                <span className="h-0.5 w-3.5 rounded-full" style={{ backgroundColor: s.color }} />
              )}
              {s.label}
            </li>
          ))}
        </ul>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-72 w-full" />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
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
                {hasNegative && <ReferenceLine y={0} stroke="var(--muted-foreground)" />}
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const row = payload[0].payload as MonthRow
                    return (
                      <div className="min-w-44 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <p className="mb-1.5 font-medium text-popover-foreground">
                          {MONTHS[row.month - 1]} de {year}
                        </p>
                        {SERIES.map((s) => (
                          <div key={s.key} className="flex items-center gap-2 py-0.5">
                            <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                            <span className="flex-1 text-muted-foreground">{s.label}</span>
                            <span className="font-medium text-popover-foreground tabular-nums">
                              {format(row[s.key])}
                            </span>
                          </div>
                        ))}
                      </div>
                    )
                  }}
                />
                <Bar dataKey="income" name="Receitas" fill="var(--income)" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="expense" name="Despesas" fill="var(--expense)" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Line
                  dataKey="balance"
                  name="Saldo"
                  type="monotone"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={{ r: 3, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }}
                  activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
