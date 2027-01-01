-- =============================================================================
-- REPÚBLICA DO LUCRO — Sorteio de Ordem e Turnos (Cada um joga na sua vez)
-- =============================================================================

alter table public.games
  add column if not exists current_turn_player_id uuid references public.players(id) on delete set null;

-- Atualiza start_game para sortear a ordem dos jogadores aleatoriamente
create or replace function public.start_game(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_pl record;
  v_idx int := 0;
  v_first_id uuid := null;
  v_order_text text := '';
begin
  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.host_id <> v_uid then raise exception 'Apenas o criador da sala pode iniciar a temporada.'; end if;
  if v_game.status <> 'lobby' then return v_game; end if;

  -- Sorteia a ordem aleatória dos jogadores
  for v_pl in
    select id, display_name
    from public.players
    where game_id = v_game.id
    order by random()
  loop
    v_idx := v_idx + 1;
    update public.players set turn_order = v_idx where id = v_pl.id;
    if v_idx = 1 then
      v_first_id := v_pl.id;
    else
      v_order_text := v_order_text || ' → ';
    end if;
    v_order_text := v_order_text || v_idx || 'º ' || v_pl.display_name;
  end loop;

  update public.games
  set status = 'active',
      started_at = now(),
      ends_at = now() + (v_game.season_days || ' days')::interval,
      current_turn_player_id = v_first_id
  where id = v_game.id
  returning * into v_game;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_game.id,
    v_first_id,
    'system',
    'Temporada iniciada! Ordem sorteada 🎲',
    'Ordem de jogada: ' || v_order_text || '. Cada jogador rola o dado na sua vez!'
  );

  return v_game;
end;
$$;

-- Atualiza restart_season para sortear nova ordem ao reiniciar
create or replace function public.restart_season(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_pl record;
  v_idx int := 0;
  v_first_id uuid := null;
  v_order_text text := '';
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.host_id <> v_uid then raise exception 'Apenas o anfitrião pode reiniciar a temporada.'; end if;

  delete from public.properties where game_id = p_game_id;
  delete from public.auctions where game_id = p_game_id;
  delete from public.loans where game_id = p_game_id;
  delete from public.contracts where game_id = p_game_id;

  update public.players
  set position = 0,
      balance = 15000,
      dirty_money = 0,
      reputation = 50,
      influence = 10,
      rolls_available = 5,
      last_roll_recharge_at = now(),
      office = 'none',
      in_jail_until = null,
      is_bankrupt = false,
      profession_chosen = false
  where game_id = p_game_id;

  -- Sorteia nova ordem para a nova temporada
  for v_pl in
    select id, display_name
    from public.players
    where game_id = p_game_id
    order by random()
  loop
    v_idx := v_idx + 1;
    update public.players set turn_order = v_idx where id = v_pl.id;
    if v_idx = 1 then
      v_first_id := v_pl.id;
    else
      v_order_text := v_order_text || ' → ';
    end if;
    v_order_text := v_order_text || v_idx || 'º ' || v_pl.display_name;
  end loop;

  update public.games
  set status = 'active',
      treasury = 50000,
      inflation_rate = 1.0000,
      winner_player_id = null,
      last_mayor_player_id = null,
      current_turn_player_id = v_first_id,
      started_at = now(),
      ends_at = now() + (v_game.season_days || ' days')::interval,
      last_economy_tick_at = now()
  where id = p_game_id
  returning * into v_game;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id,
    v_first_id,
    'system',
    'Nova Temporada! Ordem sorteada 🎲',
    'Todos voltaram para R$ 15.000. Nova ordem: ' || v_order_text || '.'
  );

  return v_game;
end;
$$;

-- Atualiza roll_dice para exigir que seja a vez do jogador e passar a vez para o próximo da ordem
create or replace function public.roll_dice(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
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

  -- Verifica se é a vez deste jogador!
  if v_game.current_turn_player_id is not null and v_game.current_turn_player_id <> v_player.id then
    select * into v_turn_owner from public.players where id = v_game.current_turn_player_id;
    raise exception 'Aguarde a sua vez! Agora é a vez de %.', coalesce(v_turn_owner.display_name, 'outro jogador');
  end if;

  if v_player.in_jail_until is not null and v_player.in_jail_until > now() then
    raise exception 'Você está preso até %.', to_char(v_player.in_jail_until, 'DD/MM HH24:MI');
  end if;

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
    v_salary_net := 2000;
    for v_loan in
      select * from public.loans
      where game_id = p_game_id and borrower_player_id = v_player.id and remaining > 0
      order by created_at asc
      for update
    loop
      exit when v_salary_net <= 1000;
      v_installment := least(v_loan.remaining, greatest(500::bigint, round(v_loan.remaining * 0.25)::bigint), v_salary_net - 1000);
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
    values (p_game_id, v_player.id, v_salary_net, 'salary', 'Salário líquido por completar uma volta');
  end if;

  select * into v_tile from public.get_tile_config(v_new_pos);

  if v_tile.kind = 'property' then
    select * into v_prop from public.properties where game_id = p_game_id and tile_index = v_new_pos;

    if v_prop.id is null or v_prop.owner_id is null then
      v_can_buy := true;
      v_msg := 'Caiu em ' || v_tile.name || ' (disponível por R$ ' || v_tile.price || ').';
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
    v_tax := v_tile.base_rent;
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

  -- Passa a vez para o próximo jogador livre na ordem sorteada (dando a volta se for o último)
  select id into v_next_player_id
  from public.players
  where game_id = p_game_id
    and turn_order > v_player.turn_order
    and (in_jail_until is null or in_jail_until <= now())
  order by turn_order asc
  limit 1;

  if v_next_player_id is null then
    select id into v_next_player_id
    from public.players
    where game_id = p_game_id
      and (in_jail_until is null or in_jail_until <= now())
    order by turn_order asc
    limit 1;
  end if;

  update public.games
  set current_turn_player_id = coalesce(v_next_player_id, v_player.id)
  where id = p_game_id;

  insert into public.events (game_id, actor_player_id, kind, title, body, metadata)
  values (
    p_game_id, v_player.id, 'roll',
    v_player.display_name || ' tirou ' || v_die1 || ' + ' || v_die2 || ' (' || (v_die1 + v_die2) || ')',
    v_msg,
    jsonb_build_object('die1', v_die1, 'die2', v_die2, 'tile', v_new_pos, 'rent', v_rent)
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
    'message', v_msg
  );
end;
$$;

-- Preenche current_turn_player_id em salas ativas que já existiam antes desta atualização
update public.games g
set current_turn_player_id = (
  select p.id from public.players p
  where p.game_id = g.id
  order by p.turn_order asc
  limit 1
)
where g.status = 'active' and g.current_turn_player_id is null;
