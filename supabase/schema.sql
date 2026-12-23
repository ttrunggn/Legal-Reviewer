-- The Legal Reviewer: database tables. Run once in the Supabase SQL editor.
-- The app talks to these tables only from the server, with the service role key.
-- Row Level Security is on with no policies, so the public (anon) key cannot read or write them.

create table if not exists public.reviews (
  id          text primary key,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  file_name   text not null,
  data        jsonb not null            -- parsed document, findings, decisions and fund checklists
);

create table if not exists public.audit_events (
  id          text primary key,
  review_id   text not null references public.reviews(id) on delete cascade,
  at          timestamptz not null,
  actor       text not null,            -- the name the reviewer entered
  action      text not null,            -- e.g. added-to-checklist, dismissed, checklist-sent, fund-response
  issue_id    text,
  checklist_id text,
  detail      text not null
);
create index if not exists audit_events_review_idx on public.audit_events (review_id, at);

-- The audit trail is append-only: block updates and deletes, even from the server.
create or replace function public.audit_events_no_change() returns trigger language plpgsql as $$
begin
  raise exception 'audit_events is append-only';
end $$;
drop trigger if exists audit_events_append_only on public.audit_events;
create trigger audit_events_append_only before update or delete on public.audit_events
  for each row execute function public.audit_events_no_change();

alter table public.reviews enable row level security;
alter table public.audit_events enable row level security;

-- New Supabase projects may not give the service role access to new tables by itself, so grant it here.
-- audit_events gets no update or delete: it is append-only.
grant select, insert, update on public.reviews to service_role;
grant select, insert on public.audit_events to service_role;
