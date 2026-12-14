begin;
create table public.render_realm_operators (id uuid primary key references auth.users(id) on delete cascade);
create table public.render_realms (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id),
  name text not null, settings jsonb not null, checkpoint uuid
);
create table public.render_realm_slot (
  singleton boolean primary key default true check (singleton), realm uuid references public.render_realms(id),
  state text not null default 'idle', worker uuid, expires timestamptz
);
insert into public.render_realm_slot default values;
alter table public.render_realm_operators enable row level security;
alter table public.render_realms enable row level security;
alter table public.render_realm_slot enable row level security;
revoke all on public.render_realm_operators, public.render_realms, public.render_realm_slot from public, anon, authenticated;

create function public.launcher_render_realms(action text, target uuid default null, title text default null, options jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); slot public.render_realm_slot; selected public.render_realms;
begin
  if me is null or not exists (select 1 from public.render_realm_operators where id = me) then
    return jsonb_build_object('denied', true);
  end if;
  select * into slot from public.render_realm_slot for update;
  if slot.worker is not null and slot.expires <= now() then
    update public.render_realm_slot set realm = null, state = 'idle', worker = null, expires = null returning * into slot;
  end if;
  if action = 'create' then
    if title is null or length(btrim(title)) not between 1 and 40 or title ~ '[[:cntrl:]]'
        or coalesce(options->>'seed', '') !~ '^[a-zA-Z0-9_ -]{0,64}$'
        or coalesce(options->>'world', '') not in ('default','flat','large-biomes','amplified')
        or coalesce(options->>'difficulty', '') not in ('peaceful','easy','normal','hard')
        or coalesce(options->>'mode', '') not in ('survival','creative','adventure','spectator') then
      raise exception 'Invalid Realm settings';
    end if;
    if (select count(*) from public.render_realms where owner_id = me) >= 8 then
      raise exception 'Realm limit reached';
    end if;
    insert into public.render_realms(owner_id,name,settings) values (me,btrim(title),options);
  elsif action in ('play','stop') then
    select * into selected from public.render_realms where id = target and owner_id = me;
    if not found then return jsonb_build_object('denied',true); end if;
    if action = 'play' and slot.state in ('idle','error') then
      update public.render_realm_slot set realm = target, state = 'queued' returning * into slot;
    elsif action = 'stop' and slot.realm = target and slot.state in ('ready','save_failed') then
      update public.render_realm_slot set state = 'saving' returning * into slot;
    end if;
  elsif action is distinct from 'list' then
    raise exception 'Unknown action';
  end if;
  return jsonb_build_object('state',slot.state,'active',case when exists (
    select 1 from public.render_realms where id = slot.realm and owner_id = me) then slot.realm end,
    'realms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'saved',checkpoint is not null) order by name,id)
      from public.render_realms where owner_id = me),'[]'::jsonb));
end;
$$;

create function public.render_realm_worker(worker_id uuid, event text, generation uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare slot public.render_realm_slot; selected public.render_realms;
begin
  select * into slot from public.render_realm_slot for update;
  if slot.worker is not null and slot.expires <= now() then
    update public.render_realm_slot set realm = null, state = 'idle', worker = null, expires = null returning * into slot;
  end if;
  if event = 'poll' and slot.state = 'queued' then
    update public.render_realm_slot set worker = worker_id, expires = now() + interval '60 seconds', state = 'starting' returning * into slot;
  elsif slot.worker is distinct from worker_id then
    return jsonb_build_object('state','standby');
  elsif event = 'saved' and slot.state = 'saving' and generation is not null then
    update public.render_realms set checkpoint = generation where id = slot.realm;
    update public.render_realm_slot set realm = null, state = 'idle', worker = null, expires = null returning * into slot;
  elsif event = 'failed' then
    update public.render_realm_slot set state = 'error', worker = null, expires = null returning * into slot;
  else
    update public.render_realm_slot set expires = now() + interval '60 seconds', state = case
      when event = 'ready' and state = 'starting' then 'ready'
      when event = 'save_failed' and state = 'saving' then 'save_failed'
      else state end returning * into slot;
  end if;
  select * into selected from public.render_realms where id = slot.realm;
  return jsonb_build_object('state',slot.state,'realm',slot.realm,'settings',selected.settings,'checkpoint',selected.checkpoint);
end;
$$;
revoke all on function public.launcher_render_realms(text,uuid,text,jsonb), public.render_realm_worker(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.launcher_render_realms(text,uuid,text,jsonb) to authenticated;
grant execute on function public.render_realm_worker(uuid,text,uuid) to service_role;
commit;
