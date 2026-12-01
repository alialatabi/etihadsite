-- Phone gate (owner request 2026-12-01). After a customer's first AI design the builder asks for a phone number;
-- every customer design is linked to its phone, each phone lists the IPs it designed from, and the owner can block
-- a phone in /admin/designs. Blocking a phone never blocks its IPs.
--
-- APPLY THIS BEFORE DEPLOYING the code that reads public.ai_leads / ai_lead_ips and ai_generations.phone.
-- Without it: customers keep working (a generation insert that fails on an unknown column is retried without
-- phone, a missing table or RPC is treated as "phone not blocked", and the lead call still answers ok), but no
-- phone is saved and /admin/designs/phones shows the not-ready notice.
--
-- Server (secret key) only: RLS on with NO policies, nothing for anon / authenticated.
-- Retention: leads and lead IPs are kept and never purged (like customers). ai_generations.phone goes with its row
-- under the 7-day rule.

-- The normalised Iraqi phone (964 + 10 digits) the customer gave at the gate; null for staff and older rows.
alter table public.ai_generations
  add column if not exists phone text check (phone ~ '^964[0-9]{10}$');

create index if not exists ai_generations_phone_idx on public.ai_generations (phone);

-- One row per phone. `designs` = how many designs were made with it; `blocked` = the owner blocked this phone.
create table if not exists public.ai_leads (
  phone      text primary key check (phone ~ '^964[0-9]{10}$'),
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  designs    int not null default 0,
  blocked    boolean not null default false,
  blocked_at timestamptz
);

-- The IPs a phone designed from: the FULL client IP next to `ip_key`, like ai_usage / ai_blocks (owner decision D9).
create table if not exists public.ai_lead_ips (
  phone    text not null references public.ai_leads (phone) on delete cascade,
  ip_key   text not null,
  ip       text not null default '',
  first_at timestamptz not null default now(),
  last_at  timestamptz not null default now(),
  count    int not null default 1,
  primary key (phone, ip_key)
);

create index if not exists ai_leads_last_at_idx on public.ai_leads (last_at desc);

alter table public.ai_leads    enable row level security;
alter table public.ai_lead_ips enable row level security;
revoke all on public.ai_leads, public.ai_lead_ips from anon, authenticated;

-- Atomic upsert of the lead and its IP row. `p_design` true counts one design for the phone.
-- An empty p_ip_key (TRUST_PROXY=0) skips the IP row.
-- SECURITY INVOKER: only the server's secret key (service_role) may call it.
create or replace function public.ai_touch_lead(
  p_phone text, p_ip text, p_ip_key text, p_design boolean
) returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.ai_leads as l (phone, first_at, last_at, designs)
  values (p_phone, now(), now(), case when p_design then 1 else 0 end)
  on conflict (phone) do update set
    last_at = now(),
    designs = l.designs + case when p_design then 1 else 0 end;

  if coalesce(p_ip_key, '') <> '' then
    insert into public.ai_lead_ips as i (phone, ip_key, ip, first_at, last_at, count)
    values (p_phone, p_ip_key, coalesce(p_ip, ''), now(), now(), 1)
    on conflict (phone, ip_key) do update set
      count   = i.count + 1,
      last_at = now(),
      ip      = excluded.ip;
  end if;
end;
$$;

revoke all on function public.ai_touch_lead(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.ai_touch_lead(text, text, text, boolean) to service_role;

notify pgrst, 'reload schema';
