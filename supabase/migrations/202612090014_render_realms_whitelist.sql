begin;

create or replace function public.launcher_render_realms(action text, target uuid default null, title text default null, options jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); slot public.render_realm_slot; selected public.render_realms;
  flags constant text[] := array['structures','pvp','nether','flight','keepInventory','mobGriefing',
    'doMobSpawning','doFireTick','doDaylightCycle','doWeatherCycle','naturalRegeneration','showDeathMessages'];
begin
  if me is null or not exists (select 1 from public.render_realm_operators where id = me) then
    return jsonb_build_object('denied', true);
  end if;
  select * into slot from public.render_realm_slot where singleton = true for update;
  if slot.worker is not null and slot.expires <= now() then
    update public.render_realm_slot set realm = null, state = 'idle', worker = null, expires = null where singleton = true returning * into slot;
  end if;
  if action in ('create','edit') then
    if title is null or length(btrim(title)) not between 1 and 40 or title ~ '[[:cntrl:]]'
        or jsonb_typeof(options) is distinct from 'object'
        or exists (select 1 from jsonb_each(options) as kv where kv.key = any(flags) and jsonb_typeof(kv.value) <> 'boolean')
        or coalesce(options->>'seed', '') !~ '^[a-zA-Z0-9_ -]{0,64}$'
        or coalesce(options->>'world', '') not in ('default','flat','large-biomes','amplified')
        or coalesce(options->>'difficulty', '') not in ('peaceful','easy','normal','hard')
        or coalesce(options->>'mode', '') not in ('survival','creative','adventure','spectator') then
      raise exception 'Invalid Realm settings';
    end if;
    -- Null/absent keeps the deployment's existing fallback list.
    if options ? 'whitelist' and options->'whitelist' <> 'null'::jsonb then
      if jsonb_typeof(options->'whitelist') is distinct from 'array' then
        raise exception 'Invalid Realm whitelist';
      end if;
      if jsonb_array_length(options->'whitelist') not between 1 and 100
        or exists (select 1 from jsonb_array_elements(options->'whitelist') as e(value)
                   where jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^[a-zA-Z0-9_]{1,16}$')
        or (select count(distinct lower(member)) from jsonb_array_elements_text(options->'whitelist') member)
           <> jsonb_array_length(options->'whitelist') then
        raise exception 'Invalid Realm whitelist';
      end if;
    end if;
    if action = 'create' then
    if (select count(*) from public.render_realms where owner_id = me and deleted_at is null) >= 8 then
      raise exception 'Realm limit reached';
    end if;
    insert into public.render_realms(owner_id,name,settings) values (me,btrim(title),options);
    else
      select * into selected from public.render_realms where id = target and owner_id = me and deleted_at is null;
      if not found then return jsonb_build_object('denied',true); end if;
      if slot.realm = target and slot.state not in ('idle','error') then return jsonb_build_object('busy',true); end if;
      -- Never replace the creation settings on an existing Realm.
      update public.render_realms set name = btrim(title), settings = selected.settings || (
        select coalesce(jsonb_object_agg(kv.key,kv.value),'{}'::jsonb) from jsonb_each(options) as kv
        where (kv.key = any(flags) and kv.key <> 'structures') or kv.key in ('difficulty','mode','whitelist')
      ) where id = target and owner_id = me and deleted_at is null;
    end if;
  elsif action in ('play','stop','delete') then
    select * into selected from public.render_realms where id = target and owner_id = me and deleted_at is null;
    if not found then return jsonb_build_object('denied',true); end if;
    if action = 'delete' then
      if slot.realm = target and slot.state not in ('idle','error') then return jsonb_build_object('busy',true); end if;
      if slot.realm = target then
        update public.render_realm_slot set realm = null, state = 'idle', worker = null, expires = null
          where singleton = true returning * into slot;
      end if;
      update public.render_realms set deleted_at = now() where id = target and owner_id = me and deleted_at is null;
    elsif action = 'play' and slot.state in ('idle','error') then
      update public.render_realm_slot set realm = target, state = 'queued' where singleton = true returning * into slot;
    elsif action = 'stop' and slot.realm = target and slot.state in ('ready','save_failed') then
      update public.render_realm_slot set state = 'saving' where singleton = true returning * into slot;
    end if;
  elsif action is distinct from 'list' then
    raise exception 'Unknown action';
  end if;
  return jsonb_build_object('state',slot.state,'active',case when exists (
    select 1 from public.render_realms where id = slot.realm and owner_id = me and deleted_at is null) then slot.realm end,
    'realms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'saved',checkpoint is not null,'settings',settings) order by name,id)
      from public.render_realms where owner_id = me and deleted_at is null),'[]'::jsonb));
end;
$$;

commit;
