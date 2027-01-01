-- Phase 3: writing, approving and sending the appeal, and the simulated reply.
-- See SPEC.md sections 4.3, 4.4, 8 and 9.
-- The changed tables are still empty, so the new required columns need no default.

alter table public.drafts
  -- The exact letter the driver sees. This text is approved, hashed and sent.
  add column body text not null,
  add constraint drafts_hash_matches_body
    check (hash = encode(sha256(convert_to(body, 'UTF8')), 'hex'));

alter table public.cases
  -- The draft on the screen. Null when there is none, or when it was discarded.
  add column current_draft_id uuid,
  -- Set while the AI writes, so two fast taps do not pay for two drafts.
  add column writing_started_at timestamptz,
  add constraint cases_current_draft_fkey
    foreign key (current_draft_id, id) references public.drafts (id, case_id);

alter table public.submissions
  add column sent_text text not null,
  add column sent_hash text not null,
  add column rating text not null check (rating in ('kuat', 'belum_jelas', 'lemah')),
  add column stage text not null default 'sent'
    check (stage in ('sent', 'reviewing', 'answered')),
  add constraint submissions_hash_matches_text
    check (sent_hash = encode(sha256(convert_to(sent_text, 'UTF8')), 'hex')),
  add constraint submissions_reply_when_answered
    check ((stage = 'answered') = (reply is not null)
      and (reply is null) = (replied_at is null));

-- Locks the case of this session. The id is null when it is not found.
create function public.lock_own_case(p_session_id uuid, p_case_id uuid) returns public.cases
language plpgsql set search_path = '' as $$
declare
  v_case public.cases;
begin
  select c.* into v_case
  from public.cases c join public.sessions s on s.id = c.session_id
  where c.id = p_case_id and c.session_id = p_session_id and s.expires_at > now()
  for update of c;
  return v_case;
end $$;

-- The draft, its approval and the submission. Null when the case is not this session's.
create function public.get_appeal(p_session_id uuid, p_case_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'draft', (
      select jsonb_build_object('id', d.id, 'version', d.version, 'content', d.content,
        'body', d.body, 'hash', d.hash, 'created_by', d.created_by)
      from public.drafts d where d.id = c.current_draft_id and d.case_id = c.id),
    'submission', (
      select jsonb_build_object('sent_at', b.sent_at, 'sent_text', b.sent_text,
        'rating', b.rating, 'stage', b.stage, 'reply', b.reply, 'replied_at', b.replied_at)
      from public.submissions b where b.case_id = c.id)
  )
  from public.cases c join public.sessions s on s.id = c.session_id
  where c.id = p_case_id and c.session_id = p_session_id and s.expires_at > now()
$$;

-- Writing ---------------------------------------------------------------

