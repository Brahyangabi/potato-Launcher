begin;

create or replace function public.render_realm_worker(worker_id uuid, event text, generation uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare slot public.render_realm_slot; selected public.render_realms;
begin
  select * into slot from public.render_realm_slot where singleton = true for update;
  if slot.worker is not null and slot.expires <= now() then
    update public.render_realm_slot set realm = null, state = 'idle', worker = null, expires = null where singleton = true returning * into slot;
  end if;
  if event = 'poll' and slot.state = 'queued' then
    update public.render_realm_slot set worker = worker_id, expires = now() + interval '60 seconds', state = 'starting' where singleton = true returning * into slot;
  elsif slot.worker is distinct from worker_id then
    return jsonb_build_object('state','standby');
  elsif event = 'saved' and slot.state = 'saving' and generation is not null then
    update public.render_realms set checkpoint = generation where id = slot.realm;
    update public.render_realm_slot set realm = null, state = 'idle', worker = null, expires = null where singleton = true returning * into slot;
  elsif event = 'failed' then
    update public.render_realm_slot set state = 'error', worker = null, expires = null where singleton = true returning * into slot;
  else
    update public.render_realm_slot set expires = now() + interval '60 seconds', state = case
      when event = 'empty' and state = 'ready' then 'saving'
      when event = 'ready' and state = 'starting' then 'ready'
      when event = 'save_failed' and state = 'saving' then 'save_failed'
      else state end where singleton = true returning * into slot;
  end if;
  select * into selected from public.render_realms where id = slot.realm;
  return jsonb_build_object('state',slot.state,'realm',slot.realm,'settings',selected.settings,'checkpoint',selected.checkpoint);
end;
$$;
commit;
