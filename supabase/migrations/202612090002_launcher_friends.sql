-- Run in the project's SQL Editor to enable Friends.
begin;
create table if not exists public.launcher_friend_names (
  user_id uuid primary key references auth.users(id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$')
);
create table if not exists public.launcher_friendships (
  sender uuid not null references public.launcher_friend_names(user_id) on delete cascade,
  recipient uuid not null references public.launcher_friend_names(user_id) on delete cascade,
  accepted boolean not null default false,
  check (sender <> recipient)
);
create unique index if not exists launcher_friendship_pair on public.launcher_friendships
  (least(sender, recipient), greatest(sender, recipient));
create index if not exists launcher_friendship_recipient on public.launcher_friendships (recipient);
create index if not exists launcher_friendship_sender on public.launcher_friendships (sender);
alter table public.launcher_friend_names enable row level security;
alter table public.launcher_friendships enable row level security;
revoke all on public.launcher_friend_names, public.launcher_friendships from public, anon, authenticated;

create or replace function public.launcher_friends(action text, name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  other uuid;
  handle_input text := lower(btrim(name));
  mine text;
  affected integer;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if action is null or action not in ('list', 'claim', 'send', 'accept', 'remove') then
    raise exception 'Unknown Friends action.';
  end if;
  select handle into mine from public.launcher_friend_names where user_id = me;
  if action = 'claim' then
    if mine is not null then raise exception 'You already have a Friends name.'; end if;
    if handle_input is null or handle_input !~ '^[a-z0-9_]{3,24}$' then raise exception 'Use 3–24 letters, numbers, or underscores.'; end if;
    insert into public.launcher_friend_names values (me, handle_input) on conflict do nothing;
    if not found then raise exception 'That Friends name is already taken.'; end if;
    mine := handle_input;
  elsif action <> 'list' then
    if mine is null then raise exception 'Choose a Friends name first.'; end if;
    if handle_input is null or handle_input !~ '^[a-z0-9_]{3,24}$' then raise exception 'Enter a valid Friends name.'; end if;
    select user_id into other from public.launcher_friend_names where handle = handle_input;
    if other is null then raise exception 'No player has that Friends name.'; end if;
    if other = me then raise exception 'That is your own Friends name.'; end if;
    if action = 'send' then
      -- Serialize requests from the same sender so simultaneous clicks can't bypass the cap.
      perform 1 from public.launcher_friend_names where user_id = me for no key update;
      if (select count(*) from public.launcher_friendships where sender = me and not accepted) >= 25 then
        raise exception 'Cancel an existing sent request before sending another.';
      end if;
      insert into public.launcher_friendships(sender, recipient) values (me, other) on conflict do nothing;
      if not found then raise exception 'A friendship or request already exists. Check your lists.'; end if;
    elsif action = 'accept' then
      update public.launcher_friendships set accepted = true
        where sender = other and recipient = me and not accepted;
      get diagnostics affected = row_count;
      if affected = 0 then raise exception 'That incoming request is no longer pending.'; end if;
    elsif action = 'remove' then
      delete from public.launcher_friendships
        where (sender = me and recipient = other) or (sender = other and recipient = me);
    end if;
  end if;
  return jsonb_build_object('handle', mine, 'entries', coalesce((
    select jsonb_agg(jsonb_build_object('handle', p.handle, 'state',
      case when f.accepted then 'friend' when f.sender = me then 'sent' else 'incoming' end) order by p.handle)
    from public.launcher_friendships f join public.launcher_friend_names p
      on p.user_id = case when f.sender = me then f.recipient else f.sender end
    where f.sender = me or f.recipient = me
  ), '[]'::jsonb));
end;
$$;
revoke all on function public.launcher_friends(text, text) from public, anon, authenticated;
grant execute on function public.launcher_friends(text, text) to authenticated;
commit;
