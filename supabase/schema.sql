-- Execute este script no SQL Editor do seu projeto Supabase.
-- Ele pode ser executado de novo a qualquer momento: só cria/ajusta o que faltar.

-- =============================================================================
-- Despesas
-- =============================================================================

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
    'Supermercado', 'Restaurante', 'Transporte', 'Carro', 'Aluguel', 'Diarista', 'Vestuário', 'Beleza',
    'Lazer', 'Esporte', 'Saúde', 'Educação', 'Compras', 'Seguros', 'Telefone/Net', 'Transf. Bancária', 'Outros'));

-- Estabelecimentos com categoria definida por você: corrige também as despesas já cadastradas.
-- Compara a descrição sem espaços/pontuação ("MEO SA" → "MEOSA"), como a importação faz.
update public.transactions t set category = r.category
from (values
  ('MEOSA', 'Telefone/Net'),
  ('ESPACOBRASILCABEL', 'Beleza'),
  ('NORMALAS', 'Compras'),
  ('TIGERSALDANHA', 'Compras'),
  ('MAFONTESPEREIRA', 'Supermercado')
) as r(keyword, category)
where upper(regexp_replace(t.description, '[^A-Za-z0-9]', '', 'g')) like '%' || r.keyword || '%'
  and t.category <> r.category;

-- Moeda da transação e cotação congelada no lançamento (quantos reais valia 1 euro).
alter table public.transactions
  add column if not exists currency text not null default 'EUR'
    check (currency in ('EUR', 'BRL')),
  add column if not exists exchange_rate numeric(12, 6)
    check (exchange_rate > 0);

-- O app registra só despesas: novas linhas nascem como 'despesa'.
alter table public.transactions alter column type set default 'despesa';

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

-- =============================================================================
-- Família: as despesas pertencem a uma família, e todos os membros veem e editam tudo.
-- Cada usuário está em exatamente uma família (no cadastro, ganha uma só dele).
-- =============================================================================

create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Minha família' check (char_length(name) between 1 and 60),
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  created_at  timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null unique references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);

/** Família do usuário logado (usada nas regras de segurança). */
create or replace function public.my_household_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

