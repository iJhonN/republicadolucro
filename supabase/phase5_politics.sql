-- =============================================================================
-- REPÚBLICA DO LUCRO — FASE 5: Política, Cargos, Impostos, Impeachment e Licitações
-- =============================================================================

alter table public.games
  add column if not exists last_mayor_player_id uuid references public.players(id) on delete set null;

alter table public.tenders
  add column if not exists winner_player_id uuid references public.players(id) on delete set null,
  add column if not exists winner_is_npc boolean not null default false,
  add column if not exists award_justification text;

-- -----------------------------------------------------------------------------
-- 1. ELEIÇÕES (PREFEITO, APROVAÇÃO DE JUIZ E IMPEACHMENT)
-- -----------------------------------------------------------------------------

create or replace function public.start_election(
  p_game_id uuid,
  p_office text default 'prefeito'
)
returns public.elections
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_me public.players;
  v_dur interval;
  v_election public.elections;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_office not in ('prefeito', 'juiz', 'impeachment') then
    raise exception 'Tipo de votação inválido.';
  end if;

  select * into v_game from public.games where id = p_game_id;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  if exists (
    select 1 from public.elections
    where game_id = p_game_id and office = p_office and status = 'open'
  ) then
    raise exception 'Já existe uma votação aberta para %.', p_office;
  end if;

  if p_office = 'impeachment' then
    if v_me.office <> 'none' then
      raise exception 'Apenas jogadores da oposição (sem cargo) podem pedir impeachment.';
    end if;
    if not exists (select 1 from public.players where game_id = p_game_id and office = 'prefeito') then
      raise exception 'Não há Prefeito no cargo para sofrer impeachment.';
    end if;
  end if;

  -- Na Noite de Jogo: 3 min (pode encerrar antes); no modo casual: 24h
  v_dur := case when v_game.live_mode then interval '3 minutes' else interval '24 hours' end;

  insert into public.elections (game_id, office, closes_at, status)
  values (p_game_id, p_office, now() + v_dur, 'open')
  returning * into v_election;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'politics',
    case p_office
      when 'prefeito' then 'Eleições abertas para Prefeito!'
      when 'juiz' then 'Votação aberta para Juiz!'
      else 'PEDIDO DE IMPEACHMENT PROTOCOLADO!'
    end,
    v_me.display_name || ' abriu a urna de ' || p_office || '. Todos os cidadãos podem votar!'
  );

  return v_election;
end;
$$;

create or replace function public.cast_vote(
  p_election_id uuid,
  p_candidate_player_id uuid
)
returns public.votes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_el public.elections;
  v_game public.games;
  v_voter public.players;
  v_cand public.players;
  v_vote public.votes;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_el from public.elections where id = p_election_id for update;
  if v_el.id is null or v_el.status <> 'open' then raise exception 'Votação encerrada.'; end if;

  select * into v_game from public.games where id = v_el.game_id;
  select * into v_voter from public.players where game_id = v_el.game_id and user_id = v_uid;
  if v_voter.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_cand from public.players where id = p_candidate_player_id and game_id = v_el.game_id;
  if v_cand.id is null then raise exception 'Candidato inválido.'; end if;

  -- Regra: Prefeito não pode se reeleger imediatamente
  if v_el.office = 'prefeito' and v_game.last_mayor_player_id = v_cand.id then
    raise exception '% não pode se reeleger em seguida!', v_cand.display_name;
  end if;

  -- Regra: Ninguém vota em causa própria no impeachment
  if v_el.office = 'impeachment' and v_voter.office = 'prefeito' then
    raise exception 'O Prefeito não pode votar no próprio impeachment.';
  end if;

  insert into public.votes (election_id, voter_player_id, candidate_player_id)
  values (v_el.id, v_voter.id, v_cand.id)
  on conflict (election_id, voter_player_id)
  do update set candidate_player_id = excluded.candidate_player_id
  returning * into v_vote;

  return v_vote;
end;
$$;

