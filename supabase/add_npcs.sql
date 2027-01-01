-- =============================================================================
-- REPÚBLICA DO LUCRO — Modo NPC (Bots que preenchem os slots e jogam sozinhos)
-- =============================================================================

alter table public.players
  alter column user_id drop not null;

alter table public.players
  add column if not exists is_bot boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'players_bot_or_user_check'
  ) then
    alter table public.players
      add constraint players_bot_or_user_check
      check (is_bot = true or user_id is not null);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. PREENCHER SLOTS RESTANTES COM NPCs (ATÉ 5 JOGADORES)
-- -----------------------------------------------------------------------------

create or replace function public.fill_with_bots(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_existing_count int := 0;
  v_slots_left int := 0;
  v_added int := 0;
  v_next_order int := 1;
  v_start_bal bigint := 15000;
  v_bot record;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.host_id <> v_uid then
    raise exception 'Apenas o anfitrião pode adicionar NPCs na sala.';
  end if;
  if v_game.status = 'finished' then
    raise exception 'Esta partida já terminou.';
  end if;

  select count(*), coalesce(max(turn_order), 0)
  into v_existing_count, v_next_order
  from public.players
  where game_id = p_game_id;

  v_slots_left := greatest(0, v_game.max_players - v_existing_count);
  if v_slots_left = 0 then
    return jsonb_build_object('added', 0, 'message', 'A sala já está cheia.');
  end if;

  v_start_bal := coalesce(v_game.starting_balance, 15000);

  for v_bot in
    select * from (
      values
        ('Barão Bot',    '#f59e0b', '🤖', 'comerciante'),
        ('Dra. Raposa',  '#ec4899', '🦊', 'advogado'),
        ('Sr. Cofre',    '#38bdf8', '🦉', 'contador'),
        ('Mestre Obra',  '#a855f7', '🏗️', 'construtor')
    ) as t(name, color, emoji, prof)
    where not exists (
      select 1 from public.players p
      where p.game_id = p_game_id and p.display_name = t.name
    )
    limit v_slots_left
  loop
    v_next_order := v_next_order + 1;
    insert into public.players (
      game_id, user_id, is_bot, display_name, avatar_color, avatar_emoji,
      balance, turn_order, profession, profession_chosen
    ) values (
      p_game_id, null, true, v_bot.name, v_bot.color, v_bot.emoji,
      v_start_bal, v_next_order, v_bot.prof, true
    );
    v_added := v_added + 1;
  end loop;

  if v_added > 0 then
    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (
      p_game_id, null, 'system',
      '🤖 NPCs entraram na República!',
      format('%s jogador(es) controlado(s) por IA preencheram a sala.', v_added)
    );
  end if;

  return jsonb_build_object('added', v_added);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. REMOVER NPCs (APENAS NO LOBBY, ANTES DE INICIAR)
-- -----------------------------------------------------------------------------

create or replace function public.remove_bots(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_removed int := 0;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.host_id <> v_uid then
    raise exception 'Apenas o anfitrião pode remover NPCs.';
  end if;
  if v_game.status <> 'lobby' then
    raise exception 'NPCs só podem ser removidos antes da partida iniciar.';
  end if;

  delete from public.players
  where game_id = p_game_id and is_bot = true;
  get diagnostics v_removed = row_count;

  return jsonb_build_object('removed', v_removed);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. EXECUTAR O TURNO DO NPC ATUAL (COM TRAVA DE CONCORRÊNCIA FOR UPDATE)
-- -----------------------------------------------------------------------------

create or replace function public.play_bot_turn(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_bot public.players;
  v_laws public.laws;
  v_die1 int;
  v_die2 int;
  v_total int;
  v_old_pos int;
  v_new_pos int;
  v_passed_start boolean := false;
  v_salary bigint := 2000;
  v_income_tax bigint := 0;
  v_tile record;
  v_prop public.properties;
  v_owner public.players;
  v_rent bigint := 0;
  v_tax bigint := 0;
  v_monopoly_count int := 0;
  v_monopoly_total int := 0;
  v_chance_idx int;
  v_chance_delta bigint := 0;
  v_upgrade_cost bigint := 0;
  v_maint_cost bigint := 0;
  v_has_auction boolean := false;
  v_open_auction public.auctions;
  v_auc_tile record;
  v_min_bid bigint := 0;
  v_action_msg text := '';
  v_next_turn_id uuid;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  -- Garante que quem disparou é membro desta sala
  if not exists (
    select 1 from public.players where game_id = p_game_id and user_id = v_uid
  ) then
    raise exception 'Você não participa desta sala.';
  end if;

  -- Trava a partida para evitar dois clientes rodarem o mesmo NPC ao mesmo tempo
  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then
    return jsonb_build_object('skipped', true, 'reason', 'not_active');
  end if;

  select * into v_bot
  from public.players
  where id = v_game.current_turn_player_id and game_id = p_game_id;

  if v_bot.id is null or v_bot.is_bot = false then
    return jsonb_build_object('skipped', true, 'reason', 'not_bot_turn');
  end if;

  select * into v_laws from public.laws where game_id = p_game_id;

  -- Se o bot estiver preso, tenta pagar fiança se tiver folga, senão passa a vez
  if v_bot.in_jail_until is not null and v_bot.in_jail_until > now() then
    if v_bot.balance >= 3500 then
      update public.players
      set balance = balance - 1500, in_jail_until = null
      where id = v_bot.id
      returning * into v_bot;

      update public.games set treasury = treasury + 1500 where id = p_game_id;
      v_action_msg := format('%s pagou R$ 1.500 de fiança e saiu da Cadeia!', v_bot.display_name);
    else
      v_next_turn_id := public.advance_turn_internal(p_game_id, v_bot.id);
      insert into public.events (game_id, actor_player_id, kind, title, body, metadata)
      values (
        p_game_id, v_bot.id, 'jail',
        format('%s continua na Cadeia', v_bot.display_name),
        format('%s passou a vez cumprindo pena.', v_bot.display_name),
        jsonb_build_object('next_turn_player_id', v_next_turn_id, 'awaiting_turn_action', false)
      );
      return jsonb_build_object('bot_id', v_bot.id, 'next_turn_player_id', v_next_turn_id, 'message', 'Bot na cadeia');
    end if;
  end if;

  -- Rola os dados
  v_die1 := floor(random() * 6 + 1)::int;
  v_die2 := floor(random() * 6 + 1)::int;
  v_total := v_die1 + v_die2;

  v_old_pos := v_bot.position;
  v_new_pos := (v_old_pos + v_total) % 40;
  v_passed_start := (v_old_pos + v_total) >= 40;

  if v_passed_start then
    v_income_tax := floor(v_salary * coalesce(v_laws.income_tax_rate, 0.05));
    v_salary := v_salary - v_income_tax;
    update public.players
    set position = v_new_pos, balance = balance + v_salary
    where id = v_bot.id
    returning * into v_bot;

    if v_income_tax > 0 then
      update public.games set treasury = treasury + v_income_tax where id = p_game_id;
    end if;
  else
    update public.players
    set position = v_new_pos
    where id = v_bot.id
    returning * into v_bot;
  end if;

  select * into v_tile from public.get_tile_config(v_new_pos);

  -- Resolve a casa
  if v_tile.kind = 'property' then
    select * into v_prop
    from public.properties
    where game_id = p_game_id and tile_index = v_new_pos;

    select exists (
      select 1 from public.auctions
      where game_id = p_game_id and tile_index = v_new_pos and settled = false
    ) into v_has_auction;

    if v_prop.id is null or v_prop.owner_id is null then
      -- Imóvel livre: bot compra se mantiver reserva de R$ 1.200
      if not v_has_auction and v_bot.balance >= (v_tile.price + 1200) then
        update public.players
        set balance = balance - v_tile.price, influence = influence + 2
        where id = v_bot.id
        returning * into v_bot;

        insert into public.properties (game_id, tile_index, owner_id, level, condition)
        values (p_game_id, v_new_pos, v_bot.id, 0, 100)
        on conflict (game_id, tile_index) do update
        set owner_id = v_bot.id, level = 0, condition = 100, is_mortgaged = false, updated_at = now();

        insert into public.transactions (game_id, from_player_id, amount, kind, description)
        values (p_game_id, v_bot.id, v_tile.price, 'purchase', format('Compra de %s', v_tile.name));

        v_action_msg := format('Tirou %s+%s e comprou %s por R$ %s!', v_die1, v_die2, v_tile.name, v_tile.price);
      elsif not v_has_auction and random() < 0.25 then
        -- Manda para leilão para agitar a sala!
        insert into public.auctions (
          game_id, tile_index, kind, seller_id, starting_price, min_price,
          current_bid, duration_seconds, ends_at
        ) values (
          p_game_id, v_new_pos, 'english', null,
          greatest(100, floor(v_tile.price * 0.5)::bigint),
          greatest(100, floor(v_tile.price * 0.5)::bigint),
          0, 180, now() + interval '3 minutes'
        );
        v_action_msg := format('Tirou %s+%s em %s e mandou o terreno para leilão!', v_die1, v_die2, v_tile.name);
      else
        v_action_msg := format('Tirou %s+%s em %s e decidiu guardar caixa.', v_die1, v_die2, v_tile.name);
      end if;

    elsif v_prop.owner_id = v_bot.id then
      -- Imóvel próprio: reforma ou evolui se tiver folga
      if v_prop.condition < 70 then
        v_maint_cost := greatest(100, floor((100 - v_prop.condition) * v_tile.price * 0.002)::bigint);
        if v_bot.balance >= v_maint_cost + 1000 then
          update public.players set balance = balance - v_maint_cost where id = v_bot.id returning * into v_bot;
          update public.properties set condition = 100, updated_at = now() where id = v_prop.id;
          v_action_msg := format('Tirou %s+%s em %s e reformou o imóvel!', v_die1, v_die2, v_tile.name);
        else
          v_action_msg := format('Tirou %s+%s e visitou seu imóvel %s.', v_die1, v_die2, v_tile.name);
        end if;
      elsif v_prop.level < 4 and not v_prop.is_mortgaged and not v_has_auction then
        v_upgrade_cost := floor(v_tile.price * (0.55 + v_prop.level * 0.35))::bigint;
        if v_bot.profession = 'construtor' then
          v_upgrade_cost := floor(v_upgrade_cost * 0.85)::bigint;
        end if;
        if v_bot.balance >= v_upgrade_cost + 2500 then
          update public.players
          set balance = balance - v_upgrade_cost, influence = influence + 3
          where id = v_bot.id returning * into v_bot;
          update public.properties set level = level + 1, updated_at = now() where id = v_prop.id;
          v_action_msg := format('Tirou %s+%s e construiu em %s (Nível %s)!', v_die1, v_die2, v_tile.name, v_prop.level + 1);
        else
          v_action_msg := format('Tirou %s+%s e visitou seu imóvel %s.', v_die1, v_die2, v_tile.name);
        end if;
      else
        v_action_msg := format('Tirou %s+%s e visitou seu imóvel %s.', v_die1, v_die2, v_tile.name);
      end if;

    elsif not v_prop.is_mortgaged then
      -- Imóvel de outro jogador: paga aluguel!
      select * into v_owner from public.players where id = v_prop.owner_id;
      v_rent := v_tile.base_rent * (1 + v_prop.level);

      select count(*) into v_monopoly_total
      from generate_series(0, 39) as idx
      cross join lateral public.get_tile_config(idx) tc
      where tc.district = v_tile.district;

      select count(*) into v_monopoly_count
      from public.properties p
      cross join lateral public.get_tile_config(p.tile_index) tc
      where p.game_id = p_game_id and p.owner_id = v_prop.owner_id and tc.district = v_tile.district;

      if v_monopoly_total > 0 and v_monopoly_count = v_monopoly_total then
        v_rent := floor(v_rent * 1.5)::bigint;
      end if;
      v_rent := greatest(50, floor(v_rent * (0.4 + 0.6 * (v_prop.condition::numeric / 100.0)))::bigint);

      update public.players set balance = balance - v_rent where id = v_bot.id returning * into v_bot;
      update public.players set balance = balance + v_rent where id = v_owner.id;

      insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
      values (p_game_id, v_bot.id, v_owner.id, v_rent, 'rent', format('Aluguel de %s', v_tile.name));

      v_action_msg := format('Tirou %s+%s em %s e pagou R$ %s de aluguel para %s!', v_die1, v_die2, v_tile.name, v_rent, v_owner.display_name);
    else
      v_action_msg := format('Tirou %s+%s em %s (imóvel hipotecado, sem aluguel).', v_die1, v_die2, v_tile.name);
    end if;

  elsif v_tile.kind = 'tax' then
    v_tax := greatest(200, floor(15000 * coalesce(v_laws.property_tax_rate, 0.04) * coalesce(v_game.inflation_rate, 1.0))::bigint);
    if v_new_pos = 35 then v_tax := floor(v_tax * 1.4)::bigint; end if;

    update public.players set balance = balance - v_tax where id = v_bot.id returning * into v_bot;
    update public.games set treasury = treasury + v_tax where id = p_game_id;

    insert into public.transactions (game_id, from_player_id, amount, kind, description)
    values (p_game_id, v_bot.id, v_tax, 'tax', v_tile.name);

    v_action_msg := format('Tirou %s+%s em %s e pagou R$ %s de imposto.', v_die1, v_die2, v_tile.name, v_tax);

  elsif v_tile.kind = 'chance' then
    v_chance_idx := floor(random() * 4 + 1)::int;
    if v_chance_idx = 1 then
      v_chance_delta := 1000;
      v_action_msg := format('Tirou %s+%s em Sorte ou Azar: recebeu +R$ 1.000 de dividendos!', v_die1, v_die2);
    elsif v_chance_idx = 2 then
      v_chance_delta := -600;
      v_action_msg := format('Tirou %s+%s em Sorte ou Azar: pagou R$ 600 de multa.', v_die1, v_die2);
    elsif v_chance_idx = 3 then
      v_chance_delta := 700;
      v_action_msg := format('Tirou %s+%s em Sorte ou Azar: ganhou +R$ 700 em contrato!', v_die1, v_die2);
    else
      v_chance_delta := -400;
      v_action_msg := format('Tirou %s+%s em Sorte ou Azar: despesa imprevista de R$ 400.', v_die1, v_die2);
    end if;

    update public.players set balance = balance + v_chance_delta where id = v_bot.id returning * into v_bot;
  else
    v_action_msg := format('Tirou %s+%s e parou em %s.', v_die1, v_die2, v_tile.name);
  end if;

  -- Bônus de IA: se houver leilão inglês aberto na sala, o bot pode disputar o lance!
  select * into v_open_auction
  from public.auctions
  where game_id = p_game_id
    and settled = false
    and kind = 'english'
    and ends_at > now()
    and coalesce(leader_id, '00000000-0000-0000-0000-000000000000'::uuid) <> v_bot.id
    and coalesce(seller_id, '00000000-0000-0000-0000-000000000000'::uuid) <> v_bot.id
  order by created_at asc
  limit 1;

  if v_open_auction.id is not null then
    select * into v_auc_tile from public.get_tile_config(v_open_auction.tile_index);
    v_min_bid := greatest(v_open_auction.starting_price, v_open_auction.current_bid + 100);
    if v_min_bid <= floor(v_auc_tile.price * 0.85) and v_min_bid <= floor(v_bot.balance * 0.45) then
      insert into public.bids (auction_id, player_id, amount)
      values (v_open_auction.id, v_bot.id, v_min_bid);

      update public.auctions
      set current_bid = v_min_bid, leader_id = v_bot.id
      where id = v_open_auction.id;

      v_action_msg := v_action_msg || format(' Também deu lance de R$ %s no leilão de %s!', v_min_bid, v_auc_tile.name);
    end if;
  end if;

  -- Avança a vez para o próximo jogador
  v_next_turn_id := public.advance_turn_internal(p_game_id, v_bot.id);

  insert into public.events (game_id, actor_player_id, kind, title, body, metadata)
  values (
    p_game_id, v_bot.id, 'roll',
    format('🤖 %s jogou (%s+%s)', v_bot.display_name, v_die1, v_die2),
    v_action_msg,
    jsonb_build_object(
      'die1', v_die1,
      'die2', v_die2,
      'new_position', v_new_pos,
      'next_turn_player_id', v_next_turn_id,
      'awaiting_turn_action', false,
      'is_bot', true
    )
  );

  return jsonb_build_object(
    'bot_id', v_bot.id,
    'bot_name', v_bot.display_name,
    'die1', v_die1,
    'die2', v_die2,
    'new_position', v_new_pos,
    'next_turn_player_id', v_next_turn_id,
    'awaiting_turn_action', false,
    'message', v_action_msg
  );
end;
$$;

-- Permissões seguras
revoke execute on function public.fill_with_bots(uuid) from public, anon;
revoke execute on function public.remove_bots(uuid) from public, anon;
revoke execute on function public.play_bot_turn(uuid) from public, anon;

grant execute on function public.fill_with_bots(uuid) to authenticated;
grant execute on function public.remove_bots(uuid) to authenticated;
grant execute on function public.play_bot_turn(uuid) to authenticated;
