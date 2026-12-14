begin;
alter table public.launcher_forgejs_presence add column if not exists lan_code text
  check (lan_code ~ '^[A-Za-z0-9_-]{1,32}$');
create table if not exists public.launcher_forgejs_invites (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.launcher_friend_names(user_id) on delete cascade,
  recipient uuid not null references public.launcher_friend_names(user_id) on delete cascade,
  endpoint text not null,
  lan_code text,
  expires_at timestamptz not null,
  unique (sender, recipient)
);
alter table public.launcher_forgejs_invites enable row level security;
revoke all on public.launcher_forgejs_invites from public, anon, authenticated;

create or replace function public.launcher_forgejs_social(
  action text, server_endpoint text default null, relay_code text default null,
  target_name text default null, invite_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); other uuid; ticket public.launcher_forgejs_invites;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not exists (select 1 from public.launcher_friend_names where user_id = me) then
    return jsonb_build_object('ready', false, 'friends', '[]'::jsonb, 'invites', '[]'::jsonb);
  end if;
  if server_endpoint is not null and (length(server_endpoint) > 256 or
      server_endpoint !~ '^wss://[A-Za-z0-9.-]+(:[0-9]+)?(/[^?#[:space:]]*)?$') then raise exception 'Invalid server address.'; end if;
  if relay_code is not null and (server_endpoint is null or relay_code !~ '^[A-Za-z0-9_-]{1,32}$') then raise exception 'Invalid relay code.'; end if;
  if action = 'heartbeat' then
    insert into public.launcher_forgejs_presence(user_id, endpoint, lan_code) values (me, server_endpoint, relay_code)
    on conflict (user_id) do update set seen_at = now(), endpoint = excluded.endpoint, lan_code = excluded.lan_code;
  elsif action = 'send' then
    if server_endpoint is null then raise exception 'No joinable game.'; end if;
    select user_id into other from public.launcher_friend_names where handle = target_name;
    if not exists (select 1 from public.launcher_friendships f where f.accepted and
        ((f.sender = me and f.recipient = other) or (f.recipient = me and f.sender = other))) then
      raise exception 'Only accepted friends can be invited.';
    end if;
    insert into public.launcher_forgejs_invites(sender,recipient,endpoint,lan_code,expires_at)
    values (me,other,server_endpoint,relay_code,now()+interval '2 minutes')
    on conflict (sender,recipient) do update set id = excluded.id, endpoint = excluded.endpoint,
      lan_code = excluded.lan_code, expires_at = excluded.expires_at
      where launcher_forgejs_invites.expires_at <= now();
    if not found then raise exception 'An invite is already pending.'; end if;
    return jsonb_build_object('sent', true);
  elsif action in ('accept','decline') then
    delete from public.launcher_forgejs_invites i where i.id = invite_id and i.recipient = me returning * into ticket;
    if not found or ticket.expires_at <= now() then return '{}'::jsonb; end if;
    if action = 'accept' and exists (select 1 from public.launcher_friendships f where f.accepted and
        ((f.sender = me and f.recipient = ticket.sender) or (f.recipient = me and f.sender = ticket.sender))) then
      return jsonb_build_object('endpoint', ticket.endpoint, 'lan_code', ticket.lan_code);
    end if;
    return '{}'::jsonb;
  elsif action is distinct from 'list' then raise exception 'Unknown social action.';
  end if;
  return jsonb_build_object('ready', true, 'friends', coalesce((
    select jsonb_agg(jsonb_build_object('handle', n.handle, 'avatar', a.avatar,
      'online', p.user_id is not null, 'endpoint', p.endpoint, 'lan_code', p.lan_code) order by n.handle)
    from public.launcher_friendships f
    join public.launcher_friend_names n on n.user_id = case when f.sender = me then f.recipient else f.sender end
    left join public.launcher_friend_avatars a on a.user_id = n.user_id
    left join public.launcher_forgejs_presence p on p.user_id = n.user_id and p.seen_at > now() - interval '75 seconds'
    where f.accepted and (f.sender = me or f.recipient = me)), '[]'::jsonb), 'invites', coalesce((
    select jsonb_agg(jsonb_build_object('id', i.id, 'handle', n.handle) order by i.expires_at)
    from public.launcher_forgejs_invites i join public.launcher_friend_names n on n.user_id = i.sender
    where i.recipient = me and i.expires_at > now() and exists (select 1 from public.launcher_friendships f where f.accepted and
      ((f.sender = me and f.recipient = i.sender) or (f.recipient = me and f.sender = i.sender)))), '[]'::jsonb));
end;
$$;
revoke all on function public.launcher_forgejs_social(text,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.launcher_forgejs_social(text,text,text,text,uuid) to authenticated;
commit;
