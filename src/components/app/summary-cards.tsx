"use client"

import { CalendarDaysIcon, TagIcon, WalletIcon } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useDisplayCurrency } from "@/hooks/use-display-currency"
import { averageBase } from "@/lib/finance"

export function SummaryCards({
  total,
  count,
  top,
  year,
  month,
  loading,
}: {
  total: number
  count: number
  /** Categoria com maior gasto no período. */
  top: { category: string; value: number } | null
  year: number
  /** 1-12, ou 0 para o ano inteiro. */
  month: number
  loading: boolean
}) {
  const { format } = useDisplayCurrency()
  const isYear = month === 0
  const base = averageBase(year, month)
  const average = total / base

  const cards = [
    {
      title: "Total gasto",
      value: format(total),
      detail: `${count} ${count === 1 ? "despesa" : "despesas"}`,
      icon: WalletIcon,
      tone: "text-expense",
      chip: "bg-expense-soft text-expense",
    },
    {
      title: isYear ? "Média por mês" : "Média por dia",
      value: format(average),
      detail: isYear
        ? `Considerando ${base} ${base === 1 ? "mês" : "meses"}`
        : `Considerando ${base} ${base === 1 ? "dia" : "dias"}`,
      icon: CalendarDaysIcon,
      tone: "text-foreground",
      chip: "bg-primary/10 text-primary",
    },
    {
      title: "Maior categoria",
      value: top ? top.category : "—",
      detail: top ? `${format(top.value)} · ${Math.round((top.value / total) * 100)}% do total` : "Sem despesas",
      icon: TagIcon,
      tone: "text-foreground",
      chip: "bg-primary/10 text-primary",
    },
  ]

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {cards.map(({ title, value, detail, icon: Icon, tone, chip }) => (
        <Card key={title}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
            <span className={cn("flex size-8 items-center justify-center rounded-lg", chip)}>
              <Icon className="size-4" />
            </span>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-32" />
            ) : (
              <>
                <p className={cn("truncate text-2xl font-semibold tracking-tight tabular-nums", tone)}>
                  {value}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
              </>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
