import type { Metadata } from "next"
import { Logo } from "@/components/app/logo"
import { ForgotPasswordForm } from "@/components/app/password-reset"
import { SetupNotice } from "@/components/app/setup-notice"
import { isSupabaseConfigured } from "@/lib/supabase/env"

export const metadata: Metadata = { title: "Esqueci minha senha" }

export default function ForgotPasswordPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 bg-muted/40 px-4 py-12">
      <Logo />
      {isSupabaseConfigured ? <ForgotPasswordForm /> : <SetupNotice />}
    </main>
  )
}
