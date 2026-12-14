begin;
alter table public.launcher_forgejs_crisps
  add column checkpoint text,
  add column checkpoint_at timestamptz,
  add column checkpoint_bytes integer check (checkpoint_bytes between 16 and 6291456),
  add column host_id uuid references public.launcher_friend_names(user_id) on delete set null,
  add column host_token uuid,
  add column host_until timestamptz,
  add column endpoint text,
  add column relay_code text;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('forgejs-crisps','forgejs-crisps',false,6291456,array['application/octet-stream']);

create function public.launcher_crisp_access(crisp uuid, player uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.launcher_forgejs_crisps c where c.id = crisp and
    (c.owner_id = player or (exists (select 1 from public.launcher_forgejs_crisp_members m
      where m.crisp_id = c.id and m.member_id = player) and exists (
      select 1 from public.launcher_friendships f where f.accepted and
        ((f.sender = player and f.recipient = c.owner_id) or (f.recipient = player and f.sender = c.owner_id))))));
$$;
revoke all on function public.launcher_crisp_access(uuid,uuid) from public, anon, authenticated;

create function public.launcher_crisp_storage(path text, mode text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.launcher_forgejs_crisps c where
    c.id::text = split_part(path,'/',1) and public.launcher_crisp_access(c.id,auth.uid()) and (
      (mode = 'read' and c.checkpoint = path) or
      (mode = 'write' and c.host_id = auth.uid() and c.host_until > now() and c.endpoint is null
       and path = c.id::text || '/' || c.host_token::text || '.epk') or
      (mode = 'cleanup' and c.host_id = auth.uid() and c.host_until > now()
       and path <> coalesce(c.checkpoint,'') and path ~ '^[a-f0-9-]+/[a-f0-9-]+\.epk$')));
$$;
revoke all on function public.launcher_crisp_storage(text,text) from public, anon, authenticated;
grant execute on function public.launcher_crisp_storage(text,text) to authenticated;
create policy crisp_checkpoint_read on storage.objects for select to authenticated
  using (bucket_id = 'forgejs-crisps' and public.launcher_crisp_storage(name, 'read'));
create policy crisp_checkpoint_write on storage.objects for insert to authenticated
  with check (bucket_id = 'forgejs-crisps' and public.launcher_crisp_storage(name, 'write'));
-- Storage delete requires SELECT as well. Allow the active owner/host to read only
-- obsolete objects of this Crisp for cleanup, never another Crisp's objects.
create policy crisp_checkpoint_cleanup_read on storage.objects for select to authenticated
  using (bucket_id = 'forgejs-crisps' and public.launcher_crisp_storage(name, 'cleanup'));
create policy crisp_checkpoint_cleanup on storage.objects for delete to authenticated
  using (bucket_id = 'forgejs-crisps' and public.launcher_crisp_storage(name, 'cleanup'));

create function public.launcher_forgejs_crisp_relay(action text, crisp uuid,
  lease uuid default null, relay_endpoint text default null, code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.launcher_forgejs_crisps; live boolean; old_path text; save_path text; stored_size text;
begin
  if me is null or not public.launcher_crisp_access(crisp,me) then return jsonb_build_object('denied',true); end if;
  if action = 'status' then
    select * into c from public.launcher_forgejs_crisps where id = crisp;
    live := coalesce(c.host_until > now() and public.launcher_crisp_access(crisp,c.host_id),false);
    return jsonb_build_object('checkpoint',c.checkpoint,'checkpoint_at',c.checkpoint_at,'checkpoint_bytes',c.checkpoint_bytes,'busy',live,
      'endpoint',case when live then c.endpoint end,'code',case when live then c.relay_code end);
  end if;
  select * into c from public.launcher_forgejs_crisps where id = crisp for update;
  if not public.launcher_crisp_access(crisp,me) then return jsonb_build_object('denied',true); end if;
  live := coalesce(c.host_until > now() and public.launcher_crisp_access(crisp,c.host_id),false);
  if action = 'acquire' then
    if live then return jsonb_build_object('busy',true); end if;
    update public.launcher_forgejs_crisps set host_id = me, host_token = gen_random_uuid(),
      host_until = now()+interval '150 seconds', endpoint = null, relay_code = null where id = crisp returning * into c;
    return jsonb_build_object('lease',c.host_token,'checkpoint',c.checkpoint);
  end if;
  if not live or c.host_id is distinct from me or c.host_token is distinct from lease then
    return jsonb_build_object('denied',true);
  end if;
  if action = 'publish' then
    if relay_endpoint is null or length(relay_endpoint) > 256 or
      relay_endpoint !~ '^wss://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{1,5})?(/[^?#@%[:space:]]*)?$' or
      relay_endpoint ~* '\.(localhost|local|internal|lan|home|test|invalid|onion)([:/]|$)' or
      code is null or code !~ '^[A-Za-z0-9_-]{1,32}$' then return jsonb_build_object('denied',true); end if;
    update public.launcher_forgejs_crisps set endpoint = relay_endpoint, relay_code = code,
      host_until = now()+interval '90 seconds' where id = crisp;
  elsif action = 'renew' then
    update public.launcher_forgejs_crisps set host_until = now()+interval '150 seconds' where id = crisp;
  elsif action = 'unpublish' then
    update public.launcher_forgejs_crisps set endpoint = null, relay_code = null,
      host_until = now()+interval '150 seconds' where id = crisp;
  elsif action = 'commit' then
    if c.endpoint is not null then return jsonb_build_object('denied',true); end if;
    save_path := crisp::text || '/' || lease::text || '.epk';
    select o.metadata->>'size' into stored_size from storage.objects o
      where o.bucket_id='forgejs-crisps' and o.name=save_path;
    if stored_size is null or stored_size !~ '^[0-9]{1,7}$' then return jsonb_build_object('denied',true); end if;
    if stored_size::integer not between 16 and 6291456 then return jsonb_build_object('denied',true); end if;
    old_path := c.checkpoint;
    update public.launcher_forgejs_crisps set checkpoint = save_path, checkpoint_at = now(), checkpoint_bytes = stored_size::integer where id = crisp;
    return jsonb_build_object('ok',true,'previous',old_path);
  elsif action = 'release' then
    update public.launcher_forgejs_crisps set host_id = null, host_token = null, host_until = null,
      endpoint = null, relay_code = null where id = crisp;
  else return jsonb_build_object('denied',true);
  end if;
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.launcher_forgejs_crisp_relay(text,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.launcher_forgejs_crisp_relay(text,uuid,uuid,text,text) to authenticated;
commit;
