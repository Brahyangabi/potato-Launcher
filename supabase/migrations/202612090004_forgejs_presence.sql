begin;
create table if not exists public.launcher_forgejs_presence (
  user_id uuid primary key references public.launcher_friend_names(user_id) on delete cascade,
  seen_at timestamptz not null default now(),
  endpoint text check (length(endpoint) <= 256 and endpoint ~ '^wss://[A-Za-z0-9.-]+(:[0-9]+)?(/[^?#[:space:]]*)?$')
);
alter table public.launcher_forgejs_presence enable row level security;
revoke all on public.launcher_forgejs_presence from public, anon, authenticated;

create or replace function public.launcher_forgejs_friends(heartbeat boolean default false, server_endpoint text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not exists (select 1 from public.launcher_friend_names where user_id = me) then
    return jsonb_build_object('ready', false, 'friends', '[]'::jsonb);
  end if;
  if heartbeat then
    insert into public.launcher_forgejs_presence(user_id, endpoint) values (me, server_endpoint)
    on conflict (user_id) do update set seen_at = now(), endpoint = excluded.endpoint;
  end if;
  return jsonb_build_object('ready', true, 'friends', coalesce((
    select jsonb_agg(jsonb_build_object('handle', n.handle, 'avatar', a.avatar,
      'online', p.user_id is not null, 'endpoint', p.endpoint) order by n.handle)
    from public.launcher_friendships f
    join public.launcher_friend_names n on n.user_id = case when f.sender = me then f.recipient else f.sender end
    left join public.launcher_friend_avatars a on a.user_id = n.user_id
    left join public.launcher_forgejs_presence p on p.user_id = n.user_id and p.seen_at > now() - interval '75 seconds'
    where f.accepted and (f.sender = me or f.recipient = me)
  ), '[]'::jsonb));
end;
$$;
revoke all on function public.launcher_forgejs_friends(boolean, text) from public, anon, authenticated;
grant execute on function public.launcher_forgejs_friends(boolean, text) to authenticated;
commit;
