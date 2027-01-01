-- =============================================================================
-- REPÚBLICA DO LUCRO — FASE 4: Tempo Longo, Inflação, Antimonopólio, Procurador e Cron
-- =============================================================================

alter table public.players
  add column if not exists last_seen_at timestamptz not null default now(),
  add column if not exists attorney_player_id uuid references public.players(id) on delete set null;

alter table public.games
  add column if not exists winner_player_id uuid references public.players(id) on delete set null,
  add column if not exists last_economy_tick_at timestamptz not null default now();

-- -----------------------------------------------------------------------------
-- 1. RESUMO "ENQUANTO VOCÊ ESTAVA FORA"
-- -----------------------------------------------------------------------------

create or replace function public.get_while_away_summary(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_player public.players;
  v_since timestamptz;
  v_events jsonb;
  v_rent_earned bigint := 0;
  v_rent_paid bigint := 0;
  v_event_count int := 0;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_player
  from public.players
  where game_id = p_game_id and user_id = v_uid
  for update;

  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  v_since := v_player.last_seen_at;

  select count(*), coalesce(jsonb_agg(e order by e.created_at desc), '[]'::jsonb)
  into v_event_count, v_events
  from (
    select id, kind, title, body, created_at
    from public.events
    where game_id = p_game_id
      and created_at > v_since
      and (actor_player_id is null or actor_player_id <> v_player.id)
    order by created_at desc
    limit 12
  ) e;

  select coalesce(sum(amount), 0)::bigint
  into v_rent_earned
  from public.transactions
  where game_id = p_game_id and to_player_id = v_player.id and kind = 'rent' and created_at > v_since;

  select coalesce(sum(amount), 0)::bigint
  into v_rent_paid
  from public.transactions
  where game_id = p_game_id and from_player_id = v_player.id and kind = 'rent' and created_at > v_since;

  update public.players set last_seen_at = now() where id = v_player.id;

  return jsonb_build_object(
    'since', v_since,
    'event_count', v_event_count,
    'rent_earned', v_rent_earned,
    'rent_paid', v_rent_paid,
    'events', v_events
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. PROCURADOR (PARA QUEM ENTRA POUCO)
-- -----------------------------------------------------------------------------

create or replace function public.set_attorney(p_game_id uuid, p_attorney_player_id uuid default null)
returns public.players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_attorney public.players;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  if p_attorney_player_id is not null then
    select * into v_attorney from public.players where id = p_attorney_player_id and game_id = p_game_id;
    if v_attorney.id is null or v_attorney.id = v_me.id then
      raise exception 'Escolha outro jogador válido da sala como procurador.';
    end if;
  end if;

  update public.players
  set attorney_player_id = p_attorney_player_id
  where id = v_me.id
  returning * into v_me;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'system',
    case when p_attorney_player_id is null then 'Procuração revogada' else 'Procurador nomeado' end,
    case when p_attorney_player_id is null
      then v_me.display_name || ' revogou sua procuração.'
      else v_me.display_name || ' nomeou ' || v_attorney.display_name || ' como seu procurador.'
    end
  );

  return v_me;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. VIRADA ECONÔMICA (INFLAÇÃO, IMPOSTO PROGRESSIVO, ANTIMONOPÓLIO E FIM DE TEMPORADA)
-- -----------------------------------------------------------------------------

create or replace function public.run_economy_tick(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games;
  v_avg_balance numeric := 15000;
  v_new_inflation numeric(5,4);
  v_pl record;
  v_wealth_tax bigint;
  v_monopolies int;
  v_antimonopoly_tax bigint;
  v_total_collected bigint := 0;
  v_auc record;
  v_best_bid record;
  v_winner_id uuid;
  v_winner_name text;
begin
  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then
    return jsonb_build_object('skipped', true);
  end if;

  -- 1) Encerra leilões vencidos automaticamente
  for v_auc in
    select * from public.auctions
    where game_id = p_game_id and settled = false and ends_at <= now()
    for update
  loop
    select b.player_id, b.amount
    into v_best_bid
    from public.bids b
    join public.players pl on pl.id = b.player_id
    where b.auction_id = v_auc.id and pl.balance >= b.amount
    order by b.amount desc, b.created_at asc
    limit 1;

    if v_best_bid.player_id is not null then
      update public.players set balance = balance - v_best_bid.amount where id = v_best_bid.player_id;
      if v_auc.seller_id is not null then
        update public.players set balance = balance + v_best_bid.amount where id = v_auc.seller_id;
      end if;
      insert into public.properties (game_id, tile_index, owner_id, level, condition)
      values (p_game_id, v_auc.tile_index, v_best_bid.player_id, 0, 100)
      on conflict (game_id, tile_index)
      do update set owner_id = v_best_bid.player_id, is_mortgaged = false, updated_at = now();
      update public.auctions set settled = true, current_bid = v_best_bid.amount, leader_id = v_best_bid.player_id where id = v_auc.id;
    else
      update public.auctions set settled = true where id = v_auc.id;
    end if;
  end loop;

  -- 2) Calcula inflação dinâmica com base na média de dinheiro limpo em circulação
  select coalesce(avg(balance), 15000) into v_avg_balance from public.players where game_id = p_game_id;
  v_new_inflation := greatest(0.9500, least(1.6000, round((1.0 + greatest(0, (v_avg_balance - 20000) / 100000.0))::numeric, 4)));

  -- 3) Imposto progressivo + Lei Antimonopólio (freia líder disparado e abastece o Cofre Público)
  for v_pl in select * from public.players where game_id = p_game_id for update loop
    v_wealth_tax := 0;
    v_antimonopoly_tax := 0;

    if v_pl.balance > 25000 then
      v_wealth_tax := round((v_pl.balance - 25000) * 0.03)::bigint;
    end if;

    -- Conta quantos bairros inteiros o jogador domina
    select count(*) into v_monopolies
    from (
      select tc.district
      from generate_series(0, 39) as gs(i)
      cross join lateral public.get_tile_config(gs.i) tc
      where tc.district is not null
      group by tc.district
      having count(*) = (
        select count(*) from public.properties pr
        cross join lateral public.get_tile_config(pr.tile_index) tc2
        where pr.game_id = p_game_id and pr.owner_id = v_pl.id and tc2.district = tc.district
      )
    ) m;

    if v_monopolies >= 2 then
      v_antimonopoly_tax := v_monopolies * 800;
    end if;

    if (v_wealth_tax + v_antimonopoly_tax) > 0 then
      update public.players
      set balance = greatest(0, balance - (v_wealth_tax + v_antimonopoly_tax))
      where id = v_pl.id;

      v_total_collected := v_total_collected + v_wealth_tax + v_antimonopoly_tax;

      insert into public.transactions (game_id, from_player_id, amount, kind, description)
      values (
        p_game_id, v_pl.id, v_wealth_tax + v_antimonopoly_tax, 'progressive_tax',
        'Imposto progressivo / Lei Antimonopólio (' || v_monopolies || ' monopólio(s))'
      );
    end if;
  end loop;

  update public.games
  set inflation_rate = v_new_inflation,
      treasury = treasury + v_total_collected,
      last_economy_tick_at = now()
  where id = p_game_id;

  insert into public.events (game_id, kind, title, body)
  values (
    p_game_id, 'economy', 'Boletim Econômico da República',
    'Inflação ajustada para ' || to_char(v_new_inflation, 'FM0.00') || 'x. Arrecadação progressiva/antimonopólio: R$ ' || v_total_collected || ' para o Cofre Público.'
  );

  -- 4) Verifica se a temporada chegou ao fim
  if v_game.ends_at is not null and v_game.ends_at <= now() then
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
    order by (round((pl.balance + coalesce(pv.prop_val, 0)) / 200.0) + pl.reputation * 2 + pl.influence * 3) desc
    limit 1;

    update public.games
    set status = 'finished', winner_player_id = v_winner_id
    where id = p_game_id;

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (
      p_game_id, v_winner_id, 'system', 'FIM DA TEMPORADA!',
      coalesce(v_winner_name, 'Um cidadão') || ' conquistou o maior Legado e venceu a temporada da República do Lucro!'
    );
  end if;

  return jsonb_build_object(
    'inflation_rate', v_new_inflation,
    'collected', v_total_collected,
    'finished', (v_game.ends_at is not null and v_game.ends_at <= now())
  );