/** Nome inicial de um membro: a parte do e-mail antes do "@". */
create or replace function public.default_display_name(uid uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select left(coalesce(nullif(split_part(email, '@', 1), ''), 'Eu'), 40) from auth.users where id = uid
$$;

/** Garante que o usuário tenha uma família (cria uma só dele, se ainda não tiver). */
create or replace function public.create_household_for(uid uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  hid uuid;
begin
  select household_id into hid from public.household_members where user_id = uid;
  if hid is not null then
    return hid;
  end if;
  insert into public.households default values returning id into hid;
  insert into public.household_members (household_id, user_id, display_name)
    values (hid, uid, coalesce(public.default_display_name(uid), 'Eu'));
  return hid;
end
$$;

-- Novo cadastro → família própria, automaticamente.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.create_household_for(new.id);
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Usuários que já existiam ganham sua família, e as despesas deles vão para ela.
select public.create_household_for(id) from auth.users;

alter table public.transactions
  add column if not exists household_id uuid references public.households (id) on delete cascade,
  add column if not exists updated_by uuid references auth.users (id) on delete set null,
  add column if not exists updated_at timestamptz;

update public.transactions t
  set household_id = m.household_id
  from public.household_members m
  where t.household_id is null and m.user_id = t.user_id;

alter table public.transactions alter column household_id set default public.my_household_id();
alter table public.transactions alter column household_id set not null;

create index if not exists transactions_household_date_idx
  on public.transactions (household_id, date desc);

-- =============================================================================
-- Ações da família (chamadas pelo app)
-- =============================================================================

/** Rede de segurança: garante a família de quem está logado. */
create or replace function public.ensure_my_household() returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
  return public.create_household_for(auth.uid());
end
$$;

/**
 * Entra na família dona do código. Se a família anterior era só sua,
 * as despesas (e o histórico) dela vão junto e ela deixa de existir.
 */
create or replace function public.join_household(code text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  target uuid;
  previous uuid;
  others int;
begin
  if uid is null then
    raise exception 'Não autenticado';
  end if;
  select id into target from public.households where invite_code = upper(trim(code));
  if target is null then
    raise exception 'Código de convite inválido';
  end if;

  select household_id into previous from public.household_members where user_id = uid;
  if previous = target then
    return target;
  end if;

  if previous is not null then
    select count(*) into others
      from public.household_members where household_id = previous and user_id <> uid;
    delete from public.household_members where user_id = uid;
    if others = 0 then
      perform set_config('app.moving_household', 'on', true);
      update public.transactions set household_id = target where household_id = previous;
      update public.transaction_log set household_id = target where household_id = previous;
      perform set_config('app.moving_household', 'off', true);
      delete from public.households where id = previous;
    end if;
  end if;

  insert into public.household_members (household_id, user_id, display_name)
    values (target, uid, coalesce(public.default_display_name(uid), 'Eu'));
  return target;
end
$$;

/** Gera um novo código de convite (o antigo deixa de funcionar). */
create or replace function public.regenerate_invite_code() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  hid uuid := public.my_household_id();
  code text;
begin
  if hid is null then
    raise exception 'Sem família';
  end if;
  update public.households
    set invite_code = upper(substr(md5(gen_random_uuid()::text), 1, 8))
    where id = hid
    returning invite_code into code;
  return code;
end
$$;

/** Remove outro membro da família; ele passa a ter uma família só dele (vazia). */
create or replace function public.remove_household_member(member uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  hid uuid := public.my_household_id();
begin
  if hid is null or member = auth.uid() then
    raise exception 'Operação não permitida';
  end if;
  delete from public.household_members where household_id = hid and user_id = member;
  if found then
    perform public.create_household_for(member);
  end if;
end
$$;

-- =============================================================================
-- Histórico: quem criou, editou ou excluiu cada despesa (gravado pelo próprio banco).
-- =============================================================================

create table if not exists public.transaction_log (
  id             bigint generated always as identity primary key,
  household_id   uuid not null references public.households (id) on delete cascade,
  transaction_id uuid not null,
  action         text not null check (action in ('criou', 'editou', 'excluiu')),
  user_id        uuid references auth.users (id) on delete set null,
  description    text not null,
  -- criou/excluiu: dados da despesa; editou: { campo: [antes, depois] }
  changes        jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);

create index if not exists transaction_log_household_idx
  on public.transaction_log (household_id, created_at desc);

-- Carimbo de autoria em cada despesa (não dá para forjar pelo app).
create or replace function public.transactions_stamp() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_setting('app.moving_household', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.user_id := coalesce(auth.uid(), new.user_id);
    new.household_id := coalesce(new.household_id, public.my_household_id());
  else
    new.user_id := old.user_id;            -- quem criou nunca muda
    new.household_id := old.household_id;  -- despesa não troca de família pelo app
    -- Só a cotação que estava vazia foi preenchida pelo app: não conta como edição de alguém.
    if old.exchange_rate is null
       and to_jsonb(new) - array['exchange_rate', 'updated_at', 'updated_by']
         = to_jsonb(old) - array['exchange_rate', 'updated_at', 'updated_by'] then
      return new;
    end if;
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end
$$;

drop trigger if exists transactions_stamp on public.transactions;
create trigger transactions_stamp
  before insert or update on public.transactions
  for each row execute function public.transactions_stamp();

create or replace function public.transactions_log() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  before_row jsonb;
  after_row jsonb;
  diff jsonb := '{}'::jsonb;
  k text;
begin
  if current_setting('app.moving_household', true) = 'on' then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    insert into public.transaction_log (household_id, transaction_id, action, user_id, description, changes)
    values (new.household_id, new.id, 'criou', auth.uid(), new.description,
      jsonb_build_object('amount', new.amount, 'currency', new.currency, 'date', new.date, 'category', new.category));
    return new;
  end if;

  if tg_op = 'DELETE' then
    insert into public.transaction_log (household_id, transaction_id, action, user_id, description, changes)
    values (old.household_id, old.id, 'excluiu', auth.uid(), old.description,
      jsonb_build_object('amount', old.amount, 'currency', old.currency, 'date', old.date, 'category', old.category));
    return old;
  end if;

  before_row := to_jsonb(old) - array['updated_at', 'updated_by', 'created_at'];
  after_row := to_jsonb(new) - array['updated_at', 'updated_by', 'created_at'];
  for k in select jsonb_object_keys(after_row) loop
    if before_row -> k is distinct from after_row -> k then
      diff := diff || jsonb_build_object(k, jsonb_build_array(before_row -> k, after_row -> k));
    end if;
  end loop;

  -- Nada mudou, ou só a cotação que o app preencheu sozinho (estava vazia): não é edição de ninguém.
  if diff = '{}'::jsonb or (diff - 'exchange_rate' = '{}'::jsonb and old.exchange_rate is null) then
    return new;
  end if;

  insert into public.transaction_log (household_id, transaction_id, action, user_id, description, changes)
  values (new.household_id, new.id, 'editou', auth.uid(), new.description, diff);
  return new;
end
$$;

drop trigger if exists transactions_log on public.transactions;
create trigger transactions_log
  after insert or update or delete on public.transactions
  for each row execute function public.transactions_log();

-- =============================================================================
-- Row Level Security: cada pessoa vê e altera só o que é da própria família.
-- =============================================================================

alter table public.transactions enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.transaction_log enable row level security;

-- Regras antigas ("só as minhas") saem; entram as da família.
drop policy if exists "transactions_select_own" on public.transactions;
drop policy if exists "transactions_insert_own" on public.transactions;
drop policy if exists "transactions_update_own" on public.transactions;
drop policy if exists "transactions_delete_own" on public.transactions;

drop policy if exists "transactions_select_household" on public.transactions;
create policy "transactions_select_household" on public.transactions
  for select to authenticated using (household_id = (select public.my_household_id()));

drop policy if exists "transactions_insert_household" on public.transactions;
create policy "transactions_insert_household" on public.transactions
  for insert to authenticated
  with check (household_id = (select public.my_household_id()) and user_id = (select auth.uid()));

drop policy if exists "transactions_update_household" on public.transactions;
create policy "transactions_update_household" on public.transactions
  for update to authenticated
  using (household_id = (select public.my_household_id()))
  with check (household_id = (select public.my_household_id()));

drop policy if exists "transactions_delete_household" on public.transactions;
create policy "transactions_delete_household" on public.transactions
  for delete to authenticated using (household_id = (select public.my_household_id()));

drop policy if exists "households_select_own" on public.households;
create policy "households_select_own" on public.households
  for select to authenticated using (id = (select public.my_household_id()));

drop policy if exists "households_update_own" on public.households;
create policy "households_update_own" on public.households
  for update to authenticated
  using (id = (select public.my_household_id()))
  with check (id = (select public.my_household_id()));

drop policy if exists "members_select_household" on public.household_members;
create policy "members_select_household" on public.household_members
  for select to authenticated using (household_id = (select public.my_household_id()));

drop policy if exists "members_update_self" on public.household_members;
create policy "members_update_self" on public.household_members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "log_select_household" on public.transaction_log;
create policy "log_select_household" on public.transaction_log
  for select to authenticated using (household_id = (select public.my_household_id()));

-- =============================================================================
-- Permissões. Visitantes anônimos não têm acesso a nada; as regras acima limitam o resto.
-- =============================================================================

revoke all on public.households, public.household_members, public.transaction_log from anon, authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select on public.households to authenticated;
grant update (name) on public.households to authenticated;               -- renomear a família
grant select on public.household_members to authenticated;
grant update (display_name) on public.household_members to authenticated; -- mudar o próprio nome
grant select on public.transaction_log to authenticated;                  -- o histórico só é lido pelo app

revoke all on function public.my_household_id() from public, anon;
revoke all on function public.default_display_name(uuid) from public, anon, authenticated;
revoke all on function public.create_household_for(uuid) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.ensure_my_household() from public, anon;
revoke all on function public.join_household(text) from public, anon;
revoke all on function public.regenerate_invite_code() from public, anon;
revoke all on function public.remove_household_member(uuid) from public, anon;
grant execute on function public.my_household_id() to authenticated;
grant execute on function public.ensure_my_household() to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.regenerate_invite_code() to authenticated;
grant execute on function public.remove_household_member(uuid) to authenticated;
