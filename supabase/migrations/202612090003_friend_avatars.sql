begin;
create table if not exists public.launcher_friend_avatars (
  user_id uuid primary key references public.launcher_friend_names(user_id) on delete cascade,
  avatar text not null check (
    length(avatar) <= 2048 and avatar ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$'
  )
);
alter table public.launcher_friend_avatars enable row level security;
revoke all on public.launcher_friend_avatars from public, anon, authenticated;

create or replace function public.launcher_friend_avatars_sync(upload boolean, thumbnail text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if upload and exists (select 1 from public.launcher_friend_names where user_id = me) then
    if thumbnail is null then
      delete from public.launcher_friend_avatars where user_id = me;
    else
      insert into public.launcher_friend_avatars(user_id, avatar) values (me, thumbnail)
      on conflict (user_id) do update set avatar = excluded.avatar
      where launcher_friend_avatars.avatar is distinct from excluded.avatar;
    end if;
  end if;
  return coalesce((select jsonb_object_agg(n.handle, a.avatar)
    from public.launcher_friendships f
    join public.launcher_friend_names n on n.user_id = case when f.sender = me then f.recipient else f.sender end
    join public.launcher_friend_avatars a on a.user_id = n.user_id
    where f.accepted and (f.sender = me or f.recipient = me)), '{}'::jsonb);
end;
$$;
revoke all on function public.launcher_friend_avatars_sync(boolean, text) from public, anon, authenticated;
grant execute on function public.launcher_friend_avatars_sync(boolean, text) to authenticated;
commit;
