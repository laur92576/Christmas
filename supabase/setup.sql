begin;
create table if not exists public.christmas_state (
  id integer primary key check (id = 1),
  content jsonb not null,
  admin_hash text,
  version bigint not null default 1
);
alter table public.christmas_state enable row level security;
revoke all on public.christmas_state from public, anon, authenticated;
grant select, insert, update on public.christmas_state to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('christmas-media','christmas-media',false,20971520,
array['image/jpeg','image/png','image/webp','audio/mpeg'])
on conflict (id) do nothing;
do $$
begin
  if not exists (select 1 from storage.buckets where id='christmas-media' and public is false)
  then raise exception 'Expected a private christmas-media bucket';
  end if;
end $$;

insert into public.christmas_state (id,content)
values (1,'{"photos":[],"music":"","texts":[],"message":"Merry Christmas!","rev":1}'::jsonb)
on conflict (id) do nothing;
commit;
select jsonb_array_length(content->'texts') as lyrics_count,
  (select not public from storage.buckets where id='christmas-media') as private_bucket
from public.christmas_state where id=1;
