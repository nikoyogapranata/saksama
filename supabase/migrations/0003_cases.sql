-- Phase 1b: sessions, cases, readings and AI limits. See SPEC.md sections 10 and 11.
-- The tables are still empty, so the new required columns need no default.

-- Every time read from an image belongs to this date (WIB).
alter table public.cases add column order_date date not null;

alter table public.evidence
  add column position integer not null,
  add column sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  add column read_status text not null default 'unread'
    check (read_status in ('unread', 'read', 'failed')),
  -- Set while a reading runs, so two fast taps do not pay for two AI calls.
  add column reading_started_at timestamptz,
  -- live: the AI just read it. saved: "Dibaca AI sebelumnya".
  -- saved_after_failure: "Hasil tersimpan". mock: development only.
  add column read_source text
    check (read_source in ('live', 'saved', 'saved_after_failure', 'mock')),
  add column read_model text,
  add column prompt_version text,
  -- When the AI really read it. For a saved reading this is in the past.
  add column read_at timestamptz,
  add constraint evidence_position_key unique (case_id, position),
  add constraint evidence_reading_complete check (
    (read_status = 'read') = (read_source is not null)
    and (read_source is null)
      = (num_nulls(read_model, prompt_version, read_at) = 3)
    and num_nulls(read_model, prompt_version, read_at) in (0, 3)
  ),
  -- samples/ is shared by all visitors. Cleanup may only delete from cases/.
  add constraint evidence_storage_path_check check (
    storage_path like 'samples/%' or storage_path like 'cases/' || case_id::text || '/%'
  );

alter table public.sessions
  add column ai_calls integer not null default 0 check (ai_calls >= 0),
  add column ai_rereads integer not null default 0 check (ai_rereads >= 0);

-- One row per model. The day starts at midnight Pacific time, like Google's quota.
alter table public.ai_usage add column model text not null;
alter table public.ai_usage drop constraint ai_usage_pkey;
alter table public.ai_usage add primary key (day, model);

create function public.ai_usage_day() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Los_Angeles')::date
$$;

-- Sessions --------------------------------------------------------------

create function public.create_session(p_token_hash text) returns uuid
language sql set search_path = '' as $$
  insert into public.sessions (token_hash) values (p_token_hash) returning id
$$;

create function public.find_session(p_token_hash text) returns uuid
language sql stable set search_path = '' as $$
  select id from public.sessions where token_hash = p_token_hash and expires_at > now()
$$;

-- Cases -----------------------------------------------------------------

-- Locks the case. Returns 'ok', 'not_found' or 'closed' (evidence can no longer change).
create function public.lock_case(p_session_id uuid, p_case_id uuid) returns text
language plpgsql set search_path = '' as $$
declare
  v_state text;
begin
  select c.state into v_state
  from public.cases c join public.sessions s on s.id = c.session_id
  where c.id = p_case_id and c.session_id = p_session_id and s.expires_at > now()
  for update of c;
  if not found then return 'not_found'; end if;
  if v_state not in ('baru', 'membaca', 'memeriksa', 'menunggu_bukti', 'menunggu_penjelasan') then
    return 'closed';
  end if;
  return 'ok';
end $$;

