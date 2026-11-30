-- Nero: una sola tabla para ganadores, donaciones y cuentas privadas.
create table if not exists public.kv (
  path text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.kv enable row level security;

-- Lectura pública de ganadores y donaciones. Las cuentas privadas solo las ve su dueño.
drop policy if exists "lectura publica" on public.kv;
create policy "lectura publica" on public.kv for select
  using (path not like 'data/users/%');

drop policy if exists "lectura propia" on public.kv;
create policy "lectura propia" on public.kv for select
  using (path like 'data/users/' || auth.uid()::text || '/%');

-- Cada persona solo escribe su propio registro de ganador.
drop policy if exists "ganador escribe" on public.kv;
create policy "ganador escribe" on public.kv for insert
  with check (path = 'winners/' || auth.uid()::text);

drop policy if exists "ganador actualiza" on public.kv;
create policy "ganador actualiza" on public.kv for update
  using (path = 'winners/' || auth.uid()::text)
  with check (path = 'winners/' || auth.uid()::text);

-- Cada persona solo escribe su propia cuenta privada.
drop policy if exists "cuenta escribe" on public.kv;
create policy "cuenta escribe" on public.kv for insert
  with check (path like 'data/users/' || auth.uid()::text || '/%');

drop policy if exists "cuenta actualiza" on public.kv;
create policy "cuenta actualiza" on public.kv for update
  using (path like 'data/users/' || auth.uid()::text || '/%')
  with check (path like 'data/users/' || auth.uid()::text || '/%');

-- Para que la página reciba los cambios en vivo.
alter publication supabase_realtime add table public.kv;
