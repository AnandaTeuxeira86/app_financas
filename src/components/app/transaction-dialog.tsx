"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Loader2Icon, RefreshCwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  CATEGORIES_BY_TYPE,
  todayISO,
  type Category,
  type Transaction,
  type TransactionInput,
  type TransactionType,
} from "@/lib/finance"
import { cn } from "@/lib/utils"
import { errorMessage } from "@/lib/errors"
import {
  convertAmount,
  CURRENCIES,
  DEFAULT_CURRENCY,
  fetchEurBrlRate,
  formatMoney,
  type Currency,
} from "@/lib/currency"
import { formatDate } from "@/lib/finance"

/** De onde veio a cotação exibida no formulário. */
type RateSource =
  | { kind: "loading" }
  | { kind: "auto"; quoteDate: string; requested: string }
  | { kind: "manual" }
  | { kind: "saved" }
  | { kind: "error" }

function rateHelp(source: RateSource) {
  switch (source.kind) {
    case "loading":
      return "Buscando a cotação do dia…"
    case "auto":
      return source.quoteDate === source.requested
        ? `Cotação oficial (BCE) de ${formatDate(source.quoteDate)}. Você pode alterá-la.`
        : `Cotação oficial (BCE) do último dia útil, ${formatDate(source.quoteDate)}. Você pode alterá-la.`
    case "manual":
      return "Cotação informada por você. Ela fica salva com este lançamento."
    case "saved":
      return "Cotação salva neste lançamento. Use ↻ para buscar a oficial da data."
    case "error":
      return "Não foi possível buscar a cotação. Digite-a manualmente ou tente ↻."
  }
}

/**
 * Aceita "1.234,56", "1234,56" e "1234.56".
 * Em valores (`money`), "1.700" é lido como mil e setecentos; numa cotação, "6.061" é seis vírgula…
 */
function parseDecimal(text: string, money = false) {
  const s = text.trim()
  const thousandsOnly = money && /^\d{1,3}(\.\d{3})+$/.test(s)
  const normalized = s.includes(",") || thousandsOnly ? s.replace(/\./g, "").replace(",", ".") : s
  const n = Number(normalized)
  return Number.isFinite(n) ? n : NaN
}

