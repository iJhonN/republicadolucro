-- =============================================================================
-- REPÚBLICA DO LUCRO — Financiar no Banco e Comprar Imóvel em 1 clique
-- =============================================================================

create or replace function public.buy_property_with_loan(p_game_id uuid)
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
  v_needed bigint := 0;
  v_props_value bigint := 0;
  v_net_worth bigint := 0;
  v_limit bigint := 5000;
  v_current_debt bigint := 0;
  v_available_credit bigint := 0;
  v_total_due bigint := 0;
  v_prop public.properties;
  v_next_turn_id uuid;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then
    raise exception 'Partida não está ativa.';
  end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  if v_game.current_turn_player_id is not null and v_game.current_turn_player_id <> v_player.id then
    raise exception 'Você só pode comprar imóveis na sua vez.';
  end if;

  select * into v_tile from public.get_tile_config(v_player.position);
  if v_tile.kind <> 'property' then
    raise exception 'Esta casa não é um imóvel comprável.';
  end if;

  if exists (
    select 1 from public.auctions
    where game_id = p_game_id and tile_index = v_player.position and settled = false
  ) then
    raise exception 'Este imóvel está em leilão ativo — dê seu lance no Mercado!';
  end if;

  select * into v_existing
  from public.properties
  where game_id = p_game_id and tile_index = v_player.position;

  if v_existing.id is not null and v_existing.owner_id is not null then
    raise exception 'Este imóvel já pertence a outro jogador.';
  end if;

  v_needed := greatest(0::bigint, v_tile.price - v_player.balance);

  if v_needed > 0 then
    select coalesce(sum(round(tc.price * (1 + pr.level * 0.5))), 0)::bigint
    into v_props_value
    from public.properties pr
    cross join lateral public.get_tile_config(pr.tile_index) tc
    where pr.game_id = p_game_id and pr.owner_id = v_player.id;

    v_net_worth := greatest(0, v_player.balance) + v_props_value;
    v_limit := greatest(5000::bigint, round(v_net_worth * 0.50)::bigint);

    select coalesce(sum(remaining), 0)::bigint
    into v_current_debt
    from public.loans
    where game_id = p_game_id
      and borrower_player_id = v_player.id
      and lender_player_id is null
      and remaining > 0;

    v_available_credit := greatest(0::bigint, v_limit - v_current_debt);

    if v_needed > v_available_credit then
      raise exception 'Crédito bancário insuficiente. Faltam R$ %, mas seu limite disponível é R$ %.',
        v_needed, v_available_credit;
    end if;

    v_total_due := round(v_needed * 1.08)::bigint;

    insert into public.loans (
      game_id, borrower_player_id, lender_player_id, principal, remaining, interest_rate, due_at
    ) values (
      p_game_id, v_player.id, null, v_needed, v_total_due, 0.0800, now() + interval '7 days'
    );

    insert into public.transactions (game_id, to_player_id, amount, kind, description)
    values (p_game_id, v_player.id, v_needed, 'bank_loan', format('Financiamento para compra de %s (8%% juros)', v_tile.name));

    update public.players
    set balance = balance + v_needed
    where id = v_player.id
    returning * into v_player;
  end if;

  -- Efetua a compra do imóvel
  update public.players
  set balance = balance - v_tile.price,
      influence = influence + 2
  where id = v_player.id;

  insert into public.properties (game_id, tile_index, owner_id, level, condition)
  values (p_game_id, v_player.position, v_player.id, 0, 100)
  on conflict (game_id, tile_index)
  do update set owner_id = v_player.id, level = 0, condition = 100, is_mortgaged = false, updated_at = now()
  returning * into v_prop;

  insert into public.transactions (game_id, from_player_id, amount, kind, description)
  values (p_game_id, v_player.id, v_tile.price, 'purchase', format('Compra financiada de %s', v_tile.name));

  if v_game.awaiting_turn_action then
    v_next_turn_id := public.advance_turn_internal(p_game_id, v_player.id);
  else
    v_next_turn_id := v_game.current_turn_player_id;
  end if;

  insert into public.events (game_id, actor_player_id, kind, title, body, metadata)
  values (
    p_game_id, v_player.id, 'purchase',
    '🏦 Imóvel comprado com financiamento!',
    case
      when v_needed > 0 then
        format('%s financiou R$ %s no Banco e comprou %s por R$ %s!', v_player.display_name, v_needed, v_tile.name, v_tile.price)
      else
        format('%s comprou %s por R$ %s!', v_player.display_name, v_tile.name, v_tile.price)
    end,
    jsonb_build_object(
      'next_turn_player_id', v_next_turn_id,
      'awaiting_turn_action', false
    )
  );

  return v_prop;
end;
$$;

revoke execute on function public.buy_property_with_loan(uuid) from public, anon;
grant execute on function public.buy_property_with_loan(uuid) to authenticated;
