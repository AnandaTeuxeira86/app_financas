-- Execute este script no SQL Editor do seu projeto Supabase.

create table if not exists public.transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 200),
  amount      numeric(12, 2) not null check (amount > 0),
  date        date not null,
  type        text not null default 'despesa' check (type in ('receita', 'despesa')),
  category    text not null,
  created_at  timestamptz not null default now()
);

-- Categorias aceitas. Recriada a cada execução, para que mudanças na lista
-- (ex.: Moradia → Aluguel, Alimentação → Restaurante, novas categorias) valham também em bancos existentes.
alter table public.transactions drop constraint if exists transactions_category_check;
update public.transactions set category = 'Aluguel' where category = 'Moradia';
update public.transactions set category = 'Restaurante' where category = 'Alimentação';
-- Salário e Freelance (de quando o app tinha receitas) deixaram de existir:
-- as receitas antigas de teste com essas categorias são apagadas.
delete from public.transactions where category in ('Salário', 'Freelance');
alter table public.transactions add constraint transactions_category_check
  check (category in (
    'Supermercado', 'Restaurante', 'Transporte', 'Carro', 'Aluguel', 'Diarista', 'Vestuário',
    'Lazer', 'Esporte', 'Saúde', 'Educação', 'Compras', 'Seguros', 'Transf. Bancária', 'Outros'));

-- Moeda da transação e cotação congelada no lançamento (quantos reais valia 1 euro).
-- "add column if not exists" permite rodar este script de novo num banco já existente.
alter table public.transactions
  add column if not exists currency text not null default 'EUR'
    check (currency in ('EUR', 'BRL')),
  add column if not exists exchange_rate numeric(12, 6)
    check (exchange_rate > 0);

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

-- Row Level Security: cada usuário só enxerga e altera as próprias transações.
alter table public.transactions enable row level security;

drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own" on public.transactions
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own" on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own" on public.transactions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Permissão de acesso à tabela para usuários logados (as políticas acima
-- continuam limitando cada um às próprias linhas). Visitantes anônimos não têm acesso.
grant select, insert, update, delete on public.transactions to authenticated;

-- O app passou a registrar só despesas: novas linhas nascem como 'despesa'.
alter table public.transactions alter column type set default 'despesa';
