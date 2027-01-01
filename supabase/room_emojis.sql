-- =============================================================================
-- REPÚBLICA DO LUCRO — Emojis automáticos e exclusivos por sala
-- =============================================================================

-- 1. Escolhe um emoji livre na sala automaticamente
create or replace function public.pick_free_emoji(p_game_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pool text[] := array['🎩','🦁','🦊','🦉','🦅','🦈','🐉','👑','💎','🚀','🎯','🤖'];
  v_emoji text;
begin
  foreach v_emoji in array v_pool loop
    if not exists (
      select 1 from public.players
      where game_id = p_game_id and avatar_emoji = v_emoji
    ) then
      return v_emoji;
    end if;
  end loop;
  return '🎩';
end;
$$;

-- 2. Escolhe uma cor livre na sala automaticamente
create or replace function public.pick_free_color(p_game_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pool text[] := array['#10b981','#f59e0b','#ec4899','#38bdf8','#a855f7'];
  v_color text;
begin
  foreach v_color in array v_pool loop
    if not exists (
      select 1 from public.players
      where game_id = p_game_id and avatar_color = v_color
    ) then
      return v_color;
    end if;
  end loop;
  return '#10b981';
end;
$$;

revoke execute on function public.pick_free_emoji(uuid) from public, anon, authenticated;
revoke execute on function public.pick_free_color(uuid) from public, anon, authenticated;

-- 3. Atualiza create_game para definir emoji e cor automaticamente (sem usar emoji do perfil)
create or replace function public.create_game(
  p_name text,
  p_season_days int default 21,
  p_live_mode boolean default false,
  p_starting_balance bigint default 15000
)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_code text;
  v_start_bal bigint;
  v_game public.games;
  v_player public.players;
  v_emoji text;
  v_color text;
begin
  if v_uid is null then raise exception 'Faça login para criar uma sala.'; end if;
  if trim(coalesce(p_name, '')) = '' then raise exception 'Informe um nome para a sala.'; end if;

  v_start_bal := greatest(3000::bigint, least(200000::bigint, coalesce(p_starting_balance, 15000)));

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    insert into public.profiles (id, display_name) values (v_uid, 'Cidadão') returning * into v_profile;
  end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.games where invite_code = v_code);
  end loop;

  insert into public.games (name, invite_code, host_id, season_days, live_mode, starting_balance)
  values (trim(p_name), v_code, v_uid, coalesce(p_season_days, 21), coalesce(p_live_mode, false), v_start_bal)
  returning * into v_game;

  insert into public.laws (game_id) values (v_game.id);

  v_emoji := public.pick_free_emoji(v_game.id);
  v_color := public.pick_free_color(v_game.id);

  insert into public.players (game_id, user_id, display_name, avatar_color, avatar_emoji, turn_order, balance)
  values (v_game.id, v_uid, v_profile.display_name, v_color, v_emoji, 1, v_start_bal)
  returning * into v_player;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_game.id, v_player.id, 'system', 'Sala fundada!',
    v_player.display_name || ' fundou "' || v_game.name || '" (saldo inicial R$ ' || v_start_bal || '). Código: ' || v_game.invite_code
  );

  return v_game;
end;
$$;

-- 4. Atualiza join_game_by_code para atribuir emoji e cor livres automaticamente
create or replace function public.join_game_by_code(p_invite_code text)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_profile public.profiles;
  v_existing public.players;
  v_count int;
  v_player public.players;
  v_emoji text;
  v_color text;
begin
  if v_uid is null then raise exception 'Faça login para entrar em uma sala.'; end if;

  select * into v_game from public.games
  where invite_code = upper(trim(coalesce(p_invite_code, ''))) for update;

  if v_game.id is null then raise exception 'Código de convite não encontrado.'; end if;

  select * into v_existing from public.players where game_id = v_game.id and user_id = v_uid;
  if v_existing.id is not null then return v_game; end if;

  if v_game.status = 'finished' then raise exception 'Esta temporada já foi encerrada.'; end if;

  select count(*) into v_count from public.players where game_id = v_game.id;
  if v_count >= v_game.max_players then
    raise exception 'Sala cheia (máximo de % jogadores).', v_game.max_players;
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    insert into public.profiles (id, display_name) values (v_uid, 'Cidadão') returning * into v_profile;
  end if;

  v_emoji := public.pick_free_emoji(v_game.id);
  v_color := public.pick_free_color(v_game.id);

  insert into public.players (game_id, user_id, display_name, avatar_color, avatar_emoji, turn_order, balance)
  values (v_game.id, v_uid, v_profile.display_name, v_color, v_emoji, v_count + 1, v_game.starting_balance)
  returning * into v_player;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (v_game.id, v_player.id, 'join', 'Novo cidadão na cidade', v_player.display_name || ' entrou na sala.');

  return v_game;
end;
$$;

-- 5. Atualiza fill_with_bots para nunca repetir emoji/cor já em uso na sala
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
  v_emoji text;
  v_color text;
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
        ('Barão Bot',   'comerciante'),
        ('Dra. Raposa', 'advogado'),
        ('Sr. Cofre',   'contador'),
        ('Mestre Obra', 'construtor')
    ) as t(name, prof)
    where not exists (
      select 1 from public.players p
      where p.game_id = p_game_id and p.display_name = t.name
    )
    limit v_slots_left
  loop
    v_next_order := v_next_order + 1;
    v_emoji := public.pick_free_emoji(p_game_id);
    v_color := public.pick_free_color(p_game_id);
    insert into public.players (
      game_id, user_id, is_bot, display_name, avatar_color, avatar_emoji,
      balance, turn_order, profession, profession_chosen
    ) values (
      p_game_id, null, true, v_bot.name, v_color, v_emoji,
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

-- 6. RPC para o jogador escolher/trocar seu emoji na sala (bloqueando os já em uso)
create or replace function public.change_player_emoji(p_game_id uuid, p_emoji text)
returns public.players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pool text[] := array['🎩','🦁','🦊','🦉','🦅','🦈','🐉','👑','💎','🚀','🎯','🤖'];
  v_me public.players;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if not (p_emoji = any(v_pool)) then
    raise exception 'Emoji inválido.';
  end if;

  -- Trava a sala para evitar colisão simultânea
  perform 1 from public.games where id = p_game_id for update;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  if exists (
    select 1 from public.players
    where game_id = p_game_id
      and id <> v_me.id
      and avatar_emoji = p_emoji
  ) then
    raise exception 'Este emoji já está sendo usado por outro jogador nesta sala.';
  end if;

  update public.players
  set avatar_emoji = p_emoji
  where id = v_me.id
  returning * into v_me;

  return v_me;
end;
$$;

revoke execute on function public.change_player_emoji(uuid, text) from public, anon;
grant execute on function public.change_player_emoji(uuid, text) to authenticated;