-- p_evidence: [{kind, label, storage_path, sha256}] in display order.
create function public.create_case(
  p_session_id uuid, p_scenario text, p_order_date date,
  p_sanctioned_at timestamptz, p_deadline_at timestamptz, p_evidence jsonb
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_case_id uuid;
begin
  insert into public.cases (session_id, scenario, order_date, sanctioned_at, deadline_at)
  values (p_session_id, p_scenario, p_order_date, p_sanctioned_at, p_deadline_at)
  returning id into v_case_id;

  insert into public.evidence (case_id, position, kind, label, storage_path, sha256)
  select v_case_id, item.n, item.value ->> 'kind', item.value ->> 'label',
    item.value ->> 'storage_path', item.value ->> 'sha256'
  from jsonb_array_elements(p_evidence) with ordinality as item (value, n);
  return v_case_id;
end $$;

-- Everything the case screen needs, or null when the case is not this session's.
create function public.get_case(p_session_id uuid, p_case_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'scenario', c.scenario, 'state', c.state, 'notice', c.notice,
    'order_date', c.order_date, 'sanctioned_at', c.sanctioned_at,
    'deadline_at', c.deadline_at, 'version', c.version,
    'evidence', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'kind', e.kind, 'label', e.label,
        'read_status', e.read_status, 'read_source', e.read_source,
        'read_model', e.read_model, 'read_at', e.read_at,
        'facts', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', f.id, 'type', f.type, 'statement', f.statement,
            'occurred_at', f.occurred_at, 'order_code', f.order_code, 'place', f.place,
            'source_text', f.source_text, 'confidence', f.confidence
          ) order by f.occurred_at, f.id)
          from public.facts f where f.evidence_id = e.id), '[]')
      ) order by e.position)
      from public.evidence e where e.case_id = c.id), '[]'),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'step_no', a.step_no, 'tool', a.tool, 'summary', a.summary, 'reason', a.reason,
        'status', a.status, 'duration_ms', a.duration_ms, 'created_at', a.created_at
      ) order by a.step_no)
      from public.agent_steps a where a.case_id = c.id), '[]')
  )
  from public.cases c join public.sessions s on s.id = c.session_id
  where c.id = p_case_id and c.session_id = p_session_id and s.expires_at > now()
$$;

-- Returns 'ok', 'not_found', 'closed' or 'too_many' (10 added files per case).
create function public.add_evidence(
  p_session_id uuid, p_case_id uuid, p_evidence_id uuid,
  p_kind text, p_label text, p_storage_path text, p_sha256 text
) returns text
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
begin
  if v_result <> 'ok' then return v_result; end if;
  if (select count(*) from public.evidence
      where case_id = p_case_id and storage_path like 'cases/%') >= 10 then
    return 'too_many';
  end if;
  insert into public.evidence (id, case_id, position, kind, label, storage_path, sha256)
  select p_evidence_id, p_case_id, coalesce(max(position), 0) + 1,
    p_kind, p_label, p_storage_path, p_sha256
  from public.evidence where case_id = p_case_id;
  update public.cases set version = version + 1 where id = p_case_id;
  return 'ok';
end $$;

-- Readings --------------------------------------------------------------

