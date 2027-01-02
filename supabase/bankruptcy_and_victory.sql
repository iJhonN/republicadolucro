-- =============================================================================
-- REPÚBLICA DO LUCRO — Sistema de Falência Real + Vitória Automática + Encerrar
-- =============================================================================

-- 1. Função auxiliar interna: declara falências e checa vitória automática
create or replace function public.check_bankruptcy_and_victory(p_game_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games;
  v_pl record;
  v_prop_count int := 0;
  v_prop_val bigint := 0;
  v_net_worth bigint := 0;
  v_total_players int := 0;
  v_alive_count int := 0;
  v_winner_id uuid;
  v_winner_name text;
begin
  select * into v_game from public.games where id = p_game_id;
  if v_game.id is null or v_game.status <> 'active' then
    return false;
  end if;

  -- A) Verifica falências: saldo < 0 sem imóveis OU patrimônio líquido < 0
  for v_pl in
    select * from public.players
    where game_id = p_game_id and is_bankrupt = false and balance < 0
    for update
  loop
    select
      count(*),
      coalesce(sum(round(tc.price * (1 + pr.level * 0.5))), 0)::bigint
    into v_prop_count, v_prop_val
    from public.properties pr
    cross join lateral public.get_tile_config(pr.tile_index) tc
    where pr.game_id = p_game_id and pr.owner_id = v_pl.id;

    v_net_worth := v_pl.balance + v_prop_val;

    if v_prop_count = 0 or v_net_worth < 0 then
      update public.players
      set is_bankrupt = true, office = 'none'
      where id = v_pl.id;

      -- Libera eventuais imóveis restantes de volta para o banco
      if v_prop_count > 0 then
        update public.properties
        set owner_id = null, level = 0, condition = 100, is_mortgaged = false, updated_at = now()
        where game_id = p_game_id and owner_id = v_pl.id;
      end if;

      insert into public.events (game_id, actor_player_id, kind, title, body)
      values (
        p_game_id, v_pl.id, 'system', '💀 Falência declarada!',
        format('%s faliu (saldo R$ %s) e está fora da disputa pela República!', v_pl.display_name, v_pl.balance)
      );
    end if;
  end loop;

  -- B) Vitória por Último Sobrevivente (quando há 2+ jogadores e só sobra 1 ativo)
  select
    count(*),
    count(*) filter (where is_bankrupt = false)
  into v_total_players, v_alive_count
  from public.players
  where game_id = p_game_id;

  if v_total_players >= 2 and v_alive_count <= 1 then
    select pl.id, pl.display_name
    into v_winner_id, v_winner_name
    from public.players pl
    left join (
      select pr.owner_id, sum(round(tc.price * (1 + pr.level * 0.5))) as prop_val
      from public.properties pr
      cross join lateral public.get_tile_config(pr.tile_index) tc
      where pr.game_id = p_game_id
      group by pr.owner_id
    ) pv on pv.owner_id = pl.id
    where pl.game_id = p_game_id
    order by pl.is_bankrupt asc, (round((pl.balance + coalesce(pv.prop_val, 0)) / 200.0) + pl.reputation * 2 + pl.influence * 3) desc
    limit 1;

    update public.games
    set status = 'finished',
        winner_player_id = v_winner_id,
        awaiting_turn_action = false
    where id = p_game_id;

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (
      p_game_id, v_winner_id, 'system', '🏆 VITÓRIA POR FALÊNCIA DOS RIVAIS!',
      format('%s foi o único sobrevivente e conquistou a República do Lucro!', coalesce(v_winner_name, 'O campeão'))
    );

    return true;
  end if;

  -- C) Vitória por Monopólio Absoluto (dominar todos os 22 imóveis do tabuleiro)
  select pl.id, pl.display_name
  into v_winner_id, v_winner_name
  from public.players pl
  where pl.game_id = p_game_id
    and pl.is_bankrupt = false
    and (
      select count(*) from public.properties pr
      where pr.game_id = p_game_id and pr.owner_id = pl.id
    ) >= 22
  limit 1;

  if v_winner_id is not null then
    update public.games
    set status = 'finished',
        winner_player_id = v_winner_id,
        awaiting_turn_action = false
    where id = p_game_id;

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (
      p_game_id, v_winner_id, 'system', '👑 MONOPÓLIO ABSOLUTO! FIM DE JOGO!',
      format('%s dominou todos os 22 imóveis da República do Lucro e venceu a temporada!', v_winner_name)
    );

    return true;
  end if;

  return false;
end;
$$;

revoke execute on function public.check_bankruptcy_and_victory(uuid) from public, anon, authenticated;

-- 2. Atualiza advance_turn_internal para checar falência/vitória e pular jogadores falidos
create or replace function public.advance_turn_internal(p_game_id uuid, p_current_player_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_finished boolean := false;
  v_cur_order int := 0;
  v_next_id uuid;
begin
  v_finished := public.check_bankruptcy_and_victory(p_game_id);
  if v_finished then
    return p_current_player_id;
  end if;

  select turn_order into v_cur_order from public.players where id = p_current_player_id;

  select id into v_next_id
  from public.players
  where game_id = p_game_id
    and is_bankrupt = false
    and turn_order > coalesce(v_cur_order, 0)
    and (in_jail_until is null or in_jail_until <= now())
  order by turn_order asc
  limit 1;

  if v_next_id is null then
    select id into v_next_id
    from public.players
    where game_id = p_game_id
      and is_bankrupt = false
      and (in_jail_until is null or in_jail_until <= now())
    order by turn_order asc
    limit 1;
  end if;

  -- Se todos os não-falidos estiverem presos, escolhe o próximo não-falido mesmo assim
  if v_next_id is null then
    select id into v_next_id
    from public.players
    where game_id = p_game_id and is_bankrupt = false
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

-- 3. RPC para o anfitrião encerrar a temporada antecipadamente e coroar o líder de Legado
create or replace function public.finish_season_early(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_winner_id uuid;
  v_winner_name text;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.host_id <> v_uid then
    raise exception 'Apenas o anfitrião pode encerrar a temporada antecipadamente.';
  end if;
  if v_game.status <> 'active' then
    raise exception 'A temporada não está ativa.';
  end if;

  -- Atualiza falências pendentes antes de fechar
  perform public.check_bankruptcy_and_victory(p_game_id);
  select * into v_game from public.games where id = p_game_id;
  if v_game.status = 'finished' then
    return v_game;
  end if;

  select pl.id, pl.display_name
  into v_winner_id, v_winner_name
  from public.players pl
  left join (
    select pr.owner_id, sum(round(tc.price * (1 + pr.level * 0.5))) as prop_val
    from public.properties pr
    cross join lateral public.get_tile_config(pr.tile_index) tc
    where pr.game_id = p_game_id
    group by pr.owner_id
  ) pv on pv.owner_id = pl.id
  where pl.game_id = p_game_id
  order by pl.is_bankrupt asc, (round((pl.balance + coalesce(pv.prop_val, 0)) / 200.0) + pl.reputation * 2 + pl.influence * 3) desc
  limit 1;

  update public.games
  set status = 'finished',
      winner_player_id = v_winner_id,
      awaiting_turn_action = false
  where id = p_game_id
  returning * into v_game;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_winner_id, 'system', '🏆 TEMPORADA ENCERRADA!',
    format('O anfitrião encerrou a temporada! %s venceu com o maior Legado!', coalesce(v_winner_name, 'O líder'))
  );

  return v_game;
end;
$$;

revoke execute on function public.finish_season_early(uuid) from public, anon;
grant execute on function public.finish_season_early(uuid) to authenticated;
