"use client"

import { useState } from "react"
import { toast } from "sonner"
import { PencilIcon, Trash2Icon } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useDisplayCurrency } from "@/hooks/use-display-currency"
import { convertAmount, formatMoney } from "@/lib/currency"
import { formatDate, type Transaction } from "@/lib/finance"
import { cn } from "@/lib/utils"
import { errorMessage } from "@/lib/errors"

/** Valor original do lançamento e, se for de outra moeda, o equivalente na moeda de exibição. */
function Amount({ t }: { t: Transaction }) {
  const { currency: display, format } = useDisplayCurrency()
  const income = t.type === "receita"
  const foreign = t.currency !== display
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span className={cn("font-medium tabular-nums", income ? "text-income" : "text-expense")}>
        {income ? "+ " : "− "}
        {formatMoney(t.amount, t.currency)}
      </span>
      {foreign && t.exchange_rate && (
        <span
          className="text-xs text-muted-foreground tabular-nums"
          title={`Cotação usada: 1 € = ${formatMoney(t.exchange_rate, "BRL")}`}
        >
          ≈ {format(convertAmount(t.amount, t.currency, display, t.exchange_rate))}
        </span>
      )}
    </span>
  )
}

function RowActions({
  t,
  onEdit,
  onDelete,
}: {
  t: Transaction
  onEdit?: (t: Transaction) => void
  onDelete?: (t: Transaction) => void
}) {
  if (!onEdit && !onDelete) return null
  return (
    <div className="flex shrink-0 items-center justify-end gap-0.5">
      {onEdit && (
        <Button
          variant="ghost"
          size="icon-sm"
          title="Editar"
          aria-label={`Editar ${t.description}`}
          className="text-muted-foreground hover:text-primary"
          onClick={() => onEdit(t)}
        >
          <PencilIcon />
        </Button>
      )}
      {onDelete && (
        <Button
          variant="ghost"
          size="icon-sm"
          title="Excluir"
          aria-label={`Excluir ${t.description}`}
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          onClick={() => onDelete(t)}
        >
          <Trash2Icon />
        </Button>
      )}
    </div>
  )
}

export function TransactionList({
  transactions,
  loading,
  onEdit,
  onDelete,
  emptyMessage = "Nenhuma transação encontrada.",
  compact = false,
}: {
  transactions: Transaction[]
  loading: boolean
  onEdit?: (t: Transaction) => void
  onDelete?: (id: string) => Promise<void>
  emptyMessage?: string
  /** Sempre usa o layout de lista (para espaços estreitos, como o dashboard). */
  compact?: boolean
}) {
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null)

  async function confirmDelete() {
    if (!pendingDelete || !onDelete) return
    try {
      await onDelete(pendingDelete.id)
      toast.success("Transação excluída.")
    } catch (err) {
      toast.error(errorMessage(err, "Não foi possível excluir."))
    }
    setPendingDelete(null)
  }

  const askDelete = onDelete ? setPendingDelete : undefined

  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    )
  }

  if (transactions.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{emptyMessage}</p>
  }

  return (
    <>
      {/* Desktop: tabela */}
      <div className={compact ? "hidden" : "hidden md:block"}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Descrição</TableHead>
              <TableHead>Categoria</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead className="w-20 text-right">
                <span className="sr-only">Ações</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="text-muted-foreground tabular-nums">{formatDate(t.date)}</TableCell>
                <TableCell className="max-w-xs truncate font-medium">{t.description}</TableCell>
                <TableCell>
                  <Badge variant="secondary">{t.category}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Amount t={t} />
                </TableCell>
                <TableCell>
                  <RowActions t={t} onEdit={onEdit} onDelete={askDelete} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: lista */}
      <ul className={cn("divide-y", !compact && "md:hidden")}>
        {transactions.map((t) => (
          <li key={t.id} className="flex items-center gap-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{t.description}</p>
              <p className="text-xs text-muted-foreground">
                {formatDate(t.date)} · {t.category}
              </p>
            </div>
            <Amount t={t} />
            <RowActions t={t} onEdit={onEdit} onDelete={askDelete} />
          </li>
        ))}
      </ul>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir transação?</AlertDialogTitle>
            <AlertDialogDescription>
              “{pendingDelete?.description}” será removida permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDelete}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
