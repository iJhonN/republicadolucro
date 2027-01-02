-- =============================================================================
-- REPÚBLICA DO LUCRO — Salas Públicas + Sistema de Amigos & Convites
-- =============================================================================

-- 1. Coluna is_public em games
alter table public.games
  add column if not exists is_public boolean not null default false;

-- 2. Código de amigo único em profiles (ex: RL-A1B2C3)
alter table public.profiles
  add column if not exists friend_code text unique;

update public.profiles
set friend_code = 'RL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
where friend_code is null;

alter table public.profiles
  alter column friend_code set default ('RL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)));

-- 3. Tabela de Amizades
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  unique (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

alter table public.friendships enable row level security;

drop policy if exists "friendships_select_own" on public.friendships;
create policy "friendships_select_own" on public.friendships
  for select to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- 4. Tabela de Convites de Sala para Amigos
create table if not exists public.game_invites (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  from_user_id uuid not null references auth.users(id) on delete cascade,
  to_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (game_id, to_user_id)
);

alter table public.game_invites enable row level security;

drop policy if exists "game_invites_select_own" on public.game_invites;
create policy "game_invites_select_own" on public.game_invites
  for select to authenticated
  using (auth.uid() = to_user_id or auth.uid() = from_user_id);

-- 5. Atualizar create_game para aceitar p_is_public
drop function if exists public.create_game(text, int, boolean, bigint);

create or replace function public.create_game(
  p_name text,
  p_season_days int default 21,
  p_live_mode boolean default false,
  p_starting_balance bigint default 15000,
  p_is_public boolean default false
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

  insert into public.games (name, invite_code, host_id, season_days, live_mode, starting_balance, is_public)
  values (trim(p_name), v_code, v_uid, coalesce(p_season_days, 21), coalesce(p_live_mode, false), v_start_bal, coalesce(p_is_public, false))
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
    v_player.display_name || ' fundou "' || v_game.name || '" (' ||
    case when v_game.is_public then 'Sala Pública' else 'Sala Privada' end ||
    ', saldo inicial R$ ' || v_start_bal || '). Código: ' || v_game.invite_code
  );

  return v_game;
end;
$$;

-- 6. Listar Salas Públicas Abertas (com vagas disponíveis)
create or replace function public.list_public_games()
returns table (
  id uuid,
  name text,
  status text,
  season_days int,
  live_mode boolean,
  starting_balance bigint,
  max_players int,
  player_count int,
  host_name text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  return query
  select
    g.id,
    g.name,
    g.status,
    g.season_days,
    g.live_mode,
    g.starting_balance,
    g.max_players,
    (select count(*)::int from public.players p where p.game_id = g.id) as player_count,
    coalesce(pr.display_name, 'Anfitrião') as host_name,
    g.created_at
  from public.games g
  left join public.profiles pr on pr.id = g.host_id
  where g.is_public = true
    and g.status in ('lobby', 'active')
    and (select count(*) from public.players p where p.game_id = g.id) < g.max_players
    and not exists (
      select 1 from public.players p where p.game_id = g.id and p.user_id = v_uid
    )
  order by g.created_at desc
  limit 25;
end;
$$;

-- 7. Entrar direto em uma Sala Pública
create or replace function public.join_public_game(p_game_id uuid)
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
  if v_uid is null then raise exception 'Faça login para entrar na sala.'; end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if not v_game.is_public then raise exception 'Esta sala é privada — peça o código ao anfitrião.'; end if;
  if v_game.status = 'finished' then raise exception 'Esta partida já foi encerrada.'; end if;

  select * into v_existing from public.players where game_id = v_game.id and user_id = v_uid;
  if v_existing.id is not null then return v_game; end if;

  select count(*) into v_count from public.players where game_id = v_game.id;
  if v_count >= v_game.max_players then
    raise exception 'Esta sala pública já está cheia.';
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
  values (v_game.id, v_player.id, 'join', 'Novo cidadão na cidade', v_player.display_name || ' entrou pela lista pública.');

  return v_game;
end;
$$;

-- 8. Enviar pedido de amizade (por Código de Amigo RL-XXXXXX ou E-mail)
create or replace function public.send_friend_request(p_identifier text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := trim(coalesce(p_identifier, ''));
  v_target_id uuid;
  v_target_name text;
  v_existing public.friendships;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if v_clean = '' then raise exception 'Informe o código de amigo ou e-mail.'; end if;

  -- Tenta primeiro por friend_code
  select id, display_name into v_target_id, v_target_name
  from public.profiles
  where upper(friend_code) = upper(v_clean)
  limit 1;

  -- Se não achou, tenta por e-mail em auth.users
  if v_target_id is null then
    select u.id, coalesce(p.display_name, split_part(u.email, '@', 1))
    into v_target_id, v_target_name
    from auth.users u
    left join public.profiles p on p.id = u.id
    where lower(u.email) = lower(v_clean)
    limit 1;
  end if;

  if v_target_id is null then
    raise exception 'Jogador não encontrado. Confira o código (ex: RL-123ABC) ou o e-mail.';
  end if;
  if v_target_id = v_uid then
    raise exception 'Você não pode adicionar a si mesmo.';
  end if;

  -- Verifica se já existe relação em qualquer direção
  select * into v_existing
  from public.friendships
  where (requester_id = v_uid and addressee_id = v_target_id)
     or (requester_id = v_target_id and addressee_id = v_uid)
  limit 1;

  if v_existing.id is not null then
    if v_existing.status = 'accepted' then
      raise exception '% já está na sua lista de amigos!', v_target_name;
    elsif v_existing.requester_id = v_target_id then
      -- O outro já havia enviado pedido: aceita automaticamente!
      update public.friendships set status = 'accepted' where id = v_existing.id;
      return jsonb_build_object('status', 'accepted', 'name', v_target_name);
    else
      raise exception 'Você já enviou um pedido de amizade para %.', v_target_name;
    end if;
  end if;

  insert into public.friendships (requester_id, addressee_id, status)
  values (v_uid, v_target_id, 'pending');

  return jsonb_build_object('status', 'pending', 'name', v_target_name);
end;
$$;

-- 9. Responder pedido de amizade (aceitar ou recusar)
create or replace function public.respond_friend_request(p_friendship_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.friendships;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_row from public.friendships where id = p_friendship_id;
  if v_row.id is null then raise exception 'Pedido não encontrado.'; end if;
  if v_row.addressee_id <> v_uid then
    raise exception 'Apenas quem recebeu o pedido pode responder.';
  end if;

  if p_accept then
    update public.friendships set status = 'accepted' where id = p_friendship_id;
    return jsonb_build_object('accepted', true);
  else
    delete from public.friendships where id = p_friendship_id;
    return jsonb_build_object('accepted', false);
  end if;
end;
$$;

-- 10. Remover amigo ou cancelar pedido enviado
create or replace function public.remove_friend(p_friendship_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  delete from public.friendships
  where id = p_friendship_id
    and (requester_id = v_uid or addressee_id = v_uid);

  return jsonb_build_object('removed', true);
end;
$$;

-- 11. Listar amigos e pedidos pendentes
create or replace function public.list_friends()
returns table (
  friendship_id uuid,
  friend_user_id uuid,
  display_name text,
  friend_code text,
  status text,
  direction text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  return query
  select
    f.id as friendship_id,
    case when f.requester_id = v_uid then f.addressee_id else f.requester_id end as friend_user_id,
    coalesce(p.display_name, 'Cidadão') as display_name,
    coalesce(p.friend_code, '') as friend_code,
    f.status,
    case when f.requester_id = v_uid then 'outgoing' else 'incoming' end as direction,
    f.created_at
  from public.friendships f
  left join public.profiles p
    on p.id = case when f.requester_id = v_uid then f.addressee_id else f.requester_id end
  where f.requester_id = v_uid or f.addressee_id = v_uid
  order by
    case when f.status = 'pending' and f.addressee_id = v_uid then 0
         when f.status = 'accepted' then 1
         else 2 end,
    f.created_at desc;
end;
$$;

-- 12. Convidar amigo para uma sala
create or replace function public.invite_friend_to_game(p_game_id uuid, p_friend_user_id uuid)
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
  if v_game.id is null or v_game.status = 'finished' then
    raise exception 'Sala indisponível para convite.';
  end if;

  if not exists (
    select 1 from public.players where game_id = p_game_id and user_id = v_uid
  ) then
    raise exception 'Você precisa estar na sala para convidar amigos.';
  end if;

  if not exists (
    select 1 from public.friendships
    where status = 'accepted'
      and ((requester_id = v_uid and addressee_id = p_friend_user_id)
        or (requester_id = p_friend_user_id and addressee_id = v_uid))
  ) then
    raise exception 'Vocês ainda não são amigos.';
  end if;

  if exists (
    select 1 from public.players where game_id = p_game_id and user_id = p_friend_user_id
  ) then
    raise exception 'Este amigo já está nesta sala!';
  end if;

  insert into public.game_invites (game_id, from_user_id, to_user_id)
  values (p_game_id, v_uid, p_friend_user_id)
  on conflict (game_id, to_user_id) do update set created_at = now(), from_user_id = v_uid;

  return jsonb_build_object('invited', true);
end;
$$;

-- 13. Listar convites de sala recebidos
create or replace function public.list_game_invites()
returns table (
  invite_id uuid,
  game_id uuid,
  game_name text,
  from_name text,
  starting_balance bigint,
  live_mode boolean,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  return query
  select
    gi.id as invite_id,
    g.id as game_id,
    g.name as game_name,
    coalesce(p.display_name, 'Amigo') as from_name,
    g.starting_balance,
    g.live_mode,
    gi.created_at
  from public.game_invites gi
  join public.games g on g.id = gi.game_id
  left join public.profiles p on p.id = gi.from_user_id
  where gi.to_user_id = v_uid
    and g.status in ('lobby', 'active')
  order by gi.created_at desc;
end;
$$;

-- 14. Aceitar convite de sala (entra direto na sala!)
create or replace function public.accept_game_invite(p_invite_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.game_invites;
  v_game public.games;
  v_profile public.profiles;
  v_existing public.players;
  v_count int;
  v_player public.players;
  v_emoji text;
  v_color text;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_inv from public.game_invites where id = p_invite_id and to_user_id = v_uid;
  if v_inv.id is null then raise exception 'Convite não encontrado ou expirado.'; end if;

  select * into v_game from public.games where id = v_inv.game_id for update;
  delete from public.game_invites where id = p_invite_id;

  if v_game.id is null or v_game.status = 'finished' then
    raise exception 'Esta sala já foi encerrada.';
  end if;

  select * into v_existing from public.players where game_id = v_game.id and user_id = v_uid;
  if v_existing.id is not null then return v_game; end if;

  select count(*) into v_count from public.players where game_id = v_game.id;
  if v_count >= v_game.max_players then
    raise exception 'A sala já está cheia.';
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
  values (v_game.id, v_player.id, 'join', 'Amigo chegou na sala!', v_player.display_name || ' aceitou o convite e entrou na sala.');

  return v_game;
end;
$$;

-- 15. Recusar convite de sala
create or replace function public.decline_game_invite(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  delete from public.game_invites where id = p_invite_id and to_user_id = v_uid;
  return jsonb_build_object('declined', true);
end;
$$;

-- Permissões seguras
revoke execute on function public.create_game(text, int, boolean, bigint, boolean) from public, anon;
revoke execute on function public.list_public_games() from public, anon;
revoke execute on function public.join_public_game(uuid) from public, anon;
revoke execute on function public.send_friend_request(text) from public, anon;
revoke execute on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke execute on function public.remove_friend(uuid) from public, anon;
revoke execute on function public.list_friends() from public, anon;
revoke execute on function public.invite_friend_to_game(uuid, uuid) from public, anon;
revoke execute on function public.list_game_invites() from public, anon;
revoke execute on function public.accept_game_invite(uuid) from public, anon;
revoke execute on function public.decline_game_invite(uuid) from public, anon;

grant execute on function public.create_game(text, int, boolean, bigint, boolean) to authenticated;
grant execute on function public.list_public_games() to authenticated;
grant execute on function public.join_public_game(uuid) to authenticated;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.list_friends() to authenticated;
grant execute on function public.invite_friend_to_game(uuid, uuid) to authenticated;
grant execute on function public.list_game_invites() to authenticated;
grant execute on function public.accept_game_invite(uuid) to authenticated;
grant execute on function public.decline_game_invite(uuid) to authenticated;
