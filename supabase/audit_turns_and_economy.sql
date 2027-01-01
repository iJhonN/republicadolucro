-- =============================================================================
-- REPÚBLICA DO LUCRO — Auditoria Completa de Turnos, Concorrência e Economia
-- =============================================================================

alter table public.games
  add column if not exists awaiting_turn_action boolean not null default false;

alter table public.players
  add column if not exists last_scheme_at timestamptz,
  add column if not exists last_news_at timestamptz;

-- -----------------------------------------------------------------------------
-- 1. FUNÇÃO AUXILIAR INTERNA: AVANÇAR PARA O PRÓXIMO JOGADOR DA ORDEM
-- -----------------------------------------------------------------------------

create or replace function public.advance_turn_internal(p_game_id uuid, p_current_player_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur_order int := 0;
  v_next_id uuid;
begin
  select turn_order into v_cur_order from public.players where id = p_current_player_id;

  select id into v_next_id
  from public.players
  where game_id = p_game_id
    and turn_order > coalesce(v_cur_order, 0)
    and (in_jail_until is null or in_jail_until <= now())
  order by turn_order asc
  limit 1;

  if v_next_id is null then
    select id into v_next_id
    from public.players
    where game_id = p_game_id
      and (in_jail_until is null or in_jail_until <= now())
    order by turn_order asc
    limit 1;
  end if;

  v_next_id := coalesce(v_next_id, p_current_player_id);

  update public.games
  set current_turn_player_id = v_next_id,
      awaiting_turn_action = false
  where id = p_game_id;

  return v_next_id;
end;
$$;

revoke execute on function public.advance_turn_internal(uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. PASSAR A VEZ (QUANDO O JOGADOR DECIDE NÃO COMPRAR NEM LEILOAR) + PULAR VEZ (ANFITRIÃO)
-- -----------------------------------------------------------------------------

create or replace function public.end_turn(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_me public.players;
  v_next_id uuid;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  if v_game.current_turn_player_id <> v_me.id and v_game.host_id <> v_uid then
    raise exception 'Apenas o jogador da vez (ou o anfitrião) pode passar a vez.';
  end if;

  v_next_id := public.advance_turn_internal(p_game_id, coalesce(v_game.current_turn_player_id, v_me.id));
  return jsonb_build_object('next_turn_player_id', v_next_id);
end;
$$;

revoke execute on function public.end_turn(uuid) from public, anon;
grant execute on function public.end_turn(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. roll_dice: TRAVA DE TURNO EM 2 TEMPOS + IMPOSTOS DAS LEIS + INFLAÇÃO
-- -----------------------------------------------------------------------------

create or replace function public.roll_dice(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_law public.laws;
  v_player public.players;
  v_turn_owner public.players;
  v_next_player_id uuid;
  v_recharged int;
  v_rolls int;
  v_die1 int;
  v_die2 int;
  v_old_pos int;
  v_new_pos int;
  v_passed_start boolean := false;
  v_loan record;
  v_installment bigint;
  v_income_tax bigint := 0;
  v_salary_net bigint := 2000;
  v_tile record;
  v_prop public.properties;
  v_owner public.players;
  v_has_waiver boolean := false;
  v_district_total int;
  v_district_owned int;
  v_rent bigint := 0;
  v_tax bigint := 0;
  v_chance_delta bigint := 0;
  v_msg text := '';
  v_can_buy boolean := false;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.status <> 'active' then raise exception 'A partida ainda não foi iniciada.'; end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  if v_game.current_turn_player_id is not null and v_game.current_turn_player_id <> v_player.id then
    select * into v_turn_owner from public.players where id = v_game.current_turn_player_id;
    raise exception 'Aguarde a sua vez! Agora é a vez de %.', coalesce(v_turn_owner.display_name, 'outro jogador');
  end if;

  if v_game.awaiting_turn_action then
    raise exception 'Escolha Comprar, Leiloar ou Passar a vez antes de rolar novamente.';
  end if;

  if v_player.in_jail_until is not null and v_player.in_jail_until > now() then
    raise exception 'Você está preso até %.', to_char(v_player.in_jail_until, 'DD/MM HH24:MI');
  end if;

  select * into v_law from public.laws where game_id = p_game_id;

  v_rolls := v_player.rolls_available;
  if not v_game.live_mode then
    v_recharged := floor(extract(epoch from (now() - v_player.last_roll_recharge_at)) / 10800)::int;
    if v_recharged > 0 then
      v_rolls := least(5, v_rolls + v_recharged);
      update public.players
      set rolls_available = v_rolls,
          last_roll_recharge_at = case
            when v_rolls >= 5 then now()
            else v_player.last_roll_recharge_at + (v_recharged * interval '3 hours')
          end
      where id = v_player.id;
    end if;

    if v_rolls <= 0 then
      raise exception 'Sem rolagens disponíveis. Aguarde a próxima recarga (3h) ou ative a Noite de Jogo.';
    end if;
    v_rolls := v_rolls - 1;
  end if;

  v_die1 := 1 + floor(random() * 6)::int;
  v_die2 := 1 + floor(random() * 6)::int;
  v_old_pos := v_player.position;
  v_new_pos := (v_old_pos + v_die1 + v_die2) % 40;
  v_passed_start := (v_old_pos + v_die1 + v_die2) >= 40;

  if v_passed_start then
    -- Imposto de Renda definido pelo Prefeito vai para o Cofre Público!
    v_income_tax := round(2000 * coalesce(v_law.income_tax_rate, 0.10))::bigint;
    v_salary_net := 2000 - v_income_tax;
    if v_income_tax > 0 then
      update public.games set treasury = treasury + v_income_tax where id = p_game_id;
    end if;

    for v_loan in
      select * from public.loans
      where game_id = p_game_id and borrower_player_id = v_player.id and remaining > 0
      order by created_at asc
      for update
    loop
      exit when v_salary_net <= 900;
      v_installment := least(v_loan.remaining, greatest(400::bigint, round(v_loan.remaining * 0.25)::bigint), v_salary_net - 900);
      if v_installment > 0 then
        v_salary_net := v_salary_net - v_installment;
        update public.loans set remaining = remaining - v_installment where id = v_loan.id;
        if v_loan.lender_player_id is not null then
          update public.players set balance = balance + v_installment where id = v_loan.lender_player_id;
        end if;
        insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
        values (p_game_id, v_player.id, v_loan.lender_player_id, v_installment, 'loan_auto', 'Parcela automática descontada do salário');
      end if;
    end loop;
  end if;

  update public.players
  set position = v_new_pos,
      rolls_available = v_rolls,
      last_roll_recharge_at = case
        when v_player.rolls_available = 5 and not v_game.live_mode then now()
        else last_roll_recharge_at
      end,
      balance = balance + case when v_passed_start then v_salary_net else 0 end
  where id = v_player.id
  returning * into v_player;

  if v_passed_start then
    insert into public.transactions (game_id, to_player_id, amount, kind, description)
    values (p_game_id, v_player.id, v_salary_net, 'salary', 'Salário líquido (IR R$ ' || v_income_tax || ' ao Cofre)');
  end if;

  select * into v_tile from public.get_tile_config(v_new_pos);

  if v_tile.kind = 'property' then
    select * into v_prop from public.properties where game_id = p_game_id and tile_index = v_new_pos;

    if v_prop.id is null or v_prop.owner_id is null then
      v_can_buy := true;
      v_msg := 'Caiu em ' || v_tile.name || ' (livre por R$ ' || v_tile.price || '). Escolha Comprar, Leiloar ou Passar a vez.';
    elsif v_prop.owner_id = v_player.id then
      v_msg := 'Visitou seu próprio imóvel: ' || v_tile.name || '.';
    elsif v_prop.is_mortgaged then
      v_msg := 'Caiu em ' || v_tile.name || ', mas o imóvel está hipotecado (aluguel isento).';
    else
      select * into v_owner from public.players where id = v_prop.owner_id for update;

      select exists (
        select 1 from public.contracts
        where game_id = p_game_id
          and kind = 'rent_waiver'
          and status = 'active'
          and party_a = v_owner.id
          and party_b = v_player.id
          and ((terms ->> 'expires_at')::timestamptz > now())
      ) into v_has_waiver;

      if v_has_waiver then
        v_msg := 'Caiu em ' || v_tile.name || ' (' || v_owner.display_name || '), mas você tem contrato de isenção de aluguel!';
      else
        select count(*) into v_district_total
        from generate_series(0, 39) as gs(i)
        cross join lateral public.get_tile_config(gs.i) tc
        where tc.district = v_tile.district;

        select count(*) into v_district_owned
        from public.properties pr
        cross join lateral public.get_tile_config(pr.tile_index) tc
        where pr.game_id = p_game_id and pr.owner_id = v_owner.id and tc.district = v_tile.district;

        v_rent := round(
          v_tile.base_rent
          * (case v_prop.level when 0 then 1.0 when 1 then 2.2 when 2 then 4.0 when 3 then 6.5 else 10.0 end)
          * (greatest(30, v_prop.condition) / 100.0)
          * (case when v_district_owned >= v_district_total then 1.5 else 1.0 end)
        )::bigint;

        if v_owner.in_jail_until is not null and v_owner.in_jail_until > now() then
          v_rent := greatest(50, v_rent / 2);
        end if;

        if v_player.balance >= v_rent then
          update public.players set balance = balance - v_rent where id = v_player.id;
          update public.players set balance = balance + v_rent where id = v_owner.id;
        else
          update public.players set balance = balance + greatest(0, v_player.balance) where id = v_owner.id;
          update public.players set balance = 2500, reputation = greatest(0, reputation - 5) where id = v_player.id;
          insert into public.events (game_id, actor_player_id, kind, title, body)
          values (p_game_id, v_player.id, 'bailout', 'Resgate bancário!',
            v_player.display_name || ' zerou o caixa e recebeu auxílio emergencial de R$ 2.500 do Banco.');
        end if;

        update public.properties set condition = greatest(20, condition - 4), updated_at = now() where id = v_prop.id;

        insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
        values (p_game_id, v_player.id, v_owner.id, v_rent, 'rent', 'Aluguel de ' || v_tile.name);

        v_msg := 'Pagou R$ ' || v_rent || ' de aluguel para ' || v_owner.display_name || ' em ' || v_tile.name || '.';
      end if;
    end if;

  elsif v_tile.kind = 'tax' then
    -- Imposto ajustado pela inflação + alíquota predial do Prefeito!
    v_tax := round(v_tile.base_rent * coalesce(v_game.inflation_rate, 1.0) * (0.8 + coalesce(v_law.property_tax_rate, 0.05) * 4))::bigint;
    update public.players set balance = greatest(0, balance - v_tax) where id = v_player.id;
    update public.games set treasury = treasury + v_tax where id = p_game_id;
    insert into public.transactions (game_id, from_player_id, amount, kind, description)
    values (p_game_id, v_player.id, v_tax, 'tax', v_tile.name || ' recolhido ao Cofre Público');
    v_msg := 'Pagou R$ ' || v_tax || ' em ' || v_tile.name || ' (foi para o Cofre Público).';

  elsif v_tile.kind = 'chance' then
    v_chance_delta := (array[-900, -500, 600, 1200, 1800])[1 + floor(random() * 5)::int];
    update public.players set balance = greatest(0, balance + v_chance_delta) where id = v_player.id;
    insert into public.transactions (game_id, to_player_id, amount, kind, description)
    values (p_game_id, v_player.id, v_chance_delta, 'chance', 'Evento de Sorte ou Azar');
    if v_chance_delta >= 0 then
      v_msg := 'Sorte! Ganhou R$ ' || v_chance_delta || ' em dividendos inesperados.';
    else
      v_msg := 'Azar! Pagou R$ ' || abs(v_chance_delta) || ' em despesas imprevistas.';
    end if;

  else
    v_msg := 'Parou em ' || v_tile.name || '.';
  end if;

  -- Se caiu em terreno livre (e ainda não está em leilão), segura a vez até o jogador Comprar, Leiloar ou Passar!
  if v_can_buy and not exists (
    select 1 from public.auctions where game_id = p_game_id and tile_index = v_new_pos and settled = false
  ) then
    update public.games set awaiting_turn_action = true where id = p_game_id;
    v_next_player_id := v_player.id;
  else
    v_next_player_id := public.advance_turn_internal(p_game_id, v_player.id);
  end if;

  insert into public.events (game_id, actor_player_id, kind, title, body, metadata)
  values (
    p_game_id, v_player.id, 'roll',
    v_player.display_name || ' tirou ' || v_die1 || ' + ' || v_die2 || ' (' || (v_die1 + v_die2) || ')',
    v_msg,
    jsonb_build_object(
      'die1', v_die1,
      'die2', v_die2,
      'tile', v_new_pos,
      'rent', v_rent,
      'next_turn_player_id', v_next_player_id,
      'awaiting_turn_action', (v_next_player_id = v_player.id and v_can_buy)
    )
  );

  return jsonb_build_object(
    'die1', v_die1,
    'die2', v_die2,
    'total', v_die1 + v_die2,
    'old_position', v_old_pos,
    'new_position', v_new_pos,
    'passed_start', v_passed_start,
    'tile_name', v_tile.name,
    'tile_kind', v_tile.kind,
    'can_buy', v_can_buy,
    'buy_price', v_tile.price,
    'rent_paid', v_rent,
    'next_turn_player_id', v_next_player_id,
    'awaiting_turn_action', (v_next_player_id = v_player.id and v_can_buy),
    'message', v_msg
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. buy_property: SÓ NA SUA VEZ + ENCERRA A VEZ AUTOMATICAMENTE APÓS COMPRAR
-- -----------------------------------------------------------------------------

create or replace function public.buy_property(p_game_id uuid)
returns public.properties
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_player public.players;
  v_tile record;
  v_existing public.properties;
  v_prop public.properties;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  if v_game.current_turn_player_id is not null and v_game.current_turn_player_id <> v_player.id then
    raise exception 'Você só pode comprar terrenos no Cartório durante a sua vez.';
  end if;

  select * into v_tile from public.get_tile_config(v_player.position);
  if v_tile.kind <> 'property' then raise exception 'Esta casa não está à venda.'; end if;

  if exists (
    select 1 from public.auctions where game_id = p_game_id and tile_index = v_player.position and settled = false
  ) then
    raise exception 'Este terreno está em leilão no momento.';
  end if;

  select * into v_existing from public.properties where game_id = p_game_id and tile_index = v_player.position for update;
  if v_existing.id is not null and v_existing.owner_id is not null then
    raise exception 'Este imóvel já pertence a outro jogador.';
  end if;

  if v_player.balance < v_tile.price then
    raise exception 'Saldo limpo insuficiente (precisa de R$ %).', v_tile.price;
  end if;

  update public.players set balance = balance - v_tile.price, influence = influence + 2 where id = v_player.id;

  insert into public.properties (game_id, tile_index, owner_id, level, condition)
  values (p_game_id, v_player.position, v_player.id, 0, 100)
  on conflict (game_id, tile_index)
  do update set owner_id = excluded.owner_id, level = 0, condition = 100, is_mortgaged = false, updated_at = now()
  returning * into v_prop;

  insert into public.transactions (game_id, from_player_id, amount, kind, description)
  values (p_game_id, v_player.id, v_tile.price, 'buy_property', 'Compra de ' || v_tile.name);

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_player.id, 'buy', 'Imóvel adquirido!',
    v_player.display_name || ' comprou ' || v_tile.name || ' por R$ ' || v_tile.price || '.');

  -- Se estava aguardando decisão de turno, passa a vez agora automaticamente!
  if v_game.awaiting_turn_action then
    perform public.advance_turn_internal(p_game_id, v_player.id);
  end if;

  return v_prop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. create_auction: SE MANDAR TERRENO LIVRE PARA LEILÃO NA SUA VEZ, PASSA A VEZ!
-- -----------------------------------------------------------------------------

create or replace function public.create_auction(
  p_game_id uuid,
  p_tile_index int,
  p_kind text default 'english',
  p_starting_price bigint default null,
  p_duration_seconds int default 300
)
returns public.auctions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_player public.players;
  v_prop public.properties;
  v_tile record;
  v_dur int;
  v_start bigint;
  v_min bigint;
  v_auction public.auctions;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_kind not in ('english', 'dutch', 'sealed') then raise exception 'Tipo de leilão inválido.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_tile from public.get_tile_config(p_tile_index);
  if v_tile.kind <> 'property' then raise exception 'Apenas imóveis podem ir a leilão.'; end if;

  if exists (
    select 1 from public.auctions where game_id = p_game_id and tile_index = p_tile_index and settled = false
  ) then
    raise exception 'Já existe um leilão aberto para este imóvel.';
  end if;

  select * into v_prop from public.properties where game_id = p_game_id and tile_index = p_tile_index;

  if v_prop.id is not null and v_prop.owner_id is not null then
    if v_prop.owner_id <> v_player.id then
      raise exception 'Apenas o dono pode colocar este imóvel em leilão.';
    end if;
    if v_prop.is_mortgaged then
      raise exception 'Resgate a hipoteca antes de leiloar o imóvel.';
    end if;
  else
    if v_game.current_turn_player_id is not null and v_game.current_turn_player_id <> v_player.id then
      raise exception 'Apenas quem está na vez pode mandar este terreno livre para leilão.';
    end if;
    if v_player.position <> p_tile_index then
      raise exception 'Você só pode mandar para leilão um terreno sem dono quando cair nele no tabuleiro.';
    end if;
  end if;

  v_dur := greatest(60, least(300, coalesce(p_duration_seconds, 180)));
  v_start := greatest(200, coalesce(p_starting_price, case when p_kind = 'dutch' then round(v_tile.price * 1.1)::bigint else round(v_tile.price * 0.5)::bigint end));
  v_min := round(v_start * 0.5)::bigint;

  insert into public.auctions (
    game_id, tile_index, kind, seller_id, starting_price, min_price, current_bid, duration_seconds, ends_at
  )
  values (
    p_game_id, p_tile_index, p_kind,
    case when v_prop.id is not null and v_prop.owner_id is not null then v_player.id else null end,
    v_start, v_min,
    case when p_kind = 'dutch' then v_start else greatest(0, v_start - 1) end,
    v_dur,
    now() + (v_dur || ' seconds')::interval
  )
  returning * into v_auction;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_player.id, 'auction', 'Leilão aberto!',
    v_player.display_name || ' mandou ' || v_tile.name || ' para leilão (' ||
    case p_kind when 'english' then 'Inglês' when 'dutch' then 'Holandês' else 'Lance Fechado' end ||
    ') por até ' || round(v_dur / 60.0)::int || ' min.'
  );

  -- Se era um terreno livre na decisão de turno, passa a vez agora!
  if (v_prop.id is null or v_prop.owner_id is null) and v_game.awaiting_turn_action then
    perform public.advance_turn_internal(p_game_id, v_player.id);
  end if;

  return v_auction;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. ANTI-GLITCH & ANTI-SPAM NA ECONOMIA (BOLSA, CORRUPÇÃO, EMPRÉSTIMO, JORNAL, UPGRADE)
-- -----------------------------------------------------------------------------

-- Impede upgrade de imóvel que está em leilão ativo
create or replace function public.upgrade_property(p_game_id uuid, p_tile_index int)
returns public.properties
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_player public.players;
  v_prop public.properties;
  v_tile record;
  v_cost bigint;
  v_level_names text[] := array['Terreno', 'Casa', 'Prédio', 'Comércio', 'Arranha-céu'];
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_prop from public.properties where game_id = p_game_id and tile_index = p_tile_index for update;
  if v_prop.id is null or v_prop.owner_id <> v_player.id then raise exception 'Você não é dono deste imóvel.'; end if;
  if v_prop.is_mortgaged then raise exception 'Não é possível construir em imóvel hipotecado.'; end if;
  if v_prop.level >= 4 then raise exception 'Este imóvel já atingiu o nível máximo (Arranha-céu).'; end if;

  if exists (select 1 from public.auctions where game_id = p_game_id and tile_index = p_tile_index and settled = false) then
    raise exception 'Não é possível evoluir um imóvel que está em leilão.';
  end if;

  select * into v_tile from public.get_tile_config(p_tile_index);
  v_cost := round(v_tile.price * (0.55 + v_prop.level * 0.25))::bigint;
  -- Bônus da profissão Construtor: 15% de desconto em obras!
  if v_player.profession = 'construtor' then
    v_cost := round(v_cost * 0.85)::bigint;
  end if;

  if v_player.balance < v_cost then
    raise exception 'Saldo insuficiente para construir (precisa de R$ %).', v_cost;
  end if;

  update public.players set balance = balance - v_cost, influence = influence + 3 where id = v_player.id;
  update public.properties set level = level + 1, condition = 100, updated_at = now() where id = v_prop.id returning * into v_prop;

  insert into public.transactions (game_id, from_player_id, amount, kind, description)
  values (p_game_id, v_player.id, v_cost, 'upgrade', 'Evolução de ' || v_tile.name || ' para ' || v_level_names[v_prop.level + 1]);

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_player.id, 'upgrade', 'Obra concluída!',
    v_player.display_name || ' evoluiu ' || v_tile.name || ' para ' || v_level_names[v_prop.level + 1] || '.');

  return v_prop;
end;
$$;

-- Bolsa de Valores: spread de 6% na venda (elimina glitch de compra/venda infinita!)
create or replace function public.trade_shares(
  p_company_id uuid,
  p_quantity int,
  p_side text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_comp public.companies;
  v_me public.players;
  v_hold public.shareholdings;
  v_total bigint;
  v_new_price bigint;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'Quantidade inválida.'; end if;
  if p_side not in ('buy', 'sell') then raise exception 'Operação inválida.'; end if;

  select * into v_comp from public.companies where id = p_company_id for update;
  if v_comp.id is null then raise exception 'Empresa não encontrada.'; end if;

  select * into v_me from public.players where game_id = v_comp.game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  if p_side = 'buy' then
    if v_comp.available_shares < p_quantity then
      raise exception 'Apenas % ações disponíveis no mercado.', v_comp.available_shares;
    end if;
    v_total := v_comp.share_price * p_quantity;
    if v_me.balance < v_total then
      raise exception 'Saldo insuficiente (precisa de R$ %).', v_total;
    end if;

    -- Impacto moderado (+1% por ação, teto +10%)
    v_new_price := greatest(20, round(v_comp.share_price * (1 + least(0.10, p_quantity * 0.01)))::bigint);

    update public.players set balance = balance - v_total where id = v_me.id;
    update public.companies set available_shares = available_shares - p_quantity, share_price = v_new_price where id = v_comp.id;

    insert into public.shareholdings (company_id, player_id, shares)
    values (v_comp.id, v_me.id, p_quantity)
    on conflict (company_id, player_id)
    do update set shares = shareholdings.shares + excluded.shares;

    insert into public.transactions (game_id, from_player_id, amount, kind, description)
    values (v_comp.game_id, v_me.id, v_total, 'stock_buy', 'Compra de ' || p_quantity || 'x ' || v_comp.ticker);

    return jsonb_build_object('side', 'buy', 'total', v_total, 'new_price', v_new_price);
  else
    select * into v_hold from public.shareholdings where company_id = v_comp.id and player_id = v_me.id for update;
    if v_hold.id is null or v_hold.shares < p_quantity then
      raise exception 'Você não possui % ações de %.', p_quantity, v_comp.ticker;
    end if;

    -- Spread de corretagem de 6% + impacto de venda (-1% por ação) impede pump-and-dump imediato!
    v_total := round(v_comp.share_price * p_quantity * 0.94)::bigint;
    v_new_price := greatest(20, round(v_comp.share_price * (1 - least(0.12, p_quantity * 0.01)))::bigint);

    update public.players set balance = balance + v_total where id = v_me.id;
    update public.companies set available_shares = available_shares + p_quantity, share_price = v_new_price where id = v_comp.id;
    update public.shareholdings set shares = shares - p_quantity where id = v_hold.id;

    insert into public.transactions (game_id, to_player_id, amount, kind, description)
    values (v_comp.game_id, v_me.id, v_total, 'stock_sell', 'Venda de ' || p_quantity || 'x ' || v_comp.ticker);

    return jsonb_build_object('side', 'sell', 'total', v_total, 'new_price', v_new_price);
  end if;
end;
$$;

-- Corrupção: cooldown de 3 min (Noite de Jogo) ou 2h (Casual) para impedir dinheiro sujo infinito!
create or replace function public.commit_scheme(
  p_game_id uuid,
  p_kind text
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
  v_cooldown interval;
  v_amount bigint := 0;
  v_secret_id uuid;
  v_msg text;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_kind not in ('embezzle', 'tax_evasion', 'bribe') then raise exception 'Esquema inválido.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  if v_me.in_jail_until is not null and v_me.in_jail_until > now() then
    raise exception 'Você está preso e não pode operar esquemas agora.';
  end if;

  v_cooldown := case when v_game.live_mode then interval '3 minutes' else interval '2 hours' end;
  if v_me.last_scheme_at is not null and v_me.last_scheme_at + v_cooldown > now() then
    raise exception 'Aguarde o resfriamento antes de operar outro esquema (evita levantar suspeitas imediatas).';
  end if;

  if p_kind = 'embezzle' then
    if v_me.office <> 'prefeito' then
      raise exception 'Apenas o Prefeito tem acesso ao Cofre Público para desvio de verba.';
    end if;
    v_amount := least(8000::bigint, round(v_game.treasury * 0.20)::bigint);
    if v_amount < 1000 then raise exception 'Cofre Público muito baixo para desviar verba.'; end if;

    update public.games set treasury = treasury - v_amount where id = v_game.id;
    update public.players set dirty_money = dirty_money + v_amount, last_scheme_at = now() where id = v_me.id;

    insert into public.secret_acts (game_id, actor_player_id, kind, amount)
    values (p_game_id, v_me.id, 'embezzle', v_amount) returning id into v_secret_id;

    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values
      (p_game_id, v_secret_id, 'Nota fiscal fria de R$ ' || v_amount || ' encontrada nas contas da Prefeitura (' || v_me.display_name || ').', false),
      (p_game_id, v_secret_id, 'Transferência suspeita do Cofre Público ligada a ' || v_me.display_name || '.', false);

    v_msg := 'Desviou R$ ' || v_amount || ' em dinheiro sujo do Cofre Público (2 pistas ocultas geradas).';

  elsif p_kind = 'tax_evasion' then
    v_amount := 2200;
    update public.players set dirty_money = dirty_money + v_amount, last_scheme_at = now() where id = v_me.id;

    insert into public.secret_acts (game_id, actor_player_id, kind, amount)
    values (p_game_id, v_me.id, 'tax_evasion', v_amount) returning id into v_secret_id;

    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values (p_game_id, v_secret_id, 'Caixa dois de R$ ' || v_amount || ' sem declaração fiscal atribuído a ' || v_me.display_name || '.', false);

    v_msg := 'Sonegou impostos e embolsou R$ ' || v_amount || ' em dinheiro sujo (1 pista oculta gerada).';

  elsif p_kind = 'bribe' then
    v_amount := 2000;
    if v_me.dirty_money >= v_amount then
      update public.players set dirty_money = dirty_money - v_amount, influence = influence + 6, last_scheme_at = now() where id = v_me.id;
    elsif v_me.balance >= v_amount then
      update public.players set balance = balance - v_amount, influence = influence + 6, last_scheme_at = now() where id = v_me.id;
    else
      raise exception 'Precisa de R$ 2.000 (limpo ou sujo) para comprar influência.';
    end if;

    insert into public.secret_acts (game_id, actor_player_id, kind, amount)
    values (p_game_id, v_me.id, 'bribe', v_amount) returning id into v_secret_id;

    insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
    values (p_game_id, v_secret_id, 'Reunião secreta com mala de R$ 2.000 envolvendo ' || v_me.display_name || '.', false);

    v_msg := 'Comprou influência nos bastidores (+6 Influência, 1 pista oculta gerada).';
  end if;

  insert into public.transactions (game_id, to_player_id, amount, currency, kind, description)
  values (p_game_id, v_me.id, v_amount, 'dirty', p_kind, 'Operação clandestina');

  return jsonb_build_object('ok', true, 'amount', v_amount, 'message', v_msg);
end;
$$;

-- Empréstimo: só ganha +2 Reputação em dívidas >= R$ 2.000 com pelo menos 1 min (elimina farm infinito de reputação!)
create or replace function public.repay_loan(p_loan_id uuid, p_amount bigint default null)
returns public.loans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_loan public.loans;
  v_borrower public.players;
  v_pay bigint;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_loan from public.loans where id = p_loan_id for update;
  if v_loan.id is null or v_loan.remaining <= 0 then raise exception 'Dívida não encontrada ou já quitada.'; end if;

  select * into v_borrower from public.players where id = v_loan.borrower_player_id and user_id = v_uid for update;
  if v_borrower.id is null then raise exception 'Esta dívida não pertence a você.'; end if;

  v_pay := least(v_loan.remaining, coalesce(p_amount, v_loan.remaining));
  if v_pay <= 0 then raise exception 'Valor inválido.'; end if;
  if v_borrower.balance < v_pay then raise exception 'Saldo insuficiente (precisa de R$ %).', v_pay; end if;

  update public.players set balance = balance - v_pay where id = v_borrower.id;
  if v_loan.lender_player_id is not null then
    update public.players set balance = balance + v_pay where id = v_loan.lender_player_id;
  end if;

  update public.loans set remaining = remaining - v_pay where id = v_loan.id returning * into v_loan;

  if v_loan.remaining = 0 and v_loan.principal >= 2000 and v_loan.created_at <= now() - interval '1 minute' then
    update public.players set reputation = least(100, reputation + 2) where id = v_borrower.id;
  end if;

  insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
  values (v_loan.game_id, v_borrower.id, v_loan.lender_player_id, v_pay, 'loan_repay', 'Pagamento de empréstimo');

  return v_loan;
end;
$$;

-- Jornal: cooldown de 2 minutos para impedir spam de fake news / influência
create or replace function public.publish_news(
  p_game_id uuid,
  p_headline text,
  p_body text,
  p_target_player_id uuid default null,
  p_is_fake boolean default false
)
returns public.events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_target public.players;
  v_secret_id uuid;
  v_event public.events;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if char_length(trim(coalesce(p_headline, ''))) < 4 then raise exception 'Escreva uma manchete.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;
  if v_me.last_news_at is not null and v_me.last_news_at + interval '2 minutes' > now() then
    raise exception 'Aguarde 2 minutos antes de publicar outra matéria no Jornal.';
  end if;
  if v_me.balance < 300 then raise exception 'Publicar matéria no Jornal custa R$ 300.'; end if;

  update public.players set balance = balance - 300, last_news_at = now() where id = v_me.id;

  if p_target_player_id is not null and p_is_fake then
    select * into v_target from public.players where id = p_target_player_id and game_id = p_game_id for update;
    if v_target.id is not null and v_target.id <> v_me.id then
      update public.players set reputation = greatest(0, reputation - 4) where id = v_target.id;

      insert into public.secret_acts (game_id, actor_player_id, kind, amount)
      values (p_game_id, v_me.id, 'fake_news', 300) returning id into v_secret_id;

      insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
      values (p_game_id, v_secret_id, 'Matéria falsa difamando ' || v_target.display_name || ' rastreada até ' || v_me.display_name || '.', false);
    end if;
  end if;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'press',
    '📰 ' || trim(p_headline),
    trim(coalesce(p_body, '')) || ' — (por ' || v_me.display_name || ')'
  )
  returning * into v_event;

  return v_event;
end;
$$;
