-- Phase 2: checks, rating, questions to the driver and who chose each step.
-- See SPEC.md sections 5, 7 and 10.

alter table public.cases
  -- The version the last check looked at. Another version means: check again.
  add column checked_version integer,
  -- Set while a check runs, so two requests do not pay for two AI calls.
  add column check_started_at timestamptz,
  -- Items the driver was already asked about. Never ask twice, at most 3 questions.
  add column asked_items text[] not null default '{}' check (cardinality(asked_items) <= 3),
  -- {item, kind, evidence_count}, or null when nothing is being asked.
  add column open_question jsonb;

alter table public.statements
  add column item_id text not null,
  -- none: "Saya tidak punya". yes and no answer a yes-or-no question.
  add column choice text not null check (choice in ('none', 'text', 'yes', 'no'));

alter table public.agent_steps
  -- Who chose the next step. Empty for steps that choose nothing.
  -- rule: "Dipilih oleh aturan aplikasi". mock: development only.
  add column decided_by text check (decided_by in ('ai', 'saved', 'rule', 'mock')),
  add column decided_model text;

-- Changed functions. Their arguments stay the same, so their permissions do too.

create or replace function public.add_agent_step(p_case_id uuid, p_step jsonb, p_status text)
returns void
language sql set search_path = '' as $$
  insert into public.agent_steps
    (case_id, step_no, tool, summary, reason, status, duration_ms, decided_by, decided_model)
  select p_case_id, coalesce(max(step_no), 0) + 1, p_step ->> 'tool', p_step ->> 'summary',
    p_step ->> 'reason', p_status, (p_step ->> 'duration_ms')::integer,
    p_step ->> 'decided_by', p_step ->> 'decided_model'
  from public.agent_steps where case_id = p_case_id
$$;

-- Now also returns 'duplicate' when this case already has the same image.
create or replace function public.add_evidence(
  p_session_id uuid, p_case_id uuid, p_evidence_id uuid,
  p_kind text, p_label text, p_storage_path text, p_sha256 text
) returns text
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
begin
  if v_result <> 'ok' then return v_result; end if;
  if exists (select 1 from public.evidence where case_id = p_case_id and sha256 = p_sha256) then
    return 'duplicate';
  end if;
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

create or replace function public.get_case(p_session_id uuid, p_case_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'scenario', c.scenario, 'state', c.state, 'notice', c.notice,
    'order_date', c.order_date, 'sanctioned_at', c.sanctioned_at,
    'deadline_at', c.deadline_at, 'version', c.version,
    'rule_code', c.rule_code, 'rating', c.rating,
    'checked', c.checked_version is not null and c.checked_version = c.version,
    'asked_items', to_jsonb(c.asked_items), 'open_question', c.open_question,
    'evidence', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'kind', e.kind, 'label', e.label, 'sha256', e.sha256,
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
    'checks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item', k.item_id, 'result', k.result, 'reason', k.reason,
        'evidence_ids', to_jsonb(k.evidence_ids)
      ) order by k.item_id)
      from public.checks k where k.case_id = c.id), '[]'),
    'statements', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'item', t.item_id, 'question', t.question,
        'choice', t.choice, 'answer', t.answer
      ) order by t.created_at, t.id)
      from public.statements t where t.case_id = c.id), '[]'),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'step_no', a.step_no, 'tool', a.tool, 'summary', a.summary, 'reason', a.reason,
        'status', a.status, 'duration_ms', a.duration_ms, 'created_at', a.created_at,
        'decided_by', a.decided_by, 'decided_model', a.decided_model
      ) order by a.step_no)
      from public.agent_steps a where a.case_id = c.id), '[]')
  )
  from public.cases c join public.sessions s on s.id = c.session_id
  where c.id = p_case_id and c.session_id = p_session_id and s.expires_at > now()
$$;

-- New functions ---------------------------------------------------------

-- The storage path of one image, or null when it is not this session's.
create function public.get_evidence_file(p_session_id uuid, p_case_id uuid, p_evidence_id uuid)
returns text
language sql stable set search_path = '' as $$
  select e.storage_path
  from public.evidence e
    join public.cases c on c.id = e.case_id
    join public.sessions s on s.id = c.session_id
  where e.id = p_evidence_id and c.id = p_case_id and c.session_id = p_session_id
    and s.expires_at > now()
