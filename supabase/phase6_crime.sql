-- =============================================================================
-- REPÚBLICA DO LUCRO — FASE 6: Corrupção, Lavagem, Pistas, Tribunal e Cadeia
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ESQUEMAS DE CORRUPÇÃO (GERA DINHEIRO SUJO / INFLUÊNCIA + PISTAS OCULTAS)
-- -----------------------------------------------------------------------------

create or replace function public.commit_scheme(
  p_game_id uuid,
  p_kind text -- 'embezzle' | 'tax_evasion' | 'bribe'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_me public.players;
  v_amount bigint := 0;
  v_secret_id uuid;
  v_clue text;
  v_msg text;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_kind not in ('embezzle', 'tax_evasion', 'bribe') then
    raise exception 'Esquema inválido.';
  end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  if v_me.in_jail_until is not null and v_me.in_jail_until > now() then
    raise exception 'Você está preso e não pode operar esquemas agora.';
  end if;

  if p_kind = 'embezzle' then
    if v_me.office <> 'prefeito' then
      raise exception 'Apenas o Prefeito tem acesso ao Cofre Público para desvio de verba.';
    end if;
    v_amount := least(8000::bigint, round(v_game.treasury * 0.20)::bigint);
    if v_amount < 1000 then
      raise exception 'Cofre Público muito baixo para desviar verba.';
    end if;

    update public.games set treasury = treasury - v_amount where id = v_game.id;
    update public.players set dirty_money = dirty_money + v_amount where id = v_me.id;

    insert into public.secret_acts (game_id, actor_player_id, kind, amount)
    values (p_game_id, v_me.id, 'embezzle', v_amount)
    returning id into v_secret_id;

    -- Desvio grande gera 2 pistas ocultas
    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values
      (p_game_id, v_secret_id, 'Nota fiscal fria de R$ ' || v_amount || ' encontrada nas contas da Prefeitura (' || v_me.display_name || ').', false),
      (p_game_id, v_secret_id, 'Transferência suspeita do Cofre Público ligada a ' || v_me.display_name || '.', false);

    v_msg := 'Desviou R$ ' || v_amount || ' em dinheiro sujo do Cofre Público (2 pistas ocultas geradas).';

  elsif p_kind = 'tax_evasion' then
    v_amount := 2200;
    update public.players set dirty_money = dirty_money + v_amount where id = v_me.id;

    insert into public.secret_acts (game_id, actor_player_id, kind, amount)
    values (p_game_id, v_me.id, 'tax_evasion', v_amount)
    returning id into v_secret_id;

    v_clue := 'Caixa dois de R$ ' || v_amount || ' sem declaração fiscal atribuído a ' || v_me.display_name || '.';
    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values (p_game_id, v_secret_id, v_clue, false);

    v_msg := 'Sonegou impostos e embolsou R$ ' || v_amount || ' em dinheiro sujo (1 pista oculta gerada).';

  elsif p_kind = 'bribe' then
    v_amount := 2000;
    if v_me.dirty_money >= v_amount then
      update public.players set dirty_money = dirty_money - v_amount, influence = influence + 6 where id = v_me.id;
    elsif v_me.balance >= v_amount then
      update public.players set balance = balance - v_amount, influence = influence + 6 where id = v_me.id;
    else
      raise exception 'Precisa de R$ 2.000 (limpo ou sujo) para comprar influência.';
    end if;

    insert into public.secret_acts (game_id, actor_player_id, kind, amount)
    values (p_game_id, v_me.id, 'bribe', v_amount)
    returning id into v_secret_id;

    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values (p_game_id, v_secret_id, 'Reunião secreta com mala de R$ 2.000 envolvendo ' || v_me.display_name || '.', false);

    v_msg := 'Comprou influência nos bastidores (+6 Influência, 1 pista oculta gerada).';
  end if;

  insert into public.transactions (game_id, to_player_id, amount, currency, kind, description)
  values (p_game_id, v_me.id, v_amount, 'dirty', p_kind, 'Operação clandestina');

  return jsonb_build_object('ok', true, 'amount', v_amount, 'message', v_msg);
end;
$$;

-- Lavar dinheiro sujo via empresa de fachada (taxa de 20%; valores >= 2000 geram 1 pista oculta)
create or replace function public.launder_money(p_game_id uuid, p_amount bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_clean bigint;
  v_secret_id uuid;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_amount is null or p_amount < 500 then raise exception 'Valor mínimo para lavagem é R$ 500.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;
  if v_me.dirty_money < p_amount then raise exception 'Dinheiro sujo insuficiente.'; end if;

  v_clean := round(p_amount * 0.80)::bigint;

  update public.players
  set dirty_money = dirty_money - p_amount,
      balance = balance + v_clean
  where id = v_me.id;

  if p_amount >= 2000 then
    insert into public.secret_acts (game_id, actor_player_id, kind, amount)
    values (p_game_id, v_me.id, 'launder', p_amount)
    returning id into v_secret_id;

    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values (p_game_id, v_secret_id, 'Movimentação atípica de R$ ' || p_amount || ' em empresa de fachada de ' || v_me.display_name || '.', false);
  end if;

  return jsonb_build_object('laundered', p_amount, 'clean_received', v_clean);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. DELEGACIA: INVESTIGAR SUSPEITO E REVELAR PISTA OCULTA
-- -----------------------------------------------------------------------------

create or replace function public.investigate_player(p_game_id uuid, p_suspect_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_suspect public.players;
  v_cost bigint := 800;
  v_clue public.evidence;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_suspect from public.players where id = p_suspect_player_id and game_id = p_game_id;
  if v_suspect.id is null or v_suspect.id = v_me.id then
    raise exception 'Escolha outro jogador da sala para investigar.';
  end if;

  -- Fiscal-Delegado investiga de graça; cidadão comum paga R$ 800 de detetive particular
  if v_me.office = 'fiscal' then
    v_cost := 0;
  else
    if v_me.balance < v_cost then
      raise exception 'Saldo insuficiente para investigação particular (R$ 800).';
    end if;
    update public.players set balance = balance - v_cost where id = v_me.id;
  end if;

  -- Busca 1 pista ainda não revelada do suspeito
  select e.* into v_clue
  from public.evidence e
  join public.secret_acts sa on sa.id = e.secret_act_id
  where e.game_id = p_game_id
    and sa.actor_player_id = v_suspect.id
    and e.is_public = false
    and e.discovered_by is null
  order by e.created_at asc
  limit 1
  for update of e;

  if v_clue.id is null then
    return jsonb_build_object('found', false, 'message', 'Nenhuma pista oculta encontrada contra ' || v_suspect.display_name || '.');
  end if;

  update public.evidence
  set discovered_by = v_me.id, is_public = true
  where id = v_clue.id
  returning * into v_clue;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'investigation', 'PISTA DESCOBERTA NA DELEGACIA!',
    v_me.display_name || ' revelou uma prova contra ' || v_suspect.display_name || ': "' || v_clue.clue_text || '"'
  );

  return jsonb_build_object('found', true, 'clue', v_clue.clue_text);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. TRIBUNAL: DENUNCIAR E JULGAR PROCESSO (NINGUÉM JULGA EM CAUSA PRÓPRIA!)
-- -----------------------------------------------------------------------------

create or replace function public.file_lawsuit(p_game_id uuid, p_defendant_player_id uuid)
returns public.cases
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_def public.players;
  v_judge public.players;
  v_clues int := 0;
  v_case public.cases;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_def from public.players where id = p_defendant_player_id and game_id = p_game_id;
  if v_def.id is null or v_def.id = v_me.id then raise exception 'Réu inválido.'; end if;

  if exists (
    select 1 from public.cases
    where game_id = p_game_id and defendant_player_id = v_def.id and status = 'open'
  ) then
    raise exception 'Já existe um processo aberto contra %.', v_def.display_name;
  end if;

  select count(*) into v_clues
  from public.evidence e
  join public.secret_acts sa on sa.id = e.secret_act_id
  where e.game_id = p_game_id and sa.actor_player_id = v_def.id and e.is_public = true;

  if v_clues < 1 then
    raise exception 'Precisa de pelo menos 1 pista pública revelada contra % para abrir processo.', v_def.display_name;
  end if;

  -- Busca Juiz (se o Juiz for o próprio réu, fica null = NPC imparcial!)
  select * into v_judge
  from public.players
  where game_id = p_game_id and office = 'juiz' and id <> v_def.id
  limit 1;

  insert into public.cases (game_id, defendant_player_id, accuser_player_id, judge_player_id, status, closes_at)
  values (p_game_id, v_def.id, v_me.id, v_judge.id, 'open', now() + interval '24 hours')
  returning * into v_case;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'court', 'PROCESSO ABERTO NO TRIBUNAL!',
    v_me.display_name || ' denunciou ' || v_def.display_name || ' com ' || v_clues || ' prova(s) pública(s)!'
  );

  return v_case;
end;
$$;

create or replace function public.judge_case(
  p_case_id uuid,
  p_verdict text -- 'absolvido' | 'multa' | 'confisco' | 'cadeia'
)
returns public.cases
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_case public.cases;
  v_game public.games;
  v_caller public.players;
  v_def public.players;
  v_fine bigint := 0;
  v_jail_dur interval;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_verdict not in ('absolvido', 'multa', 'confisco', 'cadeia') then
    raise exception 'Sentença inválida.';
  end if;

  select * into v_case from public.cases where id = p_case_id for update;
  if v_case.id is null or v_case.status <> 'open' then raise exception 'Processo já julgado.'; end if;

  select * into v_game from public.games where id = v_case.game_id for update;
  select * into v_caller from public.players where game_id = v_case.game_id and user_id = v_uid;
  if v_caller.id is null then raise exception 'Você não está nesta sala.'; end if;

  -- Ninguém julga em causa própria!
  if v_caller.id = v_case.defendant_player_id then
    raise exception 'Você não pode julgar o próprio processo!';
  end if;

  -- Se há Juiz humano designado, só ele julga; se for NPC (judge_player_id is null), anfitrião ou acusador pode acionar o veredicto
  if v_case.judge_player_id is not null and v_caller.id <> v_case.judge_player_id then
    raise exception 'Apenas o Juiz do processo pode dar a sentença.';
  end if;

  select * into v_def from public.players where id = v_case.defendant_player_id for update;

  if p_verdict = 'multa' then
    v_fine := least(v_def.balance, 3000::bigint);
    update public.players
    set balance = balance - v_fine, reputation = greatest(0, reputation - 8)
    where id = v_def.id;
    update public.games set treasury = treasury + v_fine where id = v_game.id;

  elsif p_verdict = 'confisco' then
    v_fine := least(v_def.balance, 2000::bigint) + v_def.dirty_money;
    update public.players
    set balance = greatest(0, balance - 2000), dirty_money = 0, reputation = greatest(0, reputation - 12)
    where id = v_def.id;
    update public.games set treasury = treasury + v_fine where id = v_game.id;

  elsif p_verdict = 'cadeia' then
    v_fine := least(v_def.balance, 2500::bigint);
    v_jail_dur := case when v_game.live_mode then interval '10 minutes' else interval '24 hours' end;
    update public.players
    set balance = balance - v_fine,
        office = 'none',
        position = 10, -- Cadeia Municipal
        in_jail_until = now() + v_jail_dur,
        reputation = greatest(0, reputation - 15)
    where id = v_def.id;
    update public.games set treasury = treasury + v_fine where id = v_game.id;
  end if;

  update public.cases
  set status = 'verdict', verdict = p_verdict, fine_amount = v_fine
  where id = v_case.id
  returning * into v_case;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_case.game_id, v_def.id, 'court',
    'SENTENÇA DO TRIBUNAL: ' || upper(p_verdict),
    v_def.display_name || ' foi julgado como "' || p_verdict || '"' ||
    case when v_fine > 0 then ' (multa/confisco de R$ ' || v_fine || ' ao Cofre Público).' else '.' end
  );

  return v_case;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. CADEIA: FIANÇA, DELAÇÃO PREMIADA OU TENTAR FUGA