create or replace function public.close_election(p_election_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_el public.elections;
  v_game public.games;
  v_winner record;
  v_mayor public.players;
  v_yes_votes int := 0;
  v_total_voters int := 0;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_el from public.elections where id = p_election_id for update;
  if v_el.id is null or v_el.status <> 'open' then raise exception 'Votação já encerrada.'; end if;

  select * into v_game from public.games where id = v_el.game_id for update;

  if v_el.closes_at > now() and v_game.host_id <> v_uid then
    raise exception 'Aguarde o fim do prazo (ou peça ao anfitrião para apurar a urna).';
  end if;

  if v_el.office = 'impeachment' then
    select * into v_mayor from public.players where game_id = v_el.game_id and office = 'prefeito' limit 1;
    if v_mayor.id is null then
      update public.elections set status = 'closed' where id = v_el.id;
      return jsonb_build_object('closed', true, 'impeached', false);
    end if;

    -- Votos apontando para o próprio prefeito = "SIM ao Impeachment"
    select count(*) into v_yes_votes
    from public.votes where election_id = v_el.id and candidate_player_id = v_mayor.id;

    select greatest(1, count(*) - 1) into v_total_voters
    from public.players where game_id = v_el.game_id;

    update public.elections set status = 'closed' where id = v_el.id;

    if v_yes_votes * 2 > v_total_voters then
      update public.players set office = 'none', reputation = greatest(0, reputation - 10) where id = v_mayor.id;
      insert into public.events (game_id, actor_player_id, kind, title, body)
      values (v_el.game_id, v_mayor.id, 'politics', 'IMPEACHMENT APROVADO!',
        v_mayor.display_name || ' perdeu o cargo de Prefeito com ' || v_yes_votes || ' voto(s) a favor (-10 reputação)!');
      return jsonb_build_object('closed', true, 'impeached', true);
    else
      insert into public.events (game_id, actor_player_id, kind, title, body)
      values (v_el.game_id, v_mayor.id, 'politics', 'Impeachment arquivado',
        v_mayor.display_name || ' manteve o cargo de Prefeito.');
      return jsonb_build_object('closed', true, 'impeached', false);
    end if;
  end if;

  -- Apuração normal (Prefeito ou Juiz): em caso de empate, o "voto do povo" (maior reputação) decide!
  select v.candidate_player_id as player_id, pl.display_name, count(*) as vote_count, pl.reputation
  into v_winner
  from public.votes v
  join public.players pl on pl.id = v.candidate_player_id
  where v.election_id = v_el.id
  group by v.candidate_player_id, pl.display_name, pl.reputation
  order by count(*) desc, pl.reputation desc, pl.influence desc
  limit 1;

  if v_winner.player_id is null then
    update public.elections set status = 'closed' where id = v_el.id;
    return jsonb_build_object('closed', true, 'winner', null);
  end if;

  -- Remove quem ocupava o cargo antes
  update public.players set office = 'none' where game_id = v_el.game_id and office = v_el.office;
  update public.players set office = v_el.office, influence = influence + 5 where id = v_winner.player_id;

  if v_el.office = 'prefeito' then
    update public.games set last_mayor_player_id = v_winner.player_id where id = v_el.game_id;
  end if;

  update public.elections
  set status = 'closed', winner_player_id = v_winner.player_id
  where id = v_el.id;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_el.game_id, v_winner.player_id, 'politics',
    case when v_el.office = 'prefeito' then 'Novo Prefeito eleito!' else 'Novo Juiz empossado!' end,
    v_winner.display_name || ' venceu a eleição para ' || v_el.office || ' com ' || v_winner.vote_count || ' voto(s) (+5 influência)!'
  );

  return jsonb_build_object('closed', true, 'winner', v_winner.display_name, 'votes', v_winner.vote_count);
end;
$$;

-- Prefeito indica o Fiscal-Delegado (somente em salas com 4+ jogadores; em 2-3 é NPC)
create or replace function public.appoint_fiscal(p_game_id uuid, p_target_player_id uuid)
returns public.players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mayor public.players;
  v_target public.players;
  v_count int;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select count(*) into v_count from public.players where game_id = p_game_id;
  if v_count < 4 then
    raise exception 'Com menos de 4 jogadores, o Fiscal-Delegado é um NPC imparcial.';
  end if;

  select * into v_mayor from public.players where game_id = p_game_id and user_id = v_uid;
  if v_mayor.id is null or v_mayor.office <> 'prefeito' then
    raise exception 'Apenas o Prefeito pode indicar o Fiscal-Delegado.';
  end if;

  select * into v_target from public.players where id = p_target_player_id and game_id = p_game_id;
  if v_target.id is null or v_target.id = v_mayor.id then
    raise exception 'Escolha outro jogador da sala.';
  end if;

  update public.players set office = 'none' where game_id = p_game_id and office = 'fiscal';
  update public.players set office = 'fiscal', influence = influence + 3 where id = v_target.id returning * into v_target;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_mayor.id, 'politics', 'Fiscal-Delegado nomeado',
    'O Prefeito ' || v_mayor.display_name || ' nomeou ' || v_target.display_name || ' como Fiscal-Delegado.');

  return v_target;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. PREFEITURA: AJUSTAR ALÍQUOTAS DE IMPOSTOS
