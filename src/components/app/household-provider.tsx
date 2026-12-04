"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { errorMessage } from "@/lib/errors"

export interface Household {
  id: string
  name: string
  invite_code: string
}

export interface Member {
  user_id: string
  display_name: string
  joined_at: string
}

interface HouseholdContextValue {
  household: Household | null
  members: Member[]
  /** Id do usuário logado. */
  me: string | null
  loading: boolean
  error: string | null
  /** Nome de quem fez algo ("Ananda"); "Ex-membro" se a pessoa saiu da família. */
  nameOf: (userId: string | null | undefined) => string
  reload: () => Promise<void>
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null)

/** Carrega a família do usuário logado uma única vez para todas as telas do app. */
export function HouseholdProvider({ children }: { children: React.ReactNode }) {
  const [household, setHousehold] = useState<Household | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [me, setMe] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const supabase = createClient()
    try {
      const { data: auth } = await supabase.auth.getUser()
      setMe(auth.user?.id ?? null)
      if (!auth.user) return

      // Garante a família (contas criadas antes desta funcionalidade, por exemplo).
      const ensured = await supabase.rpc("ensure_my_household")
      if (ensured.error) throw ensured.error

      const [h, m] = await Promise.all([
        supabase.from("households").select("id, name, invite_code").single(),
        supabase.from("household_members").select("user_id, display_name, joined_at").order("joined_at"),
      ])
      if (h.error) throw h.error
      if (m.error) throw m.error
      setHousehold(h.data as Household)
      setMembers((m.data ?? []) as Member[])
      setError(null)
    } catch (err) {
      setError(errorMessage(err, "Não foi possível carregar sua família."))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) reload()
    })
    return () => {
      active = false
    }
  }, [reload])

  const value = useMemo<HouseholdContextValue>(() => {
    const names = new Map(members.map((m) => [m.user_id, m.display_name]))
    return {
      household,
      members,
      me,
      loading,
      error,
      nameOf: (userId) => (userId ? (names.get(userId) ?? "Ex-membro") : "—"),
      reload,
    }
  }, [household, members, me, loading, error, reload])

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>
}

export function useHousehold() {
  const ctx = useContext(HouseholdContext)
  if (!ctx) throw new Error("useHousehold precisa estar dentro de <HouseholdProvider>")
  return ctx
}
