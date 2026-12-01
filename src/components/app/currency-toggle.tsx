"use client"

import { setDisplayCurrency, useDisplayCurrency } from "@/hooks/use-display-currency"
import { CURRENCIES } from "@/lib/currency"
import { cn } from "@/lib/utils"

/** Escolhe a moeda em que totais, gráficos e tabelas são exibidos. */
export function CurrencyToggle() {
  const { currency } = useDisplayCurrency()

  return (
    <div
      className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5"
      role="radiogroup"
      aria-label="Moeda de exibição"
      title="Moeda de exibição dos totais"
    >
      {CURRENCIES.map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={currency === c.value}
          aria-label={c.label}
          onClick={() => setDisplayCurrency(c.value)}
          className={cn(
            "h-7 min-w-9 rounded-md px-2 text-sm font-medium transition-colors",
            currency === c.value
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {c.symbol}
        </button>
      ))}
    </div>
  )
}