-- -----------------------------------------------------------------------------

create or replace function public.update_tax_laws(
  p_game_id uuid,
  p_property_tax numeric,
  p_income_tax numeric,
  p_transaction_tax numeric
)
returns public.laws
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mayor public.players;
  v_law public.laws;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_mayor from public.players where game_id = p_game_id and user_id = v_uid;
  if v_mayor.id is null or v_mayor.office <> 'prefeito' then
    raise exception 'Apenas o Prefeito pode alterar as alíquotas de impostos.';
  end if;

  if p_property_tax < 0.01 or p_property_tax > 0.20
     or p_income_tax < 0.01 or p_income_tax > 0.25
     or p_transaction_tax < 0.01 or p_transaction_tax > 0.15 then
    raise exception 'Alíquotas fora dos limites constitucionais (Propriedade 1-20%%, Renda 1-25%%, Transação 1-15%%).';
  end if;

  update public.laws
  set property_tax_rate = p_property_tax,
      income_tax_rate = p_income_tax,
      transaction_tax_rate = p_transaction_tax,
      updated_at = now()
  where game_id = p_game_id
  returning * into v_law;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_mayor.id, 'politics', 'Novas alíquotas de impostos!',
    'Prefeito ' || v_mayor.display_name || ' definiu: Propriedade ' || round(p_property_tax * 100) ||
    '%, Renda ' || round(p_income_tax * 100) || '%, Transações ' || round(p_transaction_tax * 100) || '%.'
  );

  return v_law;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. LICITAÇÕES DE OBRAS PÚBLICAS (EDITAL -> PROPOSTAS SECRETAS -> HOMOLOGAÇÃO)
-- -----------------------------------------------------------------------------

create or replace function public.create_tender(
  p_game_id uuid,
  p_work_type text,
  p_district text default null,
  p_budget_cap bigint default 8000,
  p_deadline_days int default 3
)
returns public.tenders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_mayor public.players;
  v_dur interval;
  v_tender public.tenders;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_work_type not in ('asfalto', 'hospital', 'escola', 'porto', 'estadio') then
    raise exception 'Obra inválida.';
  end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;

  select * into v_mayor from public.players where game_id = p_game_id and user_id = v_uid;
  if v_mayor.id is null or v_mayor.office <> 'prefeito' then
    raise exception 'Apenas o Prefeito pode publicar editais de licitação.';
  end if;

  if p_budget_cap < 2000 or p_budget_cap > v_game.treasury then
    raise exception 'Orçamento deve ficar entre R$ 2.000 e o saldo do Cofre Público (R$ %).', v_game.treasury;
  end if;

  v_dur := case when v_game.live_mode then interval '4 minutes' else interval '24 hours' end;

  insert into public.tenders (game_id, created_by, work_type, district, budget_cap, deadline_days, closes_at, status)
  values (p_game_id, v_mayor.id, p_work_type, p_district, p_budget_cap, greatest(1, least(10, coalesce(p_deadline_days, 3))), now() + v_dur, 'open')
  returning * into v_tender;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_mayor.id, 'tender', 'Edital de Licitação publicado!',
    'Prefeitura abriu licitação para obra de ' || upper(p_work_type) || ' com teto de R$ ' || p_budget_cap || '. Propostas secretas abertas!'
  );

  return v_tender;
end;
$$;

