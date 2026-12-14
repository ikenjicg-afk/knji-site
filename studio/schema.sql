-- knji.art/studio — база для студии (сценарий, шот-лист, раскадровка).
-- Как применить: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Аккаунт команды team@knji.art создаётся отдельно: Authentication → Users → Add user (см. README.md).
-- Файл можно запускать повторно: он ничего не удаляет из данных.

create extension if not exists pgcrypto;

-- ── Кто имеет доступ ────────────────────────────────────────────────
-- Вся команда входит под одним общим аккаунтом с паролем (см. README.md, шаг «Пароль»).
-- Адрес этого аккаунта задан здесь; любой другой аккаунт в базе не увидит ничего.
create or replace function public.is_team() returns boolean
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'team@knji.art';
$$;

-- Подстраховка: даже если регистрация в Supabase останется включённой,
-- создать любой другой аккаунт не получится.
create or replace function public.block_other_accounts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if lower(new.email) <> 'team@knji.art' then
    raise exception 'only the team account is allowed';
  end if;
  return new;
end $$;

drop trigger if exists block_other_accounts on auth.users;
create trigger block_other_accounts before insert on auth.users
  for each row execute function public.block_other_accounts();

-- ── Данные ──────────────────────────────────────────────────────────
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  title       text not null default 'Без названия',
  logline     text not null default '',
  format      text not null default 'short' check (format in ('feature','short','reel','ad','music')),
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Сценарий хранится блоками (как в Final Draft / StudioBinder): каждая строка — отдельная запись,
-- так несколько человек могут править разные места сценария одновременно.
create table if not exists public.script_blocks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  pos         double precision not null,
  kind        text not null default 'action'
              check (kind in ('scene','action','character','parenthetical','dialogue','transition','note')),
  text        text not null default '',
  updated_by  text not null default '',
  updated_at  timestamptz not null default now()
);
create index if not exists script_blocks_project on public.script_blocks(project_id, pos);

create table if not exists public.shots (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects(id) on delete cascade,
  scene_id     uuid references public.script_blocks(id) on delete set null,
  pos          double precision not null,
  size         text not null default '',
  angle        text not null default '',
  movement     text not null default '',
  lens         text not null default '',
  description  text not null default '',
  duration     text not null default '',
  status       text not null default 'plan' check (status in ('plan','ready','shot','cut')),
  image_path   text,
  updated_by   text not null default '',
  updated_at   timestamptz not null default now()
);
create index if not exists shots_project on public.shots(project_id, pos);

