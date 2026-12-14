-- Run once in the hosted project's SQL Editor. No browser service key needed.
create table if not exists public.launcher_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  setting text not null check (
    setting in ('username', 'customSkin', 'customSlim', 'launcherTheme', 'launcherStyle',
                'uiScale', 'launchMethod', 'sprintKey')
    or setting ~ '^_[A-Za-z0-9_. -]{1,75}\.[g]$'
  ),
  value text check (value is null or octet_length(value) <= 131072),
  primary key (user_id, setting)
);

alter table public.launcher_settings enable row level security;
revoke all on public.launcher_settings from anon, authenticated;
grant select, insert, update on public.launcher_settings to authenticated;
drop policy if exists launcher_settings_owner on public.launcher_settings;
create policy launcher_settings_owner on public.launcher_settings
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
