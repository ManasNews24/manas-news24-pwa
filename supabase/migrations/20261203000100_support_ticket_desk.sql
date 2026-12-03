create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique default ('MN-' || to_char(clock_timestamp(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  created_by uuid not null references auth.users(id) on delete cascade,
  requester_role text not null check (requester_role in ('reporter','editor','admin')),
  category text not null check (category in ('खाता और लॉगिन','खबर/संपादकीय प्रक्रिया','मीडिया लाइब्रेरी','नोटिफिकेशन/PWA','Blogger प्रकाशन','तकनीकी समस्या','अन्य')),
  subject text not null check (char_length(subject) between 4 and 120),
  message text not null check (char_length(message) between 20 and 4000),
  priority text not null default 'normal' check (priority in ('low','normal','urgent')),
  status text not null default 'open' check (status in ('open','in_progress','waiting_on_reporter','resolved','closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  staff_reply text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists support_tickets_created_by_created_at_idx on public.support_tickets(created_by, created_at desc);
create index if not exists support_tickets_status_created_at_idx on public.support_tickets(status, created_at desc);
alter table public.support_tickets enable row level security;
revoke all on public.support_tickets from anon;
grant select, insert, update on public.support_tickets to authenticated;
drop policy if exists "Support tickets readable by owner or editorial staff" on public.support_tickets;
create policy "Support tickets readable by owner or editorial staff" on public.support_tickets for select to authenticated using (created_by = (select auth.uid()) or coalesce((select private.current_user_role()), '') in ('editor','admin'));
drop policy if exists "Newsroom members can create own support tickets" on public.support_tickets;
create policy "Newsroom members can create own support tickets" on public.support_tickets for insert to authenticated with check (created_by = (select auth.uid()) and requester_role = (select private.current_user_role()) and requester_role in ('reporter','editor','admin'));
drop policy if exists "Editorial staff can manage support tickets" on public.support_tickets;
create policy "Editorial staff can manage support tickets" on public.support_tickets for update to authenticated using (coalesce((select private.current_user_role()), '') in ('editor','admin')) with check (coalesce((select private.current_user_role()), '') in ('editor','admin'));