import type { Metadata } from "next"
import { Logo } from "@/components/app/logo"
import { ResetPasswordForm } from "@/components/app/password-reset"
import { SetupNotice } from "@/components/app/setup-notice"
import { isSupabaseConfigured } from "@/lib/supabase/env"

export const metadata: Metadata = { title: "Nova senha" }

export default function ResetPasswordPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 bg-muted/40 px-4 py-12">
      <Logo />
      {isSupabaseConfigured ? <ResetPasswordForm /> : <SetupNotice />}
    </main>
  )
}
