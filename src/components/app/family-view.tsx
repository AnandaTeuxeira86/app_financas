"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  CheckIcon,
  CopyIcon,
  HistoryIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  UserMinusIcon,
} from "lucide-react"
import { useHousehold, type Member } from "@/components/app/household-provider"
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  describeChanges,
  describeSnapshot,
  formatDateTime,
  groupActivity,
  type ActivityItem,
  type LogEntry,
} from "@/lib/activity"
import { errorMessage } from "@/lib/errors"
import { createClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 300

export function FamilyView() {
  const { household, members, me, loading, error, nameOf, reload } = useHousehold()

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (error || !household) {
    return (
      <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
        {error ?? "Não foi possível carregar sua família."} Se o problema continuar, execute novamente o script
        supabase/schema.sql no Supabase.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Família</h1>
        <p className="text-sm text-muted-foreground">
          Todos os membros veem e editam as mesmas despesas. Cada alteração fica registrada no histórico.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <MembersCard householdId={household.id} householdName={household.name} members={members} me={me} onChange={reload} />
        <div className="space-y-6">
          <InviteCard code={household.invite_code} onChange={reload} />
          <JoinCard alone={members.length <= 1} onJoined={reload} />
        </div>
      </div>

      {/* key: ao trocar de família, o histórico recarrega do zero */}
      <HistoryCard key={household.id} nameOf={nameOf} />
    </div>
  )
}

// -----------------------------------------------------------------------------
// Membros
// -----------------------------------------------------------------------------

function MembersCard({
  householdId,
  householdName,
  members,
  me,
  onChange,
}: {
  householdId: string
  householdName: string
  members: Member[]
  me: string | null
  onChange: () => Promise<void>
}) {
  const [editing, setEditing] = useState<"familia" | "nome" | null>(null)
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState<Member | null>(null)
  const myName = members.find((m) => m.user_id === me)?.display_name ?? ""

  function startEdit(what: "familia" | "nome") {
    setEditing(what)
    setDraft(what === "familia" ? householdName : myName)
  }

  async function saveEdit() {
    const value = draft.trim()
    if (!value) return
    setSaving(true)
    const supabase = createClient()
    const { error } =
      editing === "familia"
        ? await supabase.from("households").update({ name: value.slice(0, 60) }).eq("id", householdId)
        : await supabase.from("household_members").update({ display_name: value.slice(0, 40) }).eq("user_id", me!)
    setSaving(false)
    if (error) {
      toast.error(errorMessage(error, "Não foi possível salvar."))
      return
    }
    setEditing(null)
    await onChange()
  }

  async function confirmRemove() {
    if (!removing) return
    const { error } = await createClient().rpc("remove_household_member", { member: removing.user_id })
    if (error) toast.error(errorMessage(error, "Não foi possível remover."))
    else toast.success(`${removing.display_name} saiu da família.`)
    setRemoving(null)
    await onChange()
  }

  return (
    <Card>
      <CardHeader>
        {editing === "familia" ? (
          <EditInline value={draft} onChange={setDraft} onSave={saveEdit} onCancel={() => setEditing(null)} saving={saving} label="Nome da família" max={60} />
        ) : (
          <div className="flex items-center gap-2">
            <CardTitle className="truncate">{householdName}</CardTitle>
            <Button variant="ghost" size="icon-xs" aria-label="Renomear família" onClick={() => startEdit("familia")}>
              <PencilIcon />
            </Button>
          </div>
        )}
        <CardDescription>
          {members.length === 1 ? "Só você por enquanto. Convide alguém com o código ao lado." : `${members.length} membros`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {members.map((m) => {
            const isMe = m.user_id === me
            return (
              <li key={m.user_id} className="flex items-center gap-3 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary uppercase">
                  {m.display_name.slice(0, 1)}
                </span>
                {isMe && editing === "nome" ? (
                  <EditInline value={draft} onChange={setDraft} onSave={saveEdit} onCancel={() => setEditing(null)} saving={saving} label="Seu nome" max={40} />
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {m.display_name} {isMe && <Badge variant="secondary">você</Badge>}
                      </p>
                      <p className="text-xs text-muted-foreground">Na família desde {formatDateTime(m.joined_at)}</p>
                    </div>
                    {isMe ? (
                      <Button variant="ghost" size="icon-sm" aria-label="Mudar seu nome" title="Mudar seu nome" onClick={() => startEdit("nome")}>
                        <PencilIcon />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remover ${m.display_name}`}
                        title="Remover da família"
                        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setRemoving(m)}
                      >
                        <UserMinusIcon />
                      </Button>
                    )}
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover {removing?.display_name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Essa pessoa deixa de ver as despesas da família e passa a ter uma conta só dela, vazia. As despesas que
              ela lançou continuam aqui.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmRemove}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

function EditInline({
  value,
  onChange,
  onSave,
  onCancel,
  saving,
  label,
  max,
}: {
  value: string
  onChange: (v: string) => void
  onSave: () => void
  onCancel: () => void
  saving: boolean
  label: string
  max: number
}) {
  return (
    <form
      className="flex flex-1 items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
    >
      <Input value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} maxLength={max} autoFocus className="h-8" />
      <Button type="submit" size="sm" disabled={saving || !value.trim()}>
        {saving ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
        Salvar
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
        Cancelar
      </Button>
    </form>
  )
}

// -----------------------------------------------------------------------------
// Convite e entrada
// -----------------------------------------------------------------------------

function InviteCard({ code, onChange }: { code: string; onChange: () => Promise<void> }) {
  const [copied, setCopied] = useState(false)
  const [regenerating, setRegenerating] = useState(false)

  async function copy() {
    const text = `Entre em ${window.location.origin}/familia e use o código ${code} para participar da nossa família no app Finanças.`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.info(`Código: ${code}`)
    }
  }

  async function regenerate() {
    setRegenerating(true)
    const { error } = await createClient().rpc("regenerate_invite_code")
    setRegenerating(false)
    if (error) {
      toast.error(errorMessage(error, "Não foi possível gerar outro código."))
      return
    }
    toast.success("Novo código gerado. O anterior não funciona mais.")
    await onChange()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Convidar alguém</CardTitle>
        <CardDescription>
          Quem usar este código entra na família e vê todas as despesas. Compartilhe só com quem você confia.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-lg border bg-muted px-4 py-2.5 text-center font-mono text-xl font-semibold tracking-[0.3em]">
            {code}
          </code>
          <Button variant="outline" onClick={copy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copiado" : "Copiar convite"}
          </Button>
        </div>
        <Button variant="ghost" size="sm" onClick={regenerate} disabled={regenerating} className="text-muted-foreground">
          <RefreshCwIcon className={cn(regenerating && "animate-spin")} />
          Gerar outro código
        </Button>
      </CardContent>
    </Card>
  )
}

function JoinCard({ alone, onJoined }: { alone: boolean; onJoined: () => Promise<void> }) {
  const [code, setCode] = useState(() =>
    typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("convite") ?? "").toUpperCase()
  )
  const [confirming, setConfirming] = useState(false)
  const [joining, setJoining] = useState(false)

  async function join() {
    setJoining(true)
    const { error } = await createClient().rpc("join_household", { code: code.trim() })
    setJoining(false)
    setConfirming(false)
    if (error) {
      toast.error(/inválido/i.test(error.message) ? "Código de convite inválido." : errorMessage(error, "Não foi possível entrar."))
      return
    }
    toast.success("Pronto! Agora vocês compartilham as despesas.")
    setCode("")
    await onJoined()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Entrar em outra família</CardTitle>
        <CardDescription>Recebeu um código de convite? Digite aqui.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (code.trim().length >= 6) setConfirming(true)
          }}
        >
          <div className="grid flex-1 gap-1.5">
            <Label htmlFor="invite-code" className="sr-only">
              Código de convite
            </Label>
            <Input
              id="invite-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Ex.: 3F9A1C2B"
              maxLength={12}
              className="font-mono tracking-widest uppercase"
              autoComplete="off"
            />
          </div>
          <Button type="submit" disabled={code.trim().length < 6}>
            <PlusIcon /> Entrar
          </Button>
        </form>
      </CardContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Entrar nesta família?</AlertDialogTitle>
            <AlertDialogDescription>
              {alone
                ? "As despesas que você já lançou vão junto para a nova família, e os membros dela passam a vê-las."
                : "Você sai da família atual. As despesas dela continuam com os outros membros e você deixa de vê-las."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={join} disabled={joining}>
              {joining && <Loader2Icon className="animate-spin" />}
              Entrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

// -----------------------------------------------------------------------------
// Histórico
// -----------------------------------------------------------------------------

function HistoryCard({ nameOf }: { nameOf: (id: string | null) => string }) {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadPage = useCallback(
    async (offset: number) => {
      const { data, error } = await createClient()
        .from("transaction_log")
        .select("id, transaction_id, action, user_id, description, changes, created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1)
      if (error) {
        setError(errorMessage(error, "Não foi possível carregar o histórico."))
      } else {
        const page = (data ?? []) as LogEntry[]
        setEntries((prev) => (offset === 0 ? page : [...prev, ...page]))
        setHasMore(page.length === PAGE_SIZE)
        setError(null)
      }
      setLoading(false)
    },
    []
  )

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) loadPage(0)
    })
    return () => {
      active = false
    }
  }, [loadPage])

  const items = useMemo(() => groupActivity(entries), [entries])

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <HistoryIcon className="size-4 text-muted-foreground" /> Histórico
          </CardTitle>
          <CardDescription>Quem criou, editou ou excluiu cada despesa, do mais recente ao mais antigo.</CardDescription>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Atualizar histórico" onClick={() => loadPage(0)}>
          <RefreshCwIcon />
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhuma alteração registrada ainda. A partir de agora, tudo o que for criado, editado ou excluído aparece aqui.
          </p>
        ) : (
          <>
            <ol className="divide-y">
              {items.map((item) => (
                <ActivityRow key={item.kind === "single" ? item.entry.id : item.entries[0].id} item={item} nameOf={nameOf} />
              ))}
            </ol>
            {hasMore && (
              <div className="pt-3 text-center">
                <Button variant="outline" size="sm" onClick={() => loadPage(entries.length)}>
                  Carregar mais
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

const ACTION_STYLE = {
  criou: { icon: PlusIcon, tone: "bg-income-soft text-income", verb: "adicionou" },
  editou: { icon: PencilIcon, tone: "bg-primary/10 text-primary", verb: "editou" },
  excluiu: { icon: Trash2Icon, tone: "bg-destructive/10 text-destructive", verb: "excluiu" },
} as const

function ActivityRow({ item, nameOf }: { item: ActivityItem; nameOf: (id: string | null) => string }) {
  const [open, setOpen] = useState(false)

  if (item.kind === "batch") {
    const { icon: Icon, tone } = ACTION_STYLE.criou
    return (
      <li className="flex gap-3 py-3">
        <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full", tone)}>
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p>
            <span className="font-medium">{nameOf(item.user_id)}</span> adicionou{" "}
            <span className="font-medium">{item.entries.length} despesas</span> de uma vez (importação)
          </p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(item.created_at)} ·{" "}
            <button type="button" className="underline-offset-2 hover:underline" onClick={() => setOpen((o) => !o)}>
              {open ? "ocultar" : "ver quais"}
            </button>
          </p>
          {open && (
            <ul className="mt-2 max-h-64 space-y-0.5 overflow-auto rounded-md bg-muted/50 p-2 text-xs">
              {item.entries.map((e) => (
                <li key={e.id} className="flex justify-between gap-3">
                  <span className="truncate">{e.description}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{describeSnapshot(e.changes)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </li>
    )
  }

  const { entry } = item
  const { icon: Icon, tone, verb } = ACTION_STYLE[entry.action]
  const changes = entry.action === "editou" ? describeChanges(entry.changes) : []

  return (
    <li className="flex gap-3 py-3">
      <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full", tone)}>
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="break-words">
          <span className="font-medium">{nameOf(entry.user_id)}</span> {verb}{" "}
          <span className="font-medium">“{entry.description}”</span>
        </p>
        {entry.action === "editou" ? (
          <ul className="mt-0.5 text-xs text-muted-foreground">
            {changes.map((c) => (
              <li key={c.label}>
                {c.label}: <span className="line-through">{c.before}</span> → <span className="text-foreground">{c.after}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground tabular-nums">{describeSnapshot(entry.changes)}</p>
        )}
        <p className="text-xs text-muted-foreground">{formatDateTime(entry.created_at)}</p>
      </div>
    </li>
  )
}