export function TransactionDialog({
  open,
  onOpenChange,
  transaction,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Quando presente, o formulário entra em modo de edição. */
  transaction?: Transaction | null
  onSubmit: (input: TransactionInput) => Promise<void>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* key remonta o formulário com os valores certos a cada abertura */}
        {open && (
          <TransactionForm
            key={transaction?.id ?? "new"}
            transaction={transaction}
            onSubmit={onSubmit}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function TransactionForm({
  transaction,
  onSubmit,
  onDone,
}: {
  transaction?: Transaction | null
  onSubmit: (input: TransactionInput) => Promise<void>
  onDone: () => void
}) {
  const [type, setType] = useState<TransactionType>(transaction?.type ?? "despesa")
  const [category, setCategory] = useState<Category>(transaction?.category ?? CATEGORIES_BY_TYPE.despesa[0])
  const [description, setDescription] = useState(transaction?.description ?? "")
  const [amount, setAmount] = useState(
    transaction ? String(transaction.amount).replace(".", ",") : ""
  )
  const [date, setDate] = useState(transaction?.date ?? todayISO())
  const [currency, setCurrency] = useState<Currency>(transaction?.currency ?? DEFAULT_CURRENCY)
  const [rate, setRate] = useState(
    transaction?.exchange_rate ? String(transaction.exchange_rate).replace(".", ",") : ""
  )
  // Ao editar, a cotação salva fica congelada: só muda se o usuário alterar ou pedir nova busca.
  const [rateSource, setRateSource] = useState<RateSource>(
    transaction ? { kind: "saved" } : { kind: "loading" }
  )
  const [saving, setSaving] = useState(false)
  const latestRequest = useRef("")

  const categories = CATEGORIES_BY_TYPE[type]
  const amountValue = parseDecimal(amount, true)
  const rateValue = parseDecimal(rate)
  const other: Currency = currency === "EUR" ? "BRL" : "EUR"
  const converted =
    amountValue > 0 && rateValue > 0 ? convertAmount(amountValue, currency, other, rateValue) : null

  /** Busca a cotação do dia; ignora respostas antigas se o usuário trocar a data rápido. */
  const loadQuote = useCallback((forDate: string) => {
    latestRequest.current = forDate
    return fetchEurBrlRate(forDate)
      .then((q) => {
        if (latestRequest.current !== forDate) return
        setRate(String(q.rate).replace(".", ","))
        setRateSource({ kind: "auto", quoteDate: q.date, requested: forDate })
      })
      .catch(() => {
        if (latestRequest.current === forDate) setRateSource({ kind: "error" })
      })
  }, [])

  // Nova transação: já abre com a cotação de hoje preenchida.
  useEffect(() => {
    if (!transaction) loadQuote(todayISO())
  }, [transaction, loadQuote])

  function refreshRate(forDate = date) {
    if (!forDate) return
    setRateSource({ kind: "loading" })
    loadQuote(forDate)
  }

  function changeDate(next: string) {
    setDate(next)
    // Só atualiza sozinho se a cotação veio da busca automática (não mexe na digitada/salva).
    if (rateSource.kind === "auto" || rateSource.kind === "loading" || rateSource.kind === "error")
      refreshRate(next)
  }

  function changeType(next: TransactionType) {
    setType(next)
    if (!CATEGORIES_BY_TYPE[next].includes(category)) setCategory(CATEGORIES_BY_TYPE[next][0])
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!(amountValue > 0)) {
      toast.error("Informe um valor maior que zero.")
      return
    }
    if (!(rateValue > 0)) {
      toast.error("Informe a cotação do euro (quantos reais vale 1 €).")
      return
    }
    setSaving(true)
    try {
      await onSubmit({
        description: description.trim(),
        amount: Math.round(amountValue * 100) / 100,
        date,
        type,
        category,
        currency,
        exchange_rate: Math.round(rateValue * 1e6) / 1e6,
      })
      toast.success(transaction ? "Transação atualizada." : "Transação adicionada.")
      onDone()
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível salvar."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{transaction ? "Editar transação" : "Nova transação"}</DialogTitle>
        <DialogDescription>Preencha os dados da receita ou despesa.</DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Tipo">
        {(["despesa", "receita"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            onClick={() => changeType(t)}
            className={cn(
              "rounded-md py-1.5 text-sm font-medium transition-colors",
              type === t
                ? cn("bg-background shadow-sm", t === "receita" ? "text-income" : "text-expense")
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t === "receita" ? "Receita" : "Despesa"}
          </button>
        ))}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="description">Descrição</Label>
        <Input
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Ex.: Supermercado"
          maxLength={200}
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label>Moeda</Label>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Moeda">
            {CURRENCIES.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={currency === c.value}
                onClick={() => setCurrency(c.value)}
                className={cn(
                  "rounded-md py-1 text-sm font-medium transition-colors",
                  currency === c.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {c.symbol} {c.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="amount">Valor ({currency === "EUR" ? "€" : "R$"})</Label>
          <Input
            id="amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="date">Data</Label>
          <Input
            id="date"
            type="date"
            value={date}
            onChange={(e) => changeDate(e.target.value)}
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="rate">Cotação (1 € em R$)</Label>
          <div className="relative">
            <Input
              id="rate"
              inputMode="decimal"
              value={rate}
              onChange={(e) => {
                setRate(e.target.value)
                setRateSource({ kind: "manual" })
              }}
              placeholder="0,0000"
              className="pr-9"
              aria-describedby="rate-help"
              required
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
              title="Buscar cotação oficial desta data"
              aria-label="Buscar cotação oficial desta data"
              disabled={rateSource.kind === "loading"}
              onClick={() => refreshRate()}
            >
              <RefreshCwIcon className={cn(rateSource.kind === "loading" && "animate-spin")} />
            </Button>
          </div>
        </div>
      </div>

      <div id="rate-help" className="-mt-2 space-y-0.5 text-xs text-muted-foreground">
        <p className={cn(rateSource.kind === "error" && "text-destructive")}>
          {rateHelp(rateSource)}
        </p>
        {converted !== null && (
          <p>
            Equivale a <span className="font-medium text-foreground tabular-nums">{formatMoney(converted, other)}</span>
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <Label>Categoria</Label>
        <Select value={category} onValueChange={(v) => v && setCategory(v as Category)}>
          <SelectTrigger className="w-full" aria-label="Categoria">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2Icon className="animate-spin" />}
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
