-- =============================================================================
-- REPÚBLICA DO LUCRO — Perfis de Jogador, Estatísticas e Conquistas Permanentes
-- =============================================================================

-- 1. Estatísticas permanentes na tabela profiles
alter table public.profiles
  add column if not exists games_won int not null default 0,
  add column if not exists games_played int not null default 0,
  add column if not exists best_legacy int not null default 0;

-- 2. Tabela de conquistas permanentes por usuário
create table if not exists public.player_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  unlocked_at timestamptz not null default now(),
  unique (user_id, code)
);

alter table public.player_achievements enable row level security;

drop policy if exists "player_achievements_select_all_auth" on public.player_achievements;
create policy "player_achievements_select_all_auth" on public.player_achievements
  for select to authenticated
  using (true);

-- 3. Função interna: registra estatísticas e desbloqueia conquistas ao encerrar partida
create or replace function public.record_season_stats_internal(
  p_game_id uuid,
  p_winner_player_id uuid,
  p_win_reason text default 'season_end'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pl record;
  v_prop_val bigint;
  v_net_worth bigint;
  v_legacy int;
  v_is_winner boolean;
  v_new_wins int;
  v_founded_ipo boolean;
begin
  for v_pl in
    select * from public.players
    where game_id = p_game_id and user_id is not null
  loop
    select coalesce(sum(round(tc.price * (1 + pr.level * 0.5))), 0)::bigint
    into v_prop_val
    from public.properties pr
    cross join lateral public.get_tile_config(pr.tile_index) tc
    where pr.game_id = p_game_id and pr.owner_id = v_pl.id;

    v_net_worth := v_pl.balance + v_prop_val;
    v_legacy := (round(v_net_worth / 200.0) + v_pl.reputation * 2 + v_pl.influence * 3)::int;
    v_is_winner := (p_winner_player_id is not null and v_pl.id = p_winner_player_id);

    update public.profiles
    set games_played = games_played + 1,
        games_won = games_won + (case when v_is_winner then 1 else 0 end),
        best_legacy = greatest(best_legacy, v_legacy)
    where id = v_pl.user_id
    returning games_won into v_new_wins;

    -- Conquistas de vitória
    if v_is_winner then
      insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'first_win') on conflict do nothing;
      if coalesce(v_new_wins, 0) >= 3 then
        insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'veteran_3') on conflict do nothing;
      end if;
      if coalesce(v_new_wins, 0) >= 10 then
        insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'legend_10') on conflict do nothing;
      end if;
      if p_win_reason = 'monopoly' then
        insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'monopoly_king') on conflict do nothing;
      end if;
      if p_win_reason = 'survivor' then
        insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'last_survivor') on conflict do nothing;
      end if;
    end if;

    -- Conquistas de desempenho na partida
    if v_net_worth >= 100000 then
      insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'tycoon') on conflict do nothing;
    end if;
    if v_legacy >= 1000 then
      insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'high_legacy') on conflict do nothing;
    end if;
    if v_pl.office = 'prefeito' then
      insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'elected_mayor') on conflict do nothing;
    end if;
    if v_pl.reputation >= 80 then
      insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'clean_hands') on conflict do nothing;
    end if;

    select exists (
      select 1 from public.companies
      where game_id = p_game_id and founder_player_id = v_pl.id
    ) into v_founded_ipo;
    if v_founded_ipo then
      insert into public.player_achievements (user_id, code) values (v_pl.user_id, 'wall_street') on conflict do nothing;
    end if;
  end loop;
end;
$$;

revoke execute on function public.record_season_stats_internal(uuid, uuid, text) from public, anon, authenticated;

-- 4. Atualiza check_bankruptcy_and_victory para gravar estatísticas & conquistas ao encerrar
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

    perform public.record_season_stats_internal(p_game_id, v_winner_id, 'survivor');

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (
      p_game_id, v_winner_id, 'system', '🏆 VITÓRIA POR FALÊNCIA DOS RIVAIS!',
      format('%s foi o único sobrevivente e conquistou a República do Lucro!', coalesce(v_winner_name, 'O campeão'))
    );

    return true;
  end if;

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

    perform public.record_season_stats_internal(p_game_id, v_winner_id, 'monopoly');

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

-- 5. Atualiza finish_season_early para gravar estatísticas & conquistas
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

  perform public.record_season_stats_internal(p_game_id, v_winner_id, 'season_end');

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_winner_id, 'system', '🏆 TEMPORADA ENCERRADA!',
    format('O anfitrião encerrou a temporada! %s venceu com o maior Legado!', coalesce(v_winner_name, 'O líder'))
  );

  return v_game;
end;
$$;

-- 6. RPC pública (para autenticados) de leitura do perfil completo + conquistas de qualquer jogador
create or replace function public.get_player_profile(p_user_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_prof public.profiles;
  v_achievements jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_prof from public.profiles where id = v_target;
  if v_prof.id is null then
    raise exception 'Perfil não encontrado.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('code', pa.code, 'unlocked_at', pa.unlocked_at)
      order by pa.unlocked_at desc
    ),
    '[]'::jsonb
  )
  into v_achievements
  from public.player_achievements pa
  where pa.user_id = v_target;

  return jsonb_build_object(
    'user_id', v_prof.id,
    'display_name', v_prof.display_name,
    'friend_code', coalesce(v_prof.friend_code, ''),
    'games_won', v_prof.games_won,
    'games_played', v_prof.games_played,
    'best_legacy', v_prof.best_legacy,
    'created_at', v_prof.created_at,
    'achievements', v_achievements
  );
end;
$$;

revoke execute on function public.finish_season_early(uuid) from public, anon;
revoke execute on function public.get_player_profile(uuid) from public, anon;
grant execute on function public.finish_season_early(uuid) to authenticated;
grant execute on function public.get_player_profile(uuid) to authenticated;
