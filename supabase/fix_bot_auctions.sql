-- =============================================================================
-- REPÚBLICA DO LUCRO — Revisão completa de Leilões (Humanos + NPCs)
-- 1. place_bid exige >= starting_price mesmo quando current_bid = 0
-- 2. create_auction inicia english com current_bid = 0 (limpo)
-- 3. play_bot_turn suporta english, sealed e dutch, respeita caixa comprometido,
--    valoriza monopólio de bairro, limita spam de leilões e liquida vencidos
-- =============================================================================

-- 1. Corrigir create_auction (english começa com current_bid = 0 e leader_id = null)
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
  v_start := greatest(200, coalesce(
    p_starting_price,
    case when p_kind = 'dutch' then round(v_tile.price * 1.1)::bigint else round(v_tile.price * 0.5)::bigint end
  ));
  v_min := round(v_start * 0.5)::bigint;

  insert into public.auctions (
    game_id, tile_index, kind, seller_id, starting_price, min_price, current_bid, duration_seconds, ends_at
  )
  values (
    p_game_id, p_tile_index, p_kind,
    case when v_prop.id is not null and v_prop.owner_id is not null then v_player.id else null end,
    v_start, v_min,
    case when p_kind = 'dutch' then v_start else 0 end,
    v_dur,
    now() + (v_dur || ' seconds')::interval
  )
  returning * into v_auction;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_player.id, 'auction', 'Leilão aberto!',
    v_player.display_name || ' mandou ' || v_tile.name || ' para leilão (' ||
    case p_kind when 'english' then 'Inglês' when 'dutch' then 'Holandês' else 'Lance Fechado' end ||
    ', mínimo R$ ' || v_start || ') por até ' || round(v_dur / 60.0)::int || ' min.'
  );

  if (v_prop.id is null or v_prop.owner_id is null) and v_game.awaiting_turn_action then
    perform public.advance_turn_internal(p_game_id, v_player.id);
  end if;

  return v_auction;
end;
$$;