-- Claims the writing. result: 'ok', 'not_found', 'closed', 'not_ready', 'expired',
-- 'already_written' or 'busy'.
create function public.start_writing(p_session_id uuid, p_case_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
begin
  if v_case.id is null then return jsonb_build_object('result', 'not_found'); end if;
  if v_case.state = 'menunggu_persetujuan' then
    return jsonb_build_object('result', 'already_written');
  end if;
  if v_case.state in ('terkirim', 'dijawab', 'dibatalkan') then
    return jsonb_build_object('result', 'closed');
  end if;
  -- A claim older than 5 minutes belongs to a request that died.
  if v_case.state = 'menulis' and v_case.writing_started_at > now() - interval '5 minutes' then
    return jsonb_build_object('result', 'busy');
  end if;
  if v_case.state not in ('memeriksa', 'menulis') or v_case.rating is null
    or v_case.open_question is not null
    or v_case.checked_version is distinct from v_case.version then
    return jsonb_build_object('result', 'not_ready');
  end if;
  if now() > v_case.deadline_at then return jsonb_build_object('result', 'expired'); end if;

  update public.cases set state = 'menulis', writing_started_at = now() where id = p_case_id;
  return jsonb_build_object('result', 'ok', 'version', v_case.version);
end $$;

-- Frees the claim after a failure. The case can be changed again.
create function public.cancel_writing(p_session_id uuid, p_case_id uuid) returns void
language sql set search_path = '' as $$
  update public.cases set state = 'memeriksa', writing_started_at = null
  where id = p_case_id and session_id = p_session_id and state = 'menulis'
$$;

create function public.add_draft(
  p_case_id uuid, p_content jsonb, p_body text, p_hash text, p_created_by text
) returns void
language plpgsql set search_path = '' as $$
declare
  v_draft_id uuid;
begin
  insert into public.drafts (case_id, version, content, body, hash, created_by)
  select p_case_id, coalesce(max(version), 0) + 1, p_content, p_body, p_hash, p_created_by
  from public.drafts where case_id = p_case_id
  returning id into v_draft_id;
  update public.cases
  set current_draft_id = v_draft_id, state = 'menunggu_persetujuan', writing_started_at = null
  where id = p_case_id;
end $$;

-- Saves the draft the agent wrote. Returns 'ok', 'not_found' or 'stale'.
create function public.save_draft(
  p_session_id uuid, p_case_id uuid, p_version integer,
  p_content jsonb, p_body text, p_hash text, p_step jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
begin
  if v_case.id is null then return 'not_found'; end if;
  if v_case.state <> 'menulis' or v_case.version <> p_version then return 'stale'; end if;
  perform public.add_draft(p_case_id, p_content, p_body, p_hash, 'agent');
  perform public.add_agent_step(p_case_id, p_step, 'waiting');
  return 'ok';
end $$;

create function public.revoke_approvals(p_case_id uuid) returns void
language sql set search_path = '' as $$
  update public.approvals set revoked_at = now()
  where case_id = p_case_id and revoked_at is null
$$;

-- Saves the driver's changes as a new draft and cancels every earlier approval.
-- p_statements: [{id, text}], one for each text he wrote himself.
-- Returns 'ok', 'not_found', 'closed' or 'stale' (he edited an older draft).
create function public.edit_draft(
  p_session_id uuid, p_case_id uuid, p_draft_id uuid,
  p_content jsonb, p_body text, p_hash text, p_statements jsonb, p_step jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
begin
  if v_case.id is null then return 'not_found'; end if;
  if v_case.state <> 'menunggu_persetujuan' then return 'closed'; end if;
  if v_case.current_draft_id is distinct from p_draft_id then return 'stale'; end if;
  insert into public.statements (id, case_id, item_id, question, choice, answer)
  select t.id, p_case_id, 'draft', 'Diubah driver di surat', 'text', t.text
  from jsonb_to_recordset(p_statements) as t (id uuid, text text);
  perform public.revoke_approvals(p_case_id);
  perform public.add_draft(p_case_id, p_content, p_body, p_hash, 'driver');
  perform public.add_agent_step(p_case_id, p_step, 'done');
  return 'ok';
end $$;

-- "Kembali ke kasus": throws the draft and its approval away, so evidence can be added.
-- Returns 'ok', 'not_found' or 'closed'.
create function public.reopen_case(p_session_id uuid, p_case_id uuid) returns text
language plpgsql set search_path = '' as $$
declare
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
begin
  if v_case.id is null then return 'not_found'; end if;
  if v_case.state <> 'menunggu_persetujuan' then return 'closed'; end if;
  perform public.revoke_approvals(p_case_id);
  update public.cases set state = 'memeriksa', current_draft_id = null where id = p_case_id;
  return 'ok';
end $$;

-- "Batalkan": ends the case. Nothing is sent, so the appeal stays unused.
-- Returns 'ok', 'not_found' or 'already_sent'.
create function public.cancel_case(p_session_id uuid, p_case_id uuid) returns text
language plpgsql set search_path = '' as $$
declare
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
begin
  if v_case.id is null then return 'not_found'; end if;
  if exists (select 1 from public.submissions where case_id = p_case_id) then
    return 'already_sent';
  end if;
  perform public.revoke_approvals(p_case_id);
  update public.cases
  set state = 'dibatalkan', current_draft_id = null, open_question = null,
    writing_started_at = null
  where id = p_case_id;
  return 'ok';
end $$;

-- Sending ---------------------------------------------------------------

-- The driver approves one exact text. Returns 'ok', 'not_found', 'closed',
-- 'changed' (he saw another text) or 'expired'.
create function public.approve_draft(
  p_session_id uuid, p_case_id uuid, p_draft_id uuid, p_hash text
) returns text
language plpgsql set search_path = '' as $$
declare
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
begin
  if v_case.id is null then return 'not_found'; end if;
  if v_case.state <> 'menunggu_persetujuan' then return 'closed'; end if;
  if v_case.current_draft_id is distinct from p_draft_id or not exists (
    select 1 from public.drafts where id = p_draft_id and case_id = p_case_id and hash = p_hash
  ) then
    return 'changed';
  end if;
  if now() > v_case.deadline_at then return 'expired'; end if;
  perform public.revoke_approvals(p_case_id);
  insert into public.approvals (case_id, draft_id, draft_hash) values (p_case_id, p_draft_id, p_hash);
  return 'ok';
end $$;

-- The only way to send. p_hash is the hash of the text on the driver's screen.
-- Returns 'ok' (also when it was sent before), 'not_found', 'closed',
-- 'not_approved', 'changed' or 'expired'.
create function public.send_appeal(
  p_session_id uuid, p_case_id uuid, p_hash text, p_step jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  -- The lock makes a second send wait here, until the first one is finished.
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
  v_draft public.drafts;
begin
  if v_case.id is null then return 'not_found'; end if;
  if exists (select 1 from public.submissions where case_id = p_case_id) then return 'ok'; end if;
  if v_case.state = 'dibatalkan' then return 'closed'; end if;

  select d.* into v_draft
  from public.drafts d join public.approvals a on a.draft_id = d.id and a.case_id = d.case_id
  where d.id = v_case.current_draft_id and d.case_id = p_case_id
    and a.revoked_at is null and a.draft_hash = d.hash;
  if not found or v_case.state <> 'menunggu_persetujuan' then return 'not_approved'; end if;
  if v_draft.hash <> p_hash then return 'changed'; end if;
  if now() > v_case.deadline_at then return 'expired'; end if;

  insert into public.submissions (case_id, draft_id, sent_text, sent_hash, rating)
  values (p_case_id, v_draft.id, v_draft.body, v_draft.hash, v_case.rating);
  update public.cases set state = 'terkirim' where id = p_case_id;
  perform public.add_agent_step(p_case_id, p_step, 'done');
  return 'ok';
end $$;

-- "Majukan waktu simulasi": moves one step from the stage on the screen, so a double
-- tap moves only once. p_reply is used only for the last step.
-- Returns 'ok', 'not_found' or 'not_sent'.
create function public.advance_simulation(
  p_session_id uuid, p_case_id uuid, p_from text, p_reply jsonb
) returns text
language plpgsql set search_path = '' as $$
declare
  v_case public.cases := public.lock_own_case(p_session_id, p_case_id);
begin
  if v_case.id is null then return 'not_found'; end if;
  if not exists (select 1 from public.submissions where case_id = p_case_id) then
    return 'not_sent';
  end if;
  if p_from = 'sent' then
    update public.submissions set stage = 'reviewing' where case_id = p_case_id and stage = 'sent';
  elsif p_from = 'reviewing' then
    update public.submissions set stage = 'answered', reply = p_reply, replied_at = now()
    where case_id = p_case_id and stage = 'reviewing';
    if found then update public.cases set state = 'dijawab' where id = p_case_id; end if;
  end if;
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
      and p.proname in ('lock_own_case', 'get_appeal', 'start_writing', 'cancel_writing',
        'add_draft', 'save_draft', 'revoke_approvals', 'edit_draft', 'reopen_case',
        'cancel_case', 'approve_draft', 'send_appeal', 'advance_simulation')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