create or replace function public.submit_proposal(
  p_tender_id uuid,
  p_price bigint,
  p_quality text,
  p_duration_days int
)
returns public.proposals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_t public.tenders;
  v_me public.players;
  v_price_score numeric;
  v_qual_score numeric;
  v_time_score numeric;
  v_total_score numeric(6,2);
  v_prop public.proposals;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_quality not in ('baixa', 'media', 'alta') then raise exception 'Qualidade inválida.'; end if;

  select * into v_t from public.tenders where id = p_tender_id;
  if v_t.id is null or v_t.status <> 'open' or v_t.closes_at <= now() then
    raise exception 'Edital encerrado para propostas.';
  end if;

  select * into v_me from public.players where game_id = v_t.game_id and user_id = v_uid;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  -- Regra: Prefeito e Fiscal não podem concorrer diretamente
  if v_me.office in ('prefeito', 'fiscal') then
    raise exception 'Prefeito e Fiscal-Delegado não podem concorrer em licitações.';
  end if;

  if p_price <= 0 or p_price > v_t.budget_cap then
    raise exception 'Preço deve ser até o teto do edital (R$ %).', v_t.budget_cap;
  end if;

  -- Nota: 50% preço + 30% qualidade + 20% prazo
  v_price_score := greatest(0, least(100, (1.0 - (p_price::numeric / greatest(1, v_t.budget_cap)) * 0.5) * 100));
  v_qual_score := case p_quality when 'alta' then 100 when 'media' then 75 else 40 end;
  v_time_score := greatest(20, least(100, (v_t.deadline_days::numeric / greatest(1, p_duration_days)) * 80));
  v_total_score := round((v_price_score * 0.50 + v_qual_score * 0.30 + v_time_score * 0.20)::numeric, 2);

  insert into public.proposals (tender_id, player_id, price, quality, duration_days, score)
  values (v_t.id, v_me.id, p_price, p_quality, greatest(1, p_duration_days), v_total_score)
  on conflict (tender_id, player_id)
  do update set price = excluded.price, quality = excluded.quality, duration_days = excluded.duration_days, score = excluded.score
  returning * into v_prop;

  return v_prop;
end;
$$;