-- Файлы проекта: фото, звук, видео, документы и ссылки на тяжёлые файлы (Drive, YouTube…)
create table if not exists public.assets (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  kind        text not null default 'doc' check (kind in ('image','audio','video','doc','link')),
  name        text not null default '',
  path        text,          -- файл в хранилище media
  url         text,          -- или внешняя ссылка
  mime        text not null default '',
  size        bigint not null default 0,
  note        text not null default '',
  updated_by  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists assets_project on public.assets(project_id, created_at);

-- Ассеты для CGI: персонажи, локации, предметы, детали… Их можно отмечать в каждом кадре.
create table if not exists public.elements (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  kind        text not null default 'character'
              check (kind in ('character','location','prop','detail','vehicle','other')),
  name        text not null default '',
  description text not null default '',
  prompt      text not null default '',
  cover_path  text,
  pos         double precision not null default 0,
  updated_by  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists elements_project on public.elements(project_id, kind, pos);

-- Общие промпты проекта: колористика, детали, стиль, свет…
create table if not exists public.prompts (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  kind        text not null default 'color' check (kind in ('color','detail','style','light','camera','negative','other')),
  title       text not null default '',
  body        text not null default '',
  pos         double precision not null default 0,
  updated_by  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists prompts_project on public.prompts(project_id, pos);

-- Кадр: какие ассеты в нём участвуют
alter table public.shots add column if not exists element_ids uuid[] not null default '{}';
-- монтаж: обрезка и выбор материала кадра, порядок и обрезка музыки проекта
alter table public.shots add column if not exists edit jsonb not null default '{}'::jsonb;
alter table public.projects add column if not exists edit jsonb not null default '{}'::jsonb;

-- Файл может принадлежать разделу библиотеки, кадру (результат рендера) или ассету (референсы)
alter table public.assets add column if not exists section    text not null default 'files';
alter table public.assets add column if not exists shot_id    uuid references public.shots(id) on delete cascade;
alter table public.assets add column if not exists element_id uuid references public.elements(id) on delete cascade;
alter table public.assets add column if not exists is_final   boolean not null default false;
create index if not exists assets_shot on public.assets(shot_id);
create index if not exists assets_element on public.assets(element_id);

create or replace function public.touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create or replace function public.touch_project() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists touch on public.script_blocks;
create trigger touch before update on public.script_blocks for each row execute function public.touch();
drop trigger if exists touch on public.shots;
create trigger touch before update on public.shots for each row execute function public.touch();
drop trigger if exists touch on public.assets;
create trigger touch before update on public.assets for each row execute function public.touch();
drop trigger if exists touch on public.elements;
create trigger touch before update on public.elements for each row execute function public.touch();
drop trigger if exists touch on public.prompts;
create trigger touch before update on public.prompts for each row execute function public.touch();
drop trigger if exists touch on public.projects;
create trigger touch before update on public.projects for each row execute function public.touch_project();

-- ── Права (Row Level Security) ──────────────────────────────────────
alter table public.projects      enable row level security;
alter table public.script_blocks enable row level security;
alter table public.shots         enable row level security;
alter table public.assets        enable row level security;
alter table public.elements      enable row level security;
alter table public.prompts       enable row level security;

-- закрываем открытый доступ, если он был включён через open.sql
drop policy if exists "open" on public.projects;
drop policy if exists "open" on public.script_blocks;
drop policy if exists "open" on public.shots;
drop policy if exists "open" on public.assets;
drop policy if exists "open" on public.elements;
drop policy if exists "open" on public.prompts;
drop policy if exists "media open" on storage.objects;

drop policy if exists "team" on public.projects;
drop policy if exists "team" on public.script_blocks;
drop policy if exists "team" on public.shots;
drop policy if exists "team" on public.assets;
drop policy if exists "team" on public.elements;
drop policy if exists "team" on public.prompts;
create policy "team" on public.projects      for all to authenticated using (public.is_team()) with check (public.is_team());
create policy "team" on public.script_blocks for all to authenticated using (public.is_team()) with check (public.is_team());
create policy "team" on public.shots         for all to authenticated using (public.is_team()) with check (public.is_team());
create policy "team" on public.assets        for all to authenticated using (public.is_team()) with check (public.is_team());
create policy "team" on public.elements      for all to authenticated using (public.is_team()) with check (public.is_team());
create policy "team" on public.prompts       for all to authenticated using (public.is_team()) with check (public.is_team());

-- ── Файлы: раскадровка, фото, звук, видео (закрытое хранилище) ──────
-- 50 МБ на файл — предел бесплатного тарифа Supabase.
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 52428800)
on conflict (id) do update set file_size_limit = excluded.file_size_limit;

drop policy if exists "media team read"   on storage.objects;
drop policy if exists "media team write"  on storage.objects;
drop policy if exists "media team update" on storage.objects;
drop policy if exists "media team delete" on storage.objects;
create policy "media team read"   on storage.objects for select to authenticated using (bucket_id = 'media' and public.is_team());
create policy "media team write"  on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_team());
create policy "media team update" on storage.objects for update to authenticated using (bucket_id = 'media' and public.is_team());
create policy "media team delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_team());

-- ── Живое обновление у всех участников ──────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['projects','script_blocks','shots','assets','elements','prompts'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
alter table public.script_blocks replica identity full;
alter table public.shots         replica identity full;
alter table public.assets        replica identity full;
alter table public.elements      replica identity full;
alter table public.prompts       replica identity full;