$$;

-- Claims the check. result: 'ok', 'not_found', 'closed', 'not_ready',
-- 'already_checked' or 'busy'.
create function public.start_check(p_session_id uuid, p_case_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
  v_case public.cases;
begin
  if v_result <> 'ok' then return jsonb_build_object('result', v_result); end if;
  select * into v_case from public.cases where id = p_case_id;
  if v_case.state in ('baru', 'membaca') or v_case.notice is null then
    return jsonb_build_object('result', 'not_ready');
  end if;
  if v_case.checked_version = v_case.version then
    return jsonb_build_object('result', 'already_checked');
  end if;
  -- A claim older than 5 minutes belongs to a request that died.
  if v_case.check_started_at > now() - interval '5 minutes' then
    return jsonb_build_object('result', 'busy');
  end if;
  update public.cases set check_started_at = now() where id = p_case_id;
  return jsonb_build_object('result', 'ok', 'version', v_case.version);
end $$;

-- Frees the claim after a failure.
create function public.cancel_check(p_session_id uuid, p_case_id uuid) returns void
language sql set search_path = '' as $$
  update public.cases set check_started_at = null
  where id = p_case_id and session_id = p_session_id
$$;

-- Saves the checks, the rating, the next step and the work trail together.
-- p_checks: [{item, result, reason, evidence_ids}]. p_question: {item, kind, evidence_count}
-- or null. p_steps: agent steps, each with a status.
-- Returns 'ok', 'not_found', 'closed' or 'stale' (the case changed during the check).
create function public.save_check(
  p_session_id uuid, p_case_id uuid, p_version integer, p_rule_code text, p_rating text,
  p_checks jsonb, p_question jsonb, p_steps jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
  v_case public.cases;
  v_step jsonb;
  v_is_new boolean;
begin
  if v_result <> 'ok' then return v_result; end if;
  select * into v_case from public.cases where id = p_case_id;
  if v_case.version <> p_version then
    update public.cases set check_started_at = null where id = p_case_id;
    return 'stale';
  end if;

  -- The same open question may stay open. A closed one may never come back.
  v_is_new := p_question is not null
    and (p_question ->> 'item') is distinct from (v_case.open_question ->> 'item');
  if v_is_new and (p_question ->> 'item') = any (v_case.asked_items) then
    raise exception 'item was already asked';
  end if;

  delete from public.checks where case_id = p_case_id;
  insert into public.checks (case_id, item_id, result, reason, evidence_ids)
  select p_case_id, k.item, k.result, k.reason, k.evidence_ids
  from jsonb_to_recordset(p_checks)
    as k (item text, result text, reason text, evidence_ids uuid[]);

  for v_step in select value from jsonb_array_elements(p_steps) with ordinality order by ordinality
  loop
    perform public.add_agent_step(p_case_id, v_step, v_step ->> 'status');
  end loop;

  update public.cases
  set rule_code = p_rule_code, rating = p_rating, open_question = p_question,
    asked_items = case when v_is_new then asked_items || (p_question ->> 'item') else asked_items end,
    state = case
      when p_question is null then 'memeriksa'
      when p_question ->> 'kind' = 'evidence' then 'menunggu_bukti'
      else 'menunggu_penjelasan' end,
    checked_version = version, check_started_at = null
  where id = p_case_id;
  return 'ok';
end $$;

-- Saves the driver's answer to the open question. The case is checked again after it.
-- Returns 'ok', 'not_found', 'closed' or 'no_question'.
create function public.answer_question(
  p_session_id uuid, p_case_id uuid, p_item text, p_question text,
  p_choice text, p_answer text, p_step jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  v_result text := public.lock_case(p_session_id, p_case_id);
begin
  if v_result <> 'ok' then return v_result; end if;
  update public.cases
  set open_question = null, state = 'memeriksa', version = version + 1
  where id = p_case_id and open_question ->> 'item' = p_item;
  if not found then return 'no_question'; end if;
  insert into public.statements (case_id, item_id, question, choice, answer)
  values (p_case_id, p_item, p_question, p_choice, p_answer);
  perform public.add_agent_step(p_case_id, p_step, 'done');
  return 'ok';
end $$;

-- Only the server may call these functions.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('get_evidence_file', 'start_check', 'cancel_check', 'save_check',
        'answer_question')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