-- Homologar licitação (concorre automaticamente com Construtora NPC; escolher fora da melhor nota gera pista oculta!)
create or replace function public.award_tender(
  p_tender_id uuid,
  p_chosen_proposal_id uuid default null,
  p_justification text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_t public.tenders;
  v_game public.games;
  v_mayor public.players;
  v_best public.proposals;
  v_chosen public.proposals;
  v_winner public.players;
  v_npc_score numeric := 68.50;
  v_npc_price bigint;
  v_material_cost bigint;
  v_profit bigint;
  v_secret_id uuid;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_t from public.tenders where id = p_tender_id for update;
  if v_t.id is null or v_t.status <> 'open' then raise exception 'Licitação já encerrada.'; end if;

  select * into v_game from public.games where id = v_t.game_id for update;
  select * into v_mayor from public.players where game_id = v_t.game_id and user_id = v_uid;

  if v_mayor.id is null or (v_mayor.office <> 'prefeito' and v_game.host_id <> v_uid) then
    raise exception 'Apenas o Prefeito (ou o anfitrião) pode homologar esta licitação.';
  end if;

  -- Melhor proposta entre os jogadores
  select * into v_best from public.proposals where tender_id = v_t.id order by score desc, price asc limit 1;

  if p_chosen_proposal_id is not null then
    select * into v_chosen from public.proposals where id = p_chosen_proposal_id and tender_id = v_t.id;
  else
    v_chosen := v_best;
  end if;

  -- Se não houver proposta de jogador OU a Construtora NPC tiver nota superior à melhor proposta (e o prefeito não forçou outra)
  if v_chosen.id is null or (p_chosen_proposal_id is null and v_chosen.score < v_npc_score) then
    v_npc_price := round(v_t.budget_cap * 0.85)::bigint;
    update public.games set treasury = greatest(0, treasury - v_npc_price) where id = v_game.id;
    update public.tenders set status = 'completed', winner_is_npc = true, closes_at = now() where id = v_t.id;

    insert into public.events (game_id, kind, title, body)
    values (v_game.id, 'tender', 'Construtora NPC venceu a licitação!',
      'A obra de ' || upper(v_t.work_type) || ' foi entregue pela Construtora Municipal por R$ ' || v_npc_price || '.');

    return jsonb_build_object('winner', 'Construtora NPC', 'price', v_npc_price);
  end if;

  -- Se o prefeito escolheu proposta com nota MENOR que a melhor, gera PISTA OCULTA de favorecimento!
  if v_best.id is not null and v_chosen.id <> v_best.id then
    if trim(coalesce(p_justification, '')) = '' then
      raise exception 'Para homologar uma proposta fora da 1ª colocação, informe uma justificativa.';
    end if;

    insert into public.secret_acts (game_id, actor_player_id, kind, amount, details)
    values (
      v_game.id, v_mayor.id, 'rigged_tender', v_chosen.price,
      jsonb_build_object('tender_id', v_t.id, 'chosen_proposal', v_chosen.id, 'justification', p_justification)
    )
    returning id into v_secret_id;

    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values (
      v_game.id, v_secret_id,
      'Licitação de ' || upper(v_t.work_type) || ' homologada fora da melhor nota por ' || v_mayor.display_name || '.',
      false
    );
  end if;

  -- Paga o vencedor do Cofre Público (lucro líquido após custo de material conforme qualidade)
  select * into v_winner from public.players where id = v_chosen.player_id for update;
  v_material_cost := round(v_chosen.price * case v_chosen.quality when 'alta' then 0.65 when 'media' then 0.50 else 0.30 end)::bigint;
  v_profit := greatest(0, v_chosen.price - v_material_cost);

  update public.games set treasury = greatest(0, treasury - v_chosen.price) where id = v_game.id;
  update public.players
  set balance = balance + v_profit,
      influence = influence + 4,
      reputation = least(100, reputation + case when v_chosen.quality = 'alta' then 3 when v_chosen.quality = 'baixa' then -3 else 1 end)
  where id = v_winner.id;

  update public.tenders
  set status = 'completed',
      winner_proposal_id = v_chosen.id,
      winner_player_id = v_winner.id,
      award_justification = p_justification,
      closes_at = now()
  where id = v_t.id;

  insert into public.transactions (game_id, to_player_id, amount, kind, description)
  values (v_game.id, v_winner.id, v_profit, 'tender_profit', 'Lucro líquido da obra ' || upper(v_t.work_type));

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_game.id, v_winner.id, 'tender', 'Obra homologada e entregue!',
    v_winner.display_name || ' venceu a licitação de ' || upper(v_t.work_type) ||
    ' (nota ' || v_chosen.score || ', qualidade ' || v_chosen.quality || ') e lucrou R$ ' || v_profit || ' líquidos!'
  );

  return jsonb_build_object('winner', v_winner.display_name, 'score', v_chosen.score, 'profit', v_profit);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. SEGURANÇA & REALTIME
-- -----------------------------------------------------------------------------

revoke execute on function public.start_election(uuid, text) from public, anon;
grant execute on function public.start_election(uuid, text) to authenticated;

revoke execute on function public.cast_vote(uuid, uuid) from public, anon;
grant execute on function public.cast_vote(uuid, uuid) to authenticated;

revoke execute on function public.close_election(uuid) from public, anon;
grant execute on function public.close_election(uuid) to authenticated;

revoke execute on function public.appoint_fiscal(uuid, uuid) from public, anon;
grant execute on function public.appoint_fiscal(uuid, uuid) to authenticated;

revoke execute on function public.update_tax_laws(uuid, numeric, numeric, numeric) from public, anon;
grant execute on function public.update_tax_laws(uuid, numeric, numeric, numeric) to authenticated;

revoke execute on function public.create_tender(uuid, text, text, bigint, int) from public, anon;
grant execute on function public.create_tender(uuid, text, text, bigint, int) to authenticated;

revoke execute on function public.submit_proposal(uuid, bigint, text, int) from public, anon;
grant execute on function public.submit_proposal(uuid, bigint, text, int) to authenticated;

revoke execute on function public.award_tender(uuid, uuid, text) from public, anon;
grant execute on function public.award_tender(uuid, uuid, text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'elections') then
    alter publication supabase_realtime add table public.elections;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'laws') then
    alter publication supabase_realtime add table public.laws;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'tenders') then
    alter publication supabase_realtime add table public.tenders;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'proposals') then
    alter publication supabase_realtime add table public.proposals;
  end if;
end $$;
