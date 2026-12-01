"use client"

import { ArrowDownRightIcon, ArrowUpRightIcon, ScaleIcon } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useDisplayCurrency } from "@/hooks/use-display-currency"

export function SummaryCards({
  income,
  expense,
  balance,
  loading,
}: {
  income: number
  expense: number
  balance: number
  loading: boolean
}) {
  const { format } = useDisplayCurrency()
  const cards = [
    {
      title: "Receitas",
      value: income,
      icon: ArrowUpRightIcon,
      tone: "text-income",
      chip: "bg-income-soft text-income",
    },
    {
      title: "Despesas",
      value: expense,
      icon: ArrowDownRightIcon,
      tone: "text-expense",
      chip: "bg-expense-soft text-expense",
    },
    {
      title: "Saldo",
      value: balance,
      icon: ScaleIcon,
      tone: balance < 0 ? "text-expense" : "text-foreground",
      chip: "bg-primary/10 text-primary",
    },
  ]

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {cards.map(({ title, value, icon: Icon, tone, chip }) => (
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
              <p className={cn("text-2xl font-semibold tracking-tight tabular-nums", tone)}>
                {format(value)}
              </p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