end;
$$;

-- Wrapper autenticado para o anfitrião disparar a virada econômica manualmente
create or replace function public.trigger_economy_tick(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  select * into v_game from public.games where id = p_game_id;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.host_id <> v_uid then raise exception 'Apenas o anfitrião pode disparar o Boletim Econômico.'; end if;

  return public.run_economy_tick(p_game_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. REINICIAR TEMPORADA (APENAS ANFITRIÃO)
-- -----------------------------------------------------------------------------

create or replace function public.restart_season(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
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
      is_bankrupt = false
  where game_id = p_game_id;

  update public.games
  set status = 'active',
      treasury = 50000,
      inflation_rate = 1.0000,
      winner_player_id = null,
      started_at = now(),
      ends_at = now() + (v_game.season_days || ' days')::interval,
      last_economy_tick_at = now()
  where id = p_game_id
  returning * into v_game;

  insert into public.events (game_id, kind, title, body)
  values (p_game_id, 'system', 'Nova Temporada Iniciada!', 'Todos recomeçaram com R$ 15.000. Boa sorte na nova disputa pelo Legado!');

  return v_game;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. SEGURANÇA: REVOGA EXECUTE DE ANON/PUBLIC NAS NOVAS RPCS
-- -----------------------------------------------------------------------------

revoke execute on function public.get_while_away_summary(uuid) from public, anon;
grant execute on function public.get_while_away_summary(uuid) to authenticated;

revoke execute on function public.set_attorney(uuid, uuid) from public, anon;
grant execute on function public.set_attorney(uuid, uuid) to authenticated;

revoke execute on function public.run_economy_tick(uuid) from public, anon, authenticated;

revoke execute on function public.trigger_economy_tick(uuid) from public, anon;
grant execute on function public.trigger_economy_tick(uuid) to authenticated;

revoke execute on function public.restart_season(uuid) from public, anon;
grant execute on function public.restart_season(uuid) to authenticated;
