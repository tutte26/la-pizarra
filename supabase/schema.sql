-- =====================================================================
-- La Pizarra — base de datos (Supabase / PostgreSQL)
-- Pega TODO este archivo en Supabase → SQL Editor → New query → Run.
-- Se puede volver a ejecutar sin perder datos.
-- =====================================================================

-- ---------- Tablas ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text,
  role text not null default 'pending' check (role in ('admin', 'scorer', 'pending', 'disabled')),
  created_at timestamptz not null default now()
);

create table if not exists public.access (
  user_id uuid not null references public.profiles (id) on delete cascade,
  champ_id text not null,
  cat_id text not null,
  primary key (user_id, champ_id, cat_id)
);

create table if not exists public.champs (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.teams (
  id text primary key,
  champ_id text not null,
  cat_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.players (
  id text primary key,
  team_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.games (
  id text primary key,
  champ_id text not null,
  cat_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create index if not exists teams_champ_idx on public.teams (champ_id, cat_id);
create index if not exists players_team_idx on public.players (team_id);
create index if not exists games_champ_idx on public.games (champ_id, cat_id);

-- Los datos de cada fila deben coincidir con sus columnas (así nadie mete un juego en otro campeonato)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'games_data_match') then
    alter table public.games add constraint games_data_match check (data ->> 'champ' = champ_id and data ->> 'cat' = cat_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'teams_data_match') then
    alter table public.teams add constraint teams_data_match check (data ->> 'champ' = champ_id and data ->> 'cat' = cat_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'players_data_match') then
    alter table public.players add constraint players_data_match check (data ->> 'team' = team_id);
  end if;
end $$;

-- Fecha de la última modificación (útil para revisar y para respaldos)
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists champs_touch on public.champs;
create trigger champs_touch before update on public.champs for each row execute function public.touch_updated_at();
drop trigger if exists teams_touch on public.teams;
create trigger teams_touch before update on public.teams for each row execute function public.touch_updated_at();
drop trigger if exists players_touch on public.players;
create trigger players_touch before update on public.players for each row execute function public.touch_updated_at();
drop trigger if exists games_touch on public.games;
create trigger games_touch before update on public.games for each row execute function public.touch_updated_at();

-- ---------- Quién puede hacer qué ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.can_score(c text, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.profiles p
    join public.access a on a.user_id = p.id
    where p.id = auth.uid() and p.role = 'scorer' and a.champ_id = c and a.cat_id = k
  );
$$;

-- Cada cuenta nueva crea su perfil. La PRIMERA cuenta queda como administrador;
-- las demás quedan "sin acceso" hasta que el administrador les asigne campeonatos.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles where role = 'admin') then 'pending' else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Seguridad por filas ----------
alter table public.profiles enable row level security;
alter table public.access enable row level security;
alter table public.champs enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.games enable row level security;

-- Perfiles: cada quien ve el suyo; el administrador ve y cambia todos.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete using (public.is_admin());

-- Permisos de anotación: cada quien ve los suyos; solo el administrador los cambia.
drop policy if exists access_select on public.access;
create policy access_select on public.access for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists access_write on public.access;
create policy access_write on public.access for all using (public.is_admin()) with check (public.is_admin());

-- Campeonatos y equipos: los ve cualquiera (página pública); los cambia el administrador.
drop policy if exists champs_select on public.champs;
create policy champs_select on public.champs for select using (true);
drop policy if exists champs_write on public.champs;
create policy champs_write on public.champs for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select using (true);
drop policy if exists teams_write on public.teams;
create policy teams_write on public.teams for all using (public.is_admin()) with check (public.is_admin());

-- Peloteros: los ve cualquiera; los agregan el administrador y los anotadores de esa categoría
-- (por ejemplo, un relevista que no estaba en el roster). Borrar, solo el administrador.
drop policy if exists players_select on public.players;
create policy players_select on public.players for select using (true);
drop policy if exists players_insert on public.players;
create policy players_insert on public.players for insert with check (
  public.is_admin() or exists (select 1 from public.teams t where t.id = team_id and public.can_score(t.champ_id, t.cat_id))
);
drop policy if exists players_update on public.players;
create policy players_update on public.players for update using (
  public.is_admin() or exists (select 1 from public.teams t where t.id = team_id and public.can_score(t.champ_id, t.cat_id))
) with check (
  public.is_admin() or exists (select 1 from public.teams t where t.id = team_id and public.can_score(t.champ_id, t.cat_id))
);
drop policy if exists players_delete on public.players;
create policy players_delete on public.players for delete using (public.is_admin());

-- Juegos: los ve cualquiera; los anota quien tenga permiso en ese campeonato y categoría.
drop policy if exists games_select on public.games;
create policy games_select on public.games for select using (true);
drop policy if exists games_insert on public.games;
create policy games_insert on public.games for insert with check (public.can_score(champ_id, cat_id));
drop policy if exists games_update on public.games;
create policy games_update on public.games for update using (public.can_score(champ_id, cat_id)) with check (public.can_score(champ_id, cat_id));
drop policy if exists games_delete on public.games;
create policy games_delete on public.games for delete using (public.is_admin());

-- ---------- Permisos de las tablas para la página ----------
grant usage on schema public to anon, authenticated;
grant select on public.champs, public.teams, public.players, public.games to anon, authenticated;
grant insert, update, delete on public.champs, public.teams, public.players, public.games to authenticated;
grant select, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.access to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.can_score(text, text) to anon, authenticated;

-- ---------- Tiempo real: cada jugada llega al instante a todos ----------
do $$
declare t text;
begin
  foreach t in array array['champs', 'teams', 'players', 'games'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Listo. Ahora crea tu cuenta en la página (Anotadores → Créala aquí): la primera cuenta queda como administrador.
