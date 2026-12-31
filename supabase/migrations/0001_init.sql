-- Saksama: main tables. See SPEC.md section 10.

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index sessions_expires_at_idx on public.sessions (expires_at);

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  scenario text not null
    check (scenario in ('budi', 'tanpa-foto', 'mengaku', 'bertentangan', 'jebakan')),
  state text not null default 'baru'
    check (state in ('baru', 'membaca', 'memeriksa', 'menunggu_bukti',
      'menunggu_penjelasan', 'menulis', 'menunggu_persetujuan', 'terkirim',
      'dijawab', 'dibatalkan')),
  notice jsonb,
  rule_code text,
  sanctioned_at timestamptz not null,
  deadline_at timestamptz not null,
  rating text check (rating in ('kuat', 'belum_jelas', 'lemah')),
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create index cases_session_id_idx on public.cases (session_id);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  kind text not null
    check (kind in ('notice', 'order', 'location', 'call_log', 'photo', 'chat', 'other')),
  storage_path text not null,
  label text not null,
  added_at timestamptz not null default now()
);
create index evidence_case_id_idx on public.evidence (case_id);

create table public.facts (
  id uuid primary key default gen_random_uuid(),
  evidence_id uuid not null references public.evidence (id) on delete cascade,
  type text not null
    check (type in ('pickup', 'arrival', 'contact', 'handover', 'message',
      'place', 'admission', 'other')),
  statement text not null,
  occurred_at timestamptz,
  order_code text,
  place text,
  source_text text,
  confidence text not null check (confidence in ('high', 'medium', 'low'))
);
create index facts_evidence_id_idx on public.facts (evidence_id);

create table public.statements (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  question text not null,
  answer text not null,
  created_at timestamptz not null default now()
);
create index statements_case_id_idx on public.statements (case_id);

create table public.checks (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  item_id text not null,
  result text not null check (result in ('met', 'missing', 'unverified', 'conflict')),
  reason text not null,
  evidence_ids uuid[] not null default '{}',
  unique (case_id, item_id)
);

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  version integer not null,
  content jsonb not null,
  hash text not null,
  created_by text not null check (created_by in ('agent', 'driver')),
  created_at timestamptz not null default now(),
  unique (case_id, version),
  unique (id, case_id)
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  draft_id uuid not null,
  draft_hash text not null,
  approved_at timestamptz not null default now(),
  revoked_at timestamptz,
  -- The approved draft must belong to the same case.
  foreign key (draft_id, case_id) references public.drafts (id, case_id) on delete cascade
);
create index approvals_case_id_idx on public.approvals (case_id);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  -- unique: one case can never be sent twice.
  case_id uuid not null unique references public.cases (id) on delete cascade,
  draft_id uuid not null,
  sent_at timestamptz not null default now(),
  reply jsonb,
  replied_at timestamptz,
  foreign key (draft_id, case_id) references public.drafts (id, case_id) on delete cascade
);

create table public.agent_steps (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  step_no integer not null,
  tool text not null,
  summary text not null,
  reason text not null,
  status text not null check (status in ('running', 'done', 'waiting', 'failed')),
  duration_ms integer,
  created_at timestamptz not null default now(),
  unique (case_id, step_no)
);

create table public.ai_usage (
  day date primary key,
  call_count integer not null default 0 check (call_count >= 0)
);

-- Only the server may use these tables. There are no public policies.
do $$
declare
  t text;
begin
  foreach t in array array['sessions', 'cases', 'evidence', 'facts',
    'statements', 'checks', 'drafts', 'approvals', 'submissions',
    'agent_steps', 'ai_usage']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