-- Claims one image. result: 'ok', 'not_found', 'closed', 'already_read' or 'busy'.
create function public.start_reading(
  p_session_id uuid, p_case_id uuid, p_evidence_id uuid, p_reread boolean
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
  v_evidence public.evidence;
  v_case public.cases;
begin
  if v_result <> 'ok' then return jsonb_build_object('result', v_result); end if;
  select * into v_evidence from public.evidence
  where id = p_evidence_id and case_id = p_case_id;
  if not found then return jsonb_build_object('result', 'not_found'); end if;
  -- A claim older than 5 minutes belongs to a request that died.
  if v_evidence.reading_started_at > now() - interval '5 minutes' then
    return jsonb_build_object('result', 'busy');
  end if;
  if v_evidence.read_status = 'read' and not p_reread then
    return jsonb_build_object('result', 'already_read');
  end if;

  update public.evidence set reading_started_at = now() where id = p_evidence_id;
  update public.cases set state = 'membaca' where id = p_case_id and state = 'baru';
  select * into v_case from public.cases where id = p_case_id;
  return jsonb_build_object(
    'result', 'ok', 'kind', v_evidence.kind, 'label', v_evidence.label,
    'storage_path', v_evidence.storage_path, 'sha256', v_evidence.sha256,
    'order_date', v_case.order_date, 'sanctioned_at', v_case.sanctioned_at);
end $$;

create function public.add_agent_step(p_case_id uuid, p_step jsonb, p_status text) returns void
language sql set search_path = '' as $$
  insert into public.agent_steps (case_id, step_no, tool, summary, reason, status, duration_ms)
  select p_case_id, coalesce(max(step_no), 0) + 1, p_step ->> 'tool', p_step ->> 'summary',
    p_step ->> 'reason', p_status, (p_step ->> 'duration_ms')::integer
  from public.agent_steps where case_id = p_case_id
$$;

-- Replaces the facts of one image. Saves the reading and the agent step together.
-- p_notice is set only for the sanction notice. Returns 'ok', 'not_found' or 'closed'.
create function public.save_reading(
  p_session_id uuid, p_case_id uuid, p_evidence_id uuid,
  p_source text, p_model text, p_prompt_version text, p_read_at timestamptz,
  p_notice jsonb, p_facts jsonb, p_step jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
begin
  if v_result <> 'ok' then return v_result; end if;
  update public.evidence
  set read_status = 'read', read_source = p_source, read_model = p_model,
    prompt_version = p_prompt_version, read_at = p_read_at, reading_started_at = null
  where id = p_evidence_id and case_id = p_case_id;
  if not found then return 'not_found'; end if;

  delete from public.facts where evidence_id = p_evidence_id;
  insert into public.facts
    (evidence_id, type, statement, occurred_at, order_code, place, source_text, confidence)
  select p_evidence_id, f.type, f.statement, f.occurred_at, f.order_code, f.place,
    f.source_text, f.confidence
  from jsonb_to_recordset(p_facts) as f (type text, statement text, occurred_at timestamptz,
    order_code text, place text, source_text text, confidence text);

  perform public.add_agent_step(p_case_id, p_step, 'done');
  update public.cases
  set notice = coalesce(p_notice, notice),
    version = version + 1,
    state = case
      when state = 'membaca' and not exists (
        select 1 from public.evidence where case_id = p_case_id and read_status <> 'read')
      then 'memeriksa' else state end
  where id = p_case_id;
  return 'ok';
end $$;

-- Ends a claim without a new reading. An earlier reading stays in place.
create function public.fail_reading(
  p_session_id uuid, p_case_id uuid, p_evidence_id uuid, p_step jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
begin
  if v_result = 'not_found' then return v_result; end if;
  update public.evidence
  set reading_started_at = null,
    read_status = case when read_status = 'read' then 'read' else 'failed' end
  where id = p_evidence_id and case_id = p_case_id;
  if not found then return 'not_found'; end if;
  perform public.add_agent_step(p_case_id, p_step, 'failed');
  return 'ok';
end $$;

-- AI limits -------------------------------------------------------------

-- Counts one AI call before it is made. Nothing is counted when it is refused.
-- Returns 'ok', 'no_session', 'session_limit', 'reread_limit' or 'daily_limit'.
create function public.reserve_ai_call(
  p_session_id uuid, p_model text, p_is_reread boolean,
  p_session_limit integer, p_reread_limit integer, p_daily_limit integer
) returns text
language plpgsql set search_path = '' as $$
declare
  v_session public.sessions;
begin
  select * into v_session from public.sessions
  where id = p_session_id and expires_at > now() for update;
  if not found then return 'no_session'; end if;
  if v_session.ai_calls >= p_session_limit then return 'session_limit'; end if;
  if p_is_reread and v_session.ai_rereads >= p_reread_limit then return 'reread_limit'; end if;
  if p_daily_limit < 1 then return 'daily_limit'; end if;

  insert into public.ai_usage as u (day, model, call_count)
  values (public.ai_usage_day(), p_model, 1)
  on conflict (day, model) do update set call_count = u.call_count + 1
    where u.call_count < p_daily_limit;
  if not found then return 'daily_limit'; end if;

  update public.sessions
  set ai_calls = ai_calls + 1, ai_rereads = ai_rereads + p_is_reread::integer
  where id = p_session_id;
  return 'ok';
end $$;

-- Google said the daily quota is gone, so stop trying this model until tomorrow.
create function public.mark_model_used_up(p_model text, p_daily_limit integer) returns void
language sql set search_path = '' as $$
  insert into public.ai_usage as u (day, model, call_count)
  values (public.ai_usage_day(), p_model, p_daily_limit)
  on conflict (day, model) do update
    set call_count = greatest(u.call_count, excluded.call_count)
$$;

-- Only the server may call these functions.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('ai_usage_day', 'create_session', 'find_session', 'lock_case',
        'create_case', 'get_case', 'add_evidence', 'start_reading', 'add_agent_step',
        'save_reading', 'fail_reading', 'reserve_ai_call', 'mark_model_used_up')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
