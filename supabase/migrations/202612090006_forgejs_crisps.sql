begin;

create table public.launcher_forgejs_crisps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.launcher_friend_names(user_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40 and name !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now()
);
create table public.launcher_forgejs_crisp_members (
  crisp_id uuid not null references public.launcher_forgejs_crisps(id) on delete cascade,
  member_id uuid not null references public.launcher_friend_names(user_id) on delete cascade,
  primary key (crisp_id, member_id)
);
alter table public.launcher_forgejs_crisps enable row level security;
alter table public.launcher_forgejs_crisp_members enable row level security;
revoke all on public.launcher_forgejs_crisps, public.launcher_forgejs_crisp_members from public, anon, authenticated;

create function public.launcher_forgejs_crisps(
  action text, crisp_name text default null, friend_handle text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); mine uuid; target uuid; title text := btrim(crisp_name);
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not exists (select 1 from public.launcher_friend_names n where n.user_id = me) then
    return jsonb_build_object('ready', false);
  end if;
  if action = 'create' then
    if title is null or char_length(title) not between 1 and 40 or title ~ '[[:cntrl:]]' then
      raise exception 'Invalid Crisp name.';
    end if;
    insert into public.launcher_forgejs_crisps(owner_id, name) values (me, title)
    on conflict (owner_id) do nothing;
  elsif action in ('add', 'remove') then
    -- Serialize membership changes per Crisp, including the member limit.
    select c.id into mine from public.launcher_forgejs_crisps c where c.owner_id = me for update;
    if mine is null then raise exception 'Create your Crisp first.'; end if;
    select n.user_id into target from public.launcher_friend_names n where n.handle = lower(btrim(friend_handle));
    if action = 'remove' then
      delete from public.launcher_forgejs_crisp_members m where m.crisp_id = mine and m.member_id = target;
    else
      if target is null or not exists (select 1 from public.launcher_friendships f where f.accepted and
        ((f.sender = me and f.recipient = target) or (f.recipient = me and f.sender = target))) then
        raise exception 'Only accepted friends can be added.';
      end if;
      delete from public.launcher_forgejs_crisp_members m where m.crisp_id = mine and not exists (
        select 1 from public.launcher_friendships f where f.accepted and
        ((f.sender = me and f.recipient = m.member_id) or (f.recipient = me and f.sender = m.member_id)));
      if not exists (select 1 from public.launcher_forgejs_crisp_members m where m.crisp_id = mine and m.member_id = target) then
        if (select count(*) from public.launcher_forgejs_crisp_members m where m.crisp_id = mine) >= 8 then
          raise exception 'A Crisp can have up to eight friends.';
        end if;
        insert into public.launcher_forgejs_crisp_members(crisp_id, member_id) values (mine, target);
      end if;
    end if;
  elsif action is distinct from 'list' then
    raise exception 'Unknown Crisp action.';
  end if;
  return jsonb_build_object('ready', true, 'crisps', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'owner', n.handle, 'owned', c.owner_id = me,
      'members', case when c.owner_id <> me then '[]'::jsonb else coalesce((
        select jsonb_agg(member.handle order by member.handle)
        from public.launcher_forgejs_crisp_members m join public.launcher_friend_names member on member.user_id = m.member_id
        where m.crisp_id = c.id and exists (select 1 from public.launcher_friendships f where f.accepted and
          ((f.sender = me and f.recipient = m.member_id) or (f.recipient = me and f.sender = m.member_id)))
      ), '[]'::jsonb) end) order by (c.owner_id = me) desc, c.name, c.id)
    from public.launcher_forgejs_crisps c join public.launcher_friend_names n on n.user_id = c.owner_id
    where c.owner_id = me or (exists (select 1 from public.launcher_forgejs_crisp_members m where m.crisp_id = c.id and m.member_id = me)
      and exists (select 1 from public.launcher_friendships f where f.accepted and
        ((f.sender = me and f.recipient = c.owner_id) or (f.recipient = me and f.sender = c.owner_id))))
  ), '[]'::jsonb));
end;
$$;
revoke all on function public.launcher_forgejs_crisps(text,text,text) from public, anon, authenticated;
grant execute on function public.launcher_forgejs_crisps(text,text,text) to authenticated;
commit;
