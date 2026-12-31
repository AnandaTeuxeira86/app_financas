"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { KeyRoundIcon, Loader2Icon, MailCheckIcon } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"
import { translate } from "./auth-form"

/** Para onde o link do e-mail de redefinição leva. Precisa estar nas Redirect URLs do Supabase. */
const resetRedirect = () => `${window.location.origin}/redefinir-senha`

/** Tela "Esqueci minha senha": envia o link de redefinição para o e-mail. */
export function ForgotPasswordForm() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function send(email: string) {
    setError(null)
    setLoading(true)
    const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: resetRedirect() })
    setLoading(false)
    if (error) {
      setError(translate(error.message))
      return false
    }
    return true
  }

  if (sentTo) {
    return (
      <Card className="w-full max-w-sm text-center">
        <CardHeader className="items-center">
          <span className="mx-auto mb-2 flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MailCheckIcon className="size-7" />
          </span>
          <CardTitle className="text-xl">Confira seu e-mail</CardTitle>
          <CardDescription className="text-pretty">
            Se houver uma conta com <span className="font-medium break-all text-foreground">{sentTo}</span>, você
            vai receber um link para criar uma nova senha.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 rounded-lg bg-muted/60 p-4 text-left text-sm text-muted-foreground">
            <li>• O e-mail pode levar alguns minutos para chegar.</li>
            <li>
              • Não encontrou? Olhe também as pastas <strong>Spam</strong> ou <strong>Promoções</strong>.
            </li>
            <li>
              • Abra o link <strong>neste mesmo navegador</strong> em que você pediu a redefinição.
            </li>
          </ul>
          {error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6 flex-col gap-3">
          <Button
            variant="outline"
            className="h-10 w-full"
            disabled={loading}
            onClick={async () => {
              if (await send(sentTo)) toast.success("E-mail reenviado! Confira sua caixa de entrada.")
            }}
          >
            {loading && <Loader2Icon className="animate-spin" />}
            Reenviar e-mail
          </Button>
          <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
            Voltar para o login
          </Link>
        </CardFooter>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">Esqueci minha senha</CardTitle>
        <CardDescription>Informe seu e-mail e enviaremos um link para você criar uma nova senha.</CardDescription>
      </CardHeader>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const email = String(new FormData(e.currentTarget).get("email")).trim()
          if (await send(email)) setSentTo(email)
        }}
      >
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6 flex-col gap-3">
          <Button type="submit" className="h-10 w-full" disabled={loading}>
            {loading && <Loader2Icon className="animate-spin" />}
            Enviar link
          </Button>
          <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
            Voltar para o login
          </Link>
        </CardFooter>
      </form>
    </Card>
  )
}

/** Tela aberta pelo link do e-mail: define a nova senha. */
export function ResetPasswordForm() {
  const router = useRouter()
  const [status, setStatus] = useState<"checking" | "ready" | "invalid">("checking")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // O link do e-mail traz um código que o Supabase troca por uma sessão temporária ao abrir a página.
  useEffect(() => {
    const supabase = createClient()
    let active = true
    const { data } = supabase.auth.onAuthStateChange((event: string) => {
      if (active && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN")) setStatus("ready")
    })
    supabase.auth.getSession().then(({ data: { session } }: { data: { session: unknown } }) => {
      if (!active) return
      setStatus(session ? "ready" : "invalid")
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const password = String(form.get("password"))
    if (password !== String(form.get("confirm"))) {
      setError("As senhas não coincidem.")
      return
    }
    setError(null)
    setLoading(true)
    const { error } = await createClient().auth.updateUser({ password })
    setLoading(false)
    if (error) return setError(translate(error.message))
    toast.success("Senha alterada com sucesso!")
    router.replace("/dashboard")
    router.refresh()
  }

  if (status === "checking") {
    return (
      <Card className="w-full max-w-sm items-center py-10">
        <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
      </Card>
    )
  }

  if (status === "invalid") {
    return (
      <Card className="w-full max-w-sm text-center">
        <CardHeader>
          <CardTitle className="text-xl">Link inválido ou expirado</CardTitle>
          <CardDescription className="text-pretty">
            O link de redefinição só funciona uma vez, por pouco tempo e no mesmo navegador em que você pediu.
            Peça um novo para continuar.
          </CardDescription>
        </CardHeader>
        <CardFooter className="mt-2 flex-col gap-3">
          <Link href="/esqueci-senha" className={cn(buttonVariants(), "h-10 w-full")}>
            Pedir novo link
          </Link>
          <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
            Voltar para o login
          </Link>
        </CardFooter>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <span className="mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <KeyRoundIcon className="size-6" />
        </span>
        <CardTitle className="text-xl">Criar nova senha</CardTitle>
        <CardDescription>Escolha uma senha com pelo menos 6 caracteres.</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit}>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="password">Nova senha</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={6} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm">Confirmar nova senha</Label>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={6} required />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6">
          <Button type="submit" className="h-10 w-full" disabled={loading}>
            {loading && <Loader2Icon className="animate-spin" />}
            Salvar nova senha
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
