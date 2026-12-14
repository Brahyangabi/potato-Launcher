-- Keep old checkpoints and storage policies intact; only raise the size limits.
begin;
update storage.buckets set file_size_limit = 20971520 where id = 'forgejs-crisps';
alter table public.launcher_forgejs_crisps
  drop constraint launcher_forgejs_crisps_checkpoint_bytes_check,
  add constraint launcher_forgejs_crisps_checkpoint_bytes_check
    check (checkpoint_bytes between 16 and 20971520);

create or replace function public.launcher_forgejs_crisp_relay(action text, crisp uuid,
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
    if stored_size is null or stored_size !~ '^[0-9]{1,8}$' then return jsonb_build_object('denied',true); end if;
    if stored_size::integer not between 16 and 20971520 then return jsonb_build_object('denied',true); end if;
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
commit;
