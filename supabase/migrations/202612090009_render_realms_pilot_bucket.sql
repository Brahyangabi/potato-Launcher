-- Separate private bucket for the opt-in Render checkpoint pilot. This adds
-- no client policies and does not modify Crisps' table, leases, or storage.
begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('forgejs-render-realms', 'forgejs-render-realms', false, 41943040, array['application/gzip']);
commit;
