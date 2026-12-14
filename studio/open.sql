-- knji.art/studio — ОТКРЫТЫЙ доступ без пароля (временно).
-- Любой, у кого есть ссылка на студию, может читать и менять проекты и файлы:
-- публичный ключ лежит в config.js, а эти правила пускают всех.
-- Чтобы снова закрыть студию паролем: запустите schema.sql (он удалит эти правила)
-- и поставьте open: false в config.js.

drop policy if exists "open" on public.projects;
drop policy if exists "open" on public.script_blocks;
drop policy if exists "open" on public.shots;
drop policy if exists "open" on public.assets;
drop policy if exists "open" on public.elements;
drop policy if exists "open" on public.prompts;
create policy "open" on public.projects      for all to anon, authenticated using (true) with check (true);
create policy "open" on public.script_blocks for all to anon, authenticated using (true) with check (true);
create policy "open" on public.shots         for all to anon, authenticated using (true) with check (true);
create policy "open" on public.assets        for all to anon, authenticated using (true) with check (true);
create policy "open" on public.elements      for all to anon, authenticated using (true) with check (true);
create policy "open" on public.prompts       for all to anon, authenticated using (true) with check (true);

drop policy if exists "media open" on storage.objects;
create policy "media open" on storage.objects for all to anon, authenticated
  using (bucket_id = 'media') with check (bucket_id = 'media');