-- 2. Corrigir place_bid: exigir lance >= starting_price quando ainda não há lances (e > current_bid quando já há)
create or replace function public.place_bid(p_auction uuid, p_amount bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.auctions;
  p public.players;
  v_tile record;
  v_elapsed numeric;
  v_ratio numeric;
  v_dutch_price bigint;
  v_max_end timestamptz;
  v_min_required bigint;
begin
  select * into a from public.auctions where id = p_auction for update;
  if a.id is null or a.settled or a.ends_at <= now() then
    raise exception 'Leilão encerrado.';
  end if;

  select * into p from public.players where game_id = a.game_id and user_id = auth.uid() for update;
  if p.id is null then raise exception 'Você não está nesta sala.'; end if;
  if a.seller_id is not null and a.seller_id = p.id then
    raise exception 'Você não pode dar lance no seu próprio leilão.';
  end if;

  select * into v_tile from public.get_tile_config(a.tile_index);

  if a.kind = 'dutch' then
    v_elapsed := greatest(0, extract(epoch from (now() - a.created_at)));
    v_ratio := least(1.0, v_elapsed / greatest(1, a.duration_seconds));
    v_dutch_price := greatest(a.min_price, round(a.starting_price - (a.starting_price - a.min_price) * v_ratio)::bigint);

    if p.balance < v_dutch_price then
      raise exception 'Saldo insuficiente (preço atual: R$ %).', v_dutch_price;
    end if;

    update public.players set balance = balance - v_dutch_price where id = p.id;
    if a.seller_id is not null then
      update public.players set balance = balance + v_dutch_price where id = a.seller_id;
    end if;

    insert into public.properties (game_id, tile_index, owner_id, level, condition)
    values (a.game_id, a.tile_index, p.id, 0, 100)
    on conflict (game_id, tile_index)
    do update set owner_id = p.id, is_mortgaged = false, updated_at = now();

    insert into public.bids (auction_id, player_id, amount) values (a.id, p.id, v_dutch_price);

    update public.auctions
    set current_bid = v_dutch_price, leader_id = p.id, settled = true, ends_at = now()
    where id = a.id;

    insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
    values (a.game_id, p.id, a.seller_id, v_dutch_price, 'auction', 'Arremate holandês de ' || v_tile.name);

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (a.game_id, p.id, 'auction', 'Arrematado no Leilão Holandês!',
      p.display_name || ' arrematou ' || v_tile.name || ' por R$ ' || v_dutch_price || '.');

    return jsonb_build_object('settled', true, 'price', v_dutch_price);
  end if;

  if a.kind = 'sealed' then
    if p_amount is null or p_amount < a.starting_price then
      raise exception 'Lance mínimo é R$ %.', a.starting_price;
    end if;
    if p.balance < p_amount then raise exception 'Saldo insuficiente.'; end if;

    delete from public.bids where auction_id = a.id and player_id = p.id;
    insert into public.bids (auction_id, player_id, amount) values (a.id, p.id, p_amount);

    return jsonb_build_object('settled', false, 'sealed', true, 'amount', p_amount);
  end if;

  -- Leilão Inglês: exige >= starting_price (se sem lances) ou > current_bid (se já há lances)
  v_min_required := case
    when a.leader_id is null or a.current_bid <= 0 then a.starting_price
    else greatest(a.starting_price, a.current_bid + 1)
  end;

  if p_amount is null or p_amount < v_min_required then
    raise exception 'Seu lance deve ser de pelo menos R$ %.', v_min_required;
  end if;
  if p.balance < p_amount then raise exception 'Saldo insuficiente.'; end if;

  insert into public.bids (auction_id, player_id, amount) values (a.id, p.id, p_amount);

  v_max_end := a.created_at + interval '5 minutes';

  update public.auctions
  set current_bid = p_amount,
      leader_id = p.id,
      ends_at = least(v_max_end, greatest(ends_at, now() + interval '30 seconds'))
  where id = a.id;

  return jsonb_build_object('settled', false, 'current_bid', p_amount);
end;
$$;

-- 3. play_bot_turn melhorado: leilões english, sealed e dutch + caixa comprometido + auto-liquidação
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
  v_open_auction_count int := 0;
  v_committed_bids bigint := 0;
  v_available_cash bigint := 0;
  v_open_auction public.auctions;
  v_expired_auction public.auctions;
  v_best_bid record;
  v_auc_winner public.players;
  v_auc_tile record;
  v_bot_district_owned int := 0;
  v_bot_district_total int := 0;
  v_max_willing bigint := 0;
  v_min_bid bigint := 0;
  v_bid_step bigint := 0;
  v_bot_bid bigint := 0;
  v_elapsed numeric;
  v_ratio numeric;
  v_dutch_price bigint := 0;
  v_max_end timestamptz;
  v_action_msg text := '';
  v_next_turn_id uuid;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  if not exists (
    select 1 from public.players where game_id = p_game_id and user_id = v_uid
  ) then
    raise exception 'Você não participa desta sala.';
  end if;

  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then
    return jsonb_build_object('skipped', true, 'reason', 'not_active');
  end if;

  -- Auto-liquida qualquer leilão já vencido na sala (para não ficar travado em 00:00)
  for v_expired_auction in
    select * from public.auctions
    where game_id = p_game_id and settled = false and ends_at <= now()
    for update
  loop
    select * into v_auc_tile from public.get_tile_config(v_expired_auction.tile_index);

    select b.player_id, b.amount into v_best_bid
    from public.bids b
    join public.players pl on pl.id = b.player_id
    where b.auction_id = v_expired_auction.id
      and pl.balance >= b.amount
    order by b.amount desc, b.created_at asc
    limit 1;

    if v_best_bid.player_id is null then
      update public.auctions set settled = true where id = v_expired_auction.id;
      insert into public.events (game_id, kind, title, body)
      values (
        p_game_id, 'auction', 'Leilão encerrado sem lances',
        format('O tempo do leilão de %s terminou sem lances e o imóvel voltou para o jogo.', v_auc_tile.name)
      );
    else
      select * into v_auc_winner from public.players where id = v_best_bid.player_id for update;
      update public.players set balance = balance - v_best_bid.amount where id = v_auc_winner.id;
      if v_expired_auction.seller_id is not null then
        update public.players set balance = balance + v_best_bid.amount where id = v_expired_auction.seller_id;
      end if;

      insert into public.properties (game_id, tile_index, owner_id, level, condition)
      values (p_game_id, v_expired_auction.tile_index, v_auc_winner.id, 0, 100)
      on conflict (game_id, tile_index)
      do update set owner_id = v_auc_winner.id, is_mortgaged = false, updated_at = now();

      update public.auctions
      set settled = true, current_bid = v_best_bid.amount, leader_id = v_auc_winner.id
      where id = v_expired_auction.id;

      insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
      values (p_game_id, v_auc_winner.id, v_expired_auction.seller_id, v_best_bid.amount, 'auction', 'Arremate de ' || v_auc_tile.name);

      insert into public.events (game_id, actor_player_id, kind, title, body)
      values (
        p_game_id, v_auc_winner.id, 'auction', 'Leilão encerrado!',
        format('%s arrematou %s por R$ %s!', v_auc_winner.display_name, v_auc_tile.name, v_best_bid.amount)
      );
    end if;
  end loop;

  select * into v_bot
  from public.players
  where id = v_game.current_turn_player_id and game_id = p_game_id;

  if v_bot.id is null or v_bot.is_bot = false then
    return jsonb_build_object('skipped', true, 'reason', 'not_bot_turn');
  end if;

  select * into v_laws from public.laws where game_id = p_game_id;

  -- Calcula caixa já comprometido pelo bot em leilões abertos (evita estourar saldo!)
  select coalesce(sum(
    case
      when a.kind = 'english' and a.leader_id = v_bot.id then a.current_bid
      when a.kind = 'sealed' then coalesce((select max(b.amount) from public.bids b where b.auction_id = a.id and b.player_id = v_bot.id), 0)
      else 0
    end
  ), 0)
  into v_committed_bids
  from public.auctions a
  where a.game_id = p_game_id and a.settled = false;

  v_available_cash := greatest(0, v_bot.balance - v_committed_bids);

  if v_bot.in_jail_until is not null and v_bot.in_jail_until > now() then
    if v_available_cash >= 3500 then
      update public.players
      set balance = balance - 1500, in_jail_until = null
      where id = v_bot.id
      returning * into v_bot;

      update public.games set treasury = treasury + 1500 where id = p_game_id;
      v_available_cash := greatest(0, v_bot.balance - v_committed_bids);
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

  v_available_cash := greatest(0, v_bot.balance - v_committed_bids);
  select * into v_tile from public.get_tile_config(v_new_pos);

  select count(*) into v_open_auction_count
  from public.auctions
  where game_id = p_game_id and settled = false and ends_at > now();

  if v_tile.kind = 'property' then
    select * into v_prop
    from public.properties
    where game_id = p_game_id and tile_index = v_new_pos;

    select exists (
      select 1 from public.auctions
      where game_id = p_game_id and tile_index = v_new_pos and settled = false
    ) into v_has_auction;

    if v_prop.id is null or v_prop.owner_id is null then
      if not v_has_auction and v_available_cash >= (v_tile.price + 1200) then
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
      elsif not v_has_auction and v_open_auction_count < 2 and random() < 0.30 then
        insert into public.auctions (
          game_id, tile_index, kind, seller_id, starting_price, min_price,
          current_bid, duration_seconds, ends_at
        ) values (
          p_game_id, v_new_pos, 'english', null,
          greatest(200, round(v_tile.price * 0.5)::bigint),
          greatest(100, round(v_tile.price * 0.25)::bigint),
          0, 180, now() + interval '3 minutes'
        );
        v_action_msg := format('Tirou %s+%s em %s e mandou o terreno para leilão (mín. R$ %s)!',
          v_die1, v_die2, v_tile.name, greatest(200, round(v_tile.price * 0.5)::bigint));
      else
        v_action_msg := format('Tirou %s+%s em %s e decidiu guardar caixa.', v_die1, v_die2, v_tile.name);
      end if;

    elsif v_prop.owner_id = v_bot.id then
      if v_prop.condition < 70 then
        v_maint_cost := greatest(100, floor((100 - v_prop.condition) * v_tile.price * 0.002)::bigint);
        if v_available_cash >= v_maint_cost + 1000 then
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
        if v_available_cash >= v_upgrade_cost + 2500 then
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

  -- Recalcula caixa livre após ação do tabuleiro
  v_available_cash := greatest(0, v_bot.balance - v_committed_bids);

  -- IA de Leilões: participa de leilões abertos (Inglês, Lance Fechado e Holandês!)
  select * into v_open_auction
  from public.auctions
  where game_id = p_game_id
    and settled = false
    and ends_at > now()
    and coalesce(seller_id, '00000000-0000-0000-0000-000000000000'::uuid) <> v_bot.id
    and (
      (kind = 'english' and coalesce(leader_id, '00000000-0000-0000-0000-000000000000'::uuid) <> v_bot.id)
      or (kind = 'dutch')
      or (kind = 'sealed' and not exists (
        select 1 from public.bids b where b.auction_id = auctions.id and b.player_id = v_bot.id
      ))
    )
  order by created_at asc
  limit 1;

  if v_open_auction.id is not null and v_available_cash >= 1200 then
    select * into v_auc_tile from public.get_tile_config(v_open_auction.tile_index);

    -- Avalia se o imóvel ajuda o bot a completar monopólio de bairro
    select count(*) into v_bot_district_total
    from generate_series(0, 39) as idx
    cross join lateral public.get_tile_config(idx) tc
    where tc.district = v_auc_tile.district;

    select count(*) into v_bot_district_owned
    from public.properties p
    cross join lateral public.get_tile_config(p.tile_index) tc
    where p.game_id = p_game_id and p.owner_id = v_bot.id and tc.district = v_auc_tile.district;

    -- Teto justo do bot: 75%–90% do preço de tabela (ou até 110% se fechar monopólio!)
    v_max_willing := case
      when v_bot_district_total > 0 and (v_bot_district_owned + 1) >= v_bot_district_total then
        floor(v_auc_tile.price * 1.10)::bigint
      when v_bot_district_owned > 0 then
        floor(v_auc_tile.price * 0.92)::bigint
      else
        floor(v_auc_tile.price * (0.72 + random() * 0.16))::bigint
    end;

    -- Limita pelo caixa disponível mantendo reserva de R$ 1.000
    v_max_willing := least(v_max_willing, greatest(0, v_available_cash - 1000));

    if v_open_auction.kind = 'english' then
      v_bid_step := case when v_auc_tile.price >= 5000 then 200 else 100 end;
      v_min_bid := case
        when v_open_auction.leader_id is null or v_open_auction.current_bid <= 0 then
          v_open_auction.starting_price
        else
          greatest(v_open_auction.starting_price, v_open_auction.current_bid + v_bid_step)
      end;

      if v_min_bid <= v_max_willing then
        insert into public.bids (auction_id, player_id, amount)
        values (v_open_auction.id, v_bot.id, v_min_bid);

        v_max_end := v_open_auction.created_at + interval '5 minutes';
        update public.auctions
        set current_bid = v_min_bid,
            leader_id = v_bot.id,
            ends_at = least(v_max_end, greatest(ends_at, now() + interval '30 seconds'))
        where id = v_open_auction.id;

        v_action_msg := v_action_msg || format(' Também deu lance de R$ %s no leilão de %s!', v_min_bid, v_auc_tile.name);
      end if;

    elsif v_open_auction.kind = 'sealed' then
      if v_open_auction.starting_price <= v_max_willing then
        v_bot_bid := greatest(
          v_open_auction.starting_price,
          floor((v_open_auction.starting_price + v_max_willing) * (0.45 + random() * 0.10))::bigint
        );
        v_bot_bid := (round(v_bot_bid / 50.0) * 50)::bigint;
        v_bot_bid := greatest(v_open_auction.starting_price, least(v_max_willing, v_bot_bid));

        insert into public.bids (auction_id, player_id, amount)
        values (v_open_auction.id, v_bot.id, v_bot_bid);

        v_action_msg := v_action_msg || format(' Também enviou um lance secreto no leilão de %s!', v_auc_tile.name);
      end if;

    elsif v_open_auction.kind = 'dutch' then
      v_elapsed := greatest(0, extract(epoch from (now() - v_open_auction.created_at)));
      v_ratio := least(1.0, v_elapsed / greatest(1, v_open_auction.duration_seconds));
      v_dutch_price := greatest(
        v_open_auction.min_price,
        round(v_open_auction.starting_price - (v_open_auction.starting_price - v_open_auction.min_price) * v_ratio)::bigint
      );

      if v_dutch_price <= v_max_willing and v_bot.balance >= v_dutch_price then
        update public.players set balance = balance - v_dutch_price where id = v_bot.id returning * into v_bot;
        if v_open_auction.seller_id is not null then
          update public.players set balance = balance + v_dutch_price where id = v_open_auction.seller_id;
        end if;

        insert into public.properties (game_id, tile_index, owner_id, level, condition)
        values (p_game_id, v_open_auction.tile_index, v_bot.id, 0, 100)
        on conflict (game_id, tile_index)
        do update set owner_id = v_bot.id, is_mortgaged = false, updated_at = now();

        insert into public.bids (auction_id, player_id, amount)
        values (v_open_auction.id, v_bot.id, v_dutch_price);

        update public.auctions
        set current_bid = v_dutch_price, leader_id = v_bot.id, settled = true, ends_at = now()
        where id = v_open_auction.id;

        insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
        values (p_game_id, v_bot.id, v_open_auction.seller_id, v_dutch_price, 'auction', 'Arremate holandês de ' || v_auc_tile.name);

        v_action_msg := v_action_msg || format(' Também arrematou %s no Leilão Holandês por R$ %s!', v_auc_tile.name, v_dutch_price);
      end if;
    end if;
  end if;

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

revoke execute on function public.create_auction(uuid, int, text, bigint, int) from public, anon;
revoke execute on function public.place_bid(uuid, bigint) from public, anon;
revoke execute on function public.play_bot_turn(uuid) from public, anon;

grant execute on function public.create_auction(uuid, int, text, bigint, int) to authenticated;
grant execute on function public.place_bid(uuid, bigint) to authenticated;
grant execute on function public.play_bot_turn(uuid) to authenticated;