-- -----------------------------------------------------------------------------

create or replace function public.jail_action(
  p_game_id uuid,
  p_action text -- 'bail' | 'plea_deal' | 'escape'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_revealed int := 0;
  v_escaped boolean := false;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_action not in ('bail', 'plea_deal', 'escape') then raise exception 'Ação inválida.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;
  if v_me.in_jail_until is null or v_me.in_jail_until <= now() then
    raise exception 'Você não está preso.';
  end if;

  if p_action = 'bail' then
    if v_me.balance < 3000 then raise exception 'Saldo limpo insuficiente para fiança (R$ 3.000).'; end if;
    update public.players set balance = balance - 3000, in_jail_until = null where id = v_me.id;
    update public.games set treasury = treasury + 3000 where id = p_game_id;

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (p_game_id, v_me.id, 'jail', 'Fiança paga!', v_me.display_name || ' pagou R$ 3.000 de fiança e deixou a Cadeia.');

    return jsonb_build_object('freed', true, 'message', 'Fiança paga! Você está livre.');

  elsif p_action = 'plea_deal' then
    -- Delação premiada: entrega pistas ocultas de outros jogadores em troca de liberdade imediata
    update public.evidence e
    set is_public = true, discovered_by = v_me.id
    from public.secret_acts sa
    where e.secret_act_id = sa.id
      and e.game_id = p_game_id
      and sa.actor_player_id <> v_me.id
      and e.is_public = false;

    get diagnostics v_revealed = row_count;

    update public.players
    set in_jail_until = null, reputation = greatest(0, reputation - 5)
    where id = v_me.id;

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (p_game_id, v_me.id, 'jail', 'DELAÇÃO PREMIADA!',
      v_me.display_name || ' fechou delação premiada, saiu da Cadeia e entregou ' || v_revealed || ' pista(s) de outros jogadores!');

    return jsonb_build_object('freed', true, 'revealed', v_revealed, 'message', 'Delação aceita! Você saiu da cadeia e revelou ' || v_revealed || ' pista(s).');

  else
    -- Tentar fuga (40% de chance)
    v_escaped := random() < 0.40;
    if v_escaped then
      update public.players set in_jail_until = null where id = v_me.id;
      insert into public.events (game_id, actor_player_id, kind, title, body)
      values (p_game_id, v_me.id, 'jail', 'FUGA DA CADEIA!', v_me.display_name || ' conseguiu escapar da Cadeia Municipal!');
      return jsonb_build_object('freed', true, 'message', 'Fuga bem-sucedida! Você escapou da Cadeia.');
    else
      update public.players
      set in_jail_until = in_jail_until + interval '5 minutes',
          reputation = greatest(0, reputation - 5)
      where id = v_me.id;
      return jsonb_build_object('freed', false, 'message', 'A fuga falhou! Pena aumentada e -5 reputação.');
    end if;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. SEGURANÇA & REALTIME
-- -----------------------------------------------------------------------------

revoke execute on function public.commit_scheme(uuid, text) from public, anon;
grant execute on function public.commit_scheme(uuid, text) to authenticated;

revoke execute on function public.launder_money(uuid, bigint) from public, anon;
grant execute on function public.launder_money(uuid, bigint) to authenticated;

revoke execute on function public.investigate_player(uuid, uuid) from public, anon;
grant execute on function public.investigate_player(uuid, uuid) to authenticated;

revoke execute on function public.file_lawsuit(uuid, uuid) from public, anon;
grant execute on function public.file_lawsuit(uuid, uuid) to authenticated;

revoke execute on function public.judge_case(uuid, text) from public, anon;
grant execute on function public.judge_case(uuid, text) to authenticated;

revoke execute on function public.jail_action(uuid, text) from public, anon;
grant execute on function public.jail_action(uuid, text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'evidence') then
    alter publication supabase_realtime add table public.evidence;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'cases') then
    alter publication supabase_realtime add table public.cases;
  end if;
end $$;
