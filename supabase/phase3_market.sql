-- =============================================================================
-- REPÚBLICA DO LUCRO — FASE 3: Banco, Hipoteca, Leilões e Contratos
-- Cole este código inteiro no SQL Editor do Supabase e clique em "Run".
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. AJUSTES DE COLUNAS PARA LEILÕES E CONTRATOS
-- -----------------------------------------------------------------------------

alter table public.auctions
  add column if not exists seller_id uuid references public.players(id) on delete set null,
  add column if not exists starting_price bigint not null default 0,
  add column if not exists min_price bigint not null default 0,
  add column if not exists duration_seconds int not null default 300;

-- -----------------------------------------------------------------------------
-- 2. BANCO: HIPOTECA E EMPRÉSTIMOS (LIMITE 50% DO PATRIMÔNIO, MÍN R$ 5.000, JUROS 8%)
-- -----------------------------------------------------------------------------

create or replace function public.toggle_mortgage(p_game_id uuid, p_tile_index int)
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
  v_mortgage_val bigint;
  v_unmortgage_cost bigint;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_prop from public.properties where game_id = p_game_id and tile_index = p_tile_index for update;
  if v_prop.id is null or v_prop.owner_id <> v_player.id then
    raise exception 'Você não é dono deste imóvel.';
  end if;

  -- Impede hipotecar imóvel em leilão ativo
  if exists (
    select 1 from public.auctions
    where game_id = p_game_id and tile_index = p_tile_index and settled = false
  ) then
    raise exception 'Este imóvel está em leilão no momento.';
  end if;

  select * into v_tile from public.get_tile_config(p_tile_index);
  v_mortgage_val := round(v_tile.price * 0.50)::bigint;
  v_unmortgage_cost := round(v_tile.price * 0.55)::bigint;

  if not v_prop.is_mortgaged then
    update public.players set balance = balance + v_mortgage_val where id = v_player.id;
    update public.properties set is_mortgaged = true, updated_at = now() where id = v_prop.id returning * into v_prop;

    insert into public.transactions (game_id, to_player_id, amount, kind, description)
    values (p_game_id, v_player.id, v_mortgage_val, 'mortgage', 'Hipoteca de ' || v_tile.name);

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (p_game_id, v_player.id, 'bank', 'Imóvel hipotecado',
      v_player.display_name || ' hipotecou ' || v_tile.name || ' e levantou R$ ' || v_mortgage_val || ' no Banco.');
  else
    if v_player.balance < v_unmortgage_cost then
      raise exception 'Saldo insuficiente para resgatar a hipoteca (precisa de R$ %).', v_unmortgage_cost;
    end if;

    update public.players set balance = balance - v_unmortgage_cost where id = v_player.id;
    update public.properties set is_mortgaged = false, updated_at = now() where id = v_prop.id returning * into v_prop;

    insert into public.transactions (game_id, from_player_id, amount, kind, description)
    values (p_game_id, v_player.id, v_unmortgage_cost, 'unmortgage', 'Resgate de hipoteca de ' || v_tile.name);

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (p_game_id, v_player.id, 'bank', 'Hipoteca quitada',
      v_player.display_name || ' resgatou a hipoteca de ' || v_tile.name || ' por R$ ' || v_unmortgage_cost || '.');
  end if;

  return v_prop;
end;
$$;

create or replace function public.take_bank_loan(p_game_id uuid, p_amount bigint)
returns public.loans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_player public.players;
  v_props_value bigint := 0;
  v_net_worth bigint := 0;
  v_limit bigint := 5000;
  v_current_debt bigint := 0;
  v_total_due bigint;
  v_loan public.loans;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_amount is null or p_amount < 500 then raise exception 'Valor mínimo do empréstimo é R$ 500.'; end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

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
  where game_id = p_game_id and borrower_player_id = v_player.id and lender_player_id is null and remaining > 0;

  if v_current_debt + p_amount > v_limit then
    raise exception 'Limite de crédito excedido. Disponível: R$ % (limite total R$ %).',
      greatest(0, v_limit - v_current_debt), v_limit;
  end if;

  v_total_due := round(p_amount * 1.08)::bigint; -- 8% de juros

  update public.players set balance = balance + p_amount where id = v_player.id;

  insert into public.loans (game_id, borrower_player_id, lender_player_id, principal, remaining, interest_rate, due_at)
  values (p_game_id, v_player.id, null, p_amount, v_total_due, 0.0800, now() + interval '7 days')
  returning * into v_loan;

  insert into public.transactions (game_id, to_player_id, amount, kind, description)
  values (p_game_id, v_player.id, p_amount, 'bank_loan', 'Empréstimo bancário (juros 8%)');

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_player.id, 'bank', 'Empréstimo aprovado',
    v_player.display_name || ' pegou R$ ' || p_amount || ' emprestado no Banco (total a pagar: R$ ' || v_total_due || ').');

  return v_loan;
end;
$$;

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

  if v_loan.remaining = 0 then
    update public.players set reputation = least(100, reputation + 2) where id = v_borrower.id;
  end if;

  insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
  values (v_loan.game_id, v_borrower.id, v_loan.lender_player_id, v_pay, 'loan_repay', 'Pagamento de empréstimo');

  return v_loan;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. LEILÕES (INGLÊS, HOLANDÊS E LANCE FECHADO — MÁX. 5 MIN, PODENDO ACABAR ANTES)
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

  select * into v_game from public.games where id = p_game_id;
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

  -- Ou o jogador é dono do imóvel, ou o anfitrião leiloa um imóvel sem dono
  if v_prop.id is not null and v_prop.owner_id is not null then
    if v_prop.owner_id <> v_player.id then
      raise exception 'Apenas o dono pode colocar este imóvel em leilão.';
    end if;
    if v_prop.is_mortgaged then
      raise exception 'Resgate a hipoteca antes de leiloar o imóvel.';
    end if;
  else
    if v_game.host_id <> v_uid then
      raise exception 'Apenas o anfitrião pode abrir leilão de um imóvel sem dono.';
    end if;
  end if;

  v_dur := greatest(60, least(300, coalesce(p_duration_seconds, 300))); -- máx 5 minutos
  v_start := greatest(200, coalesce(p_starting_price, case when p_kind = 'dutch' then round(v_tile.price * 1.2)::bigint else round(v_tile.price * 0.7)::bigint end));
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
    v_tile.name || ' entrou em leilão (' ||
    case p_kind when 'english' then 'Inglês' when 'dutch' then 'Holandês' else 'Lance Fechado' end ||
    ') por até ' || round(v_dur / 60.0)::int || ' min.'
  );

  return v_auction;
end;
$$;

-- Lance no leilão (atualizada para suportar Inglês, Holandês e Lance Fechado!)
drop function if exists public.place_bid(uuid, bigint);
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

  -- LEILÃO HOLANDÊS: quem aceita primeiro arremata imediatamente pelo preço atual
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

  -- LANCE FECHADO: envia proposta secreta (1 por jogador)
  if a.kind = 'sealed' then
    if p_amount is null or p_amount < a.starting_price then
      raise exception 'Lance mínimo é R$ %.', a.starting_price;
    end if;
    if p.balance < p_amount then raise exception 'Saldo insuficiente.'; end if;

    delete from public.bids where auction_id = a.id and player_id = p.id;
    insert into public.bids (auction_id, player_id, amount) values (a.id, p.id, p_amount);

    return jsonb_build_object('settled', false, 'sealed', true, 'amount', p_amount);
  end if;

  -- LEILÃO INGLÊS: lance sobe e estende +30s se nos últimos 30s (respeitando teto de 5 min)
  if p_amount is null or p_amount <= a.current_bid then
    raise exception 'Seu lance deve ser maior que R$ %.', a.current_bid;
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

-- Encerrar / liquidar leilão (ao acabar o tempo OU antes, se chamado pelo vendedor/anfitrião!)
create or replace function public.settle_auction(p_auction uuid, p_force_early boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  a public.auctions;
  v_game public.games;
  v_caller public.players;
  v_best_bid record;
  v_winner public.players;
  v_tile record;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into a from public.auctions where id = p_auction for update;
  if a.id is null then raise exception 'Leilão não encontrado.'; end if;
  if a.settled then return jsonb_build_object('settled', true, 'already', true); end if;

  select * into v_game from public.games where id = a.game_id;
  select * into v_caller from public.players where game_id = a.game_id and user_id = v_uid;
  if v_caller.id is null then raise exception 'Você não está nesta sala.'; end if;

  if a.ends_at > now() then
    if not p_force_early then
      raise exception 'O leilão ainda está em andamento.';
    end if;
    if v_game.host_id <> v_uid and (a.seller_id is null or a.seller_id <> v_caller.id) then
      raise exception 'Apenas o vendedor ou o anfitrião pode encerrar o leilão antes do tempo.';
    end if;
  end if;

  select * into v_tile from public.get_tile_config(a.tile_index);

  -- Procura o maior lance válido cujo jogador AINDA tenha saldo suficiente
  select b.player_id, b.amount
  into v_best_bid
  from public.bids b
  join public.players pl on pl.id = b.player_id
  where b.auction_id = a.id
    and pl.balance >= b.amount
  order by b.amount desc, b.created_at asc
  limit 1;

  if v_best_bid.player_id is null then
    update public.auctions set settled = true, ends_at = now() where id = a.id;
    insert into public.events (game_id, kind, title, body)
    values (a.game_id, 'auction', 'Leilão sem vencedor',
      'O leilão de ' || v_tile.name || ' encerrou sem lances válidos.');
    return jsonb_build_object('settled', true, 'winner', null);
  end if;

  select * into v_winner from public.players where id = v_best_bid.player_id for update;

  update public.players set balance = balance - v_best_bid.amount where id = v_winner.id;
  if a.seller_id is not null then
    update public.players set balance = balance + v_best_bid.amount where id = a.seller_id;
  end if;

  insert into public.properties (game_id, tile_index, owner_id, level, condition)
  values (a.game_id, a.tile_index, v_winner.id, 0, 100)
  on conflict (game_id, tile_index)
  do update set owner_id = v_winner.id, is_mortgaged = false, updated_at = now();

  update public.auctions
  set settled = true, current_bid = v_best_bid.amount, leader_id = v_winner.id, ends_at = now()
  where id = a.id;

  insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
  values (a.game_id, v_winner.id, a.seller_id, v_best_bid.amount, 'auction', 'Arremate de ' || v_tile.name);

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (a.game_id, v_winner.id, 'auction', 'Leilão encerrado!',
    v_winner.display_name || ' arrematou ' || v_tile.name || ' por R$ ' || v_best_bid.amount || '!');

  return jsonb_build_object('settled', true, 'winner', v_winner.display_name, 'amount', v_best_bid.amount);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. CONTRATOS ENTRE JOGADORES (VENDA DE IMÓVEL, ISENÇÃO DE ALUGUEL E EMPRÉSTIMO)
-- -----------------------------------------------------------------------------

create or replace function public.propose_contract(
  p_game_id uuid,
  p_target_player_id uuid,
  p_kind text, -- 'property_sale' | 'rent_waiver' | 'friend_loan'
  p_is_formal boolean default true,
  p_terms jsonb default '{}'::jsonb
)
returns public.contracts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_target public.players;
  v_contract public.contracts;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_kind not in ('property_sale', 'rent_waiver', 'friend_loan') then
    raise exception 'Tipo de contrato inválido.';
  end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_target from public.players where id = p_target_player_id and game_id = p_game_id;
  if v_target.id is null or v_target.id = v_me.id then
    raise exception 'Escolha outro jogador da sala.';
  end if;

  insert into public.contracts (game_id, party_a, party_b, kind, is_formal, terms, status)
  values (p_game_id, v_me.id, v_target.id, p_kind, coalesce(p_is_formal, true), coalesce(p_terms, '{}'::jsonb), 'pending')
  returning * into v_contract;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'contract', 'Nova proposta de acordo',
    v_me.display_name || ' enviou uma proposta (' ||
    case p_kind
      when 'property_sale' then 'Venda de Imóvel'
      when 'rent_waiver' then 'Isenção de Aluguel'
      else case when p_is_formal then 'Empréstimo Formal' else 'Empréstimo de Boca' end
    end || ') para ' || v_target.display_name || '.'
  );

  return v_contract;
end;
$$;

create or replace function public.respond_contract(p_contract_id uuid, p_accept boolean)
returns public.contracts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.contracts;
  v_party_a public.players;
  v_party_b public.players;
  v_tile_index int;
  v_price bigint;
  v_days int;
  v_prop public.properties;
  v_tile record;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_c from public.contracts where id = p_contract_id for update;
  if v_c.id is null or v_c.status <> 'pending' then
    raise exception 'Proposta não encontrada ou já respondida.';
  end if;

  select * into v_party_b from public.players where id = v_c.party_b and user_id = v_uid for update;
  if v_party_b.id is null then raise exception 'Apenas o destinatário pode responder esta proposta.'; end if;

  select * into v_party_a from public.players where id = v_c.party_a for update;

  if not p_accept then
    update public.contracts set status = 'broken' where id = v_c.id returning * into v_c;
    return v_c;
  end if;

  -- 1) VENDA DE IMÓVEL (party_a vende tile_index para party_b por price)
  if v_c.kind = 'property_sale' then
    v_tile_index := (v_c.terms ->> 'tile_index')::int;
    v_price := (v_c.terms ->> 'price')::bigint;

    select * into v_prop from public.properties where game_id = v_c.game_id and tile_index = v_tile_index for update;
    if v_prop.id is null or v_prop.owner_id <> v_party_a.id then
      raise exception 'O vendedor não possui mais este imóvel.';
    end if;
    if v_party_b.balance < v_price then
      raise exception 'Saldo insuficiente para comprar (precisa de R$ %).', v_price;
    end if;

    update public.players set balance = balance - v_price where id = v_party_b.id;
    update public.players set balance = balance + v_price where id = v_party_a.id;
    update public.properties set owner_id = v_party_b.id, updated_at = now() where id = v_prop.id;
    update public.contracts set status = 'completed' where id = v_c.id returning * into v_c;

    select * into v_tile from public.get_tile_config(v_tile_index);

    insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
    values (v_c.game_id, v_party_b.id, v_party_a.id, v_price, 'property_sale', 'Compra direta de ' || v_tile.name);

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (v_c.game_id, v_party_b.id, 'contract', 'Negócio fechado!',
      v_party_b.display_name || ' comprou ' || v_tile.name || ' de ' || v_party_a.display_name || ' por R$ ' || v_price || '.');

  -- 2) ISENÇÃO DE ALUGUEL (party_a isenta party_b nos imóveis de party_a por X dias, opcionalmente cobrando fee)
  elsif v_c.kind = 'rent_waiver' then
    v_price := coalesce((v_c.terms ->> 'price')::bigint, 0);
    v_days := greatest(1, least(21, coalesce((v_c.terms ->> 'days')::int, 3)));

    if v_price > 0 then
      if v_party_b.balance < v_price then raise exception 'Saldo insuficiente (R$ %).', v_price; end if;
      update public.players set balance = balance - v_price where id = v_party_b.id;
      update public.players set balance = balance + v_price where id = v_party_a.id;
      insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
      values (v_c.game_id, v_party_b.id, v_party_a.id, v_price, 'rent_waiver', 'Acordo de isenção de aluguel');
    end if;

    update public.contracts
    set status = 'active',
        terms = terms || jsonb_build_object('expires_at', (now() + (v_days || ' days')::interval))
    where id = v_c.id
    returning * into v_c;

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (v_c.game_id, v_party_b.id, 'contract', 'Isenção de aluguel assinada!',
      v_party_a.display_name || ' isentou ' || v_party_b.display_name || ' de aluguel por ' || v_days || ' dia(s).');

  -- 3) EMPRÉSTIMO ENTRE AMIGOS (party_a empresta amount para party_b; se formal cria loan automático; se "de boca" pode dar calote!)
  elsif v_c.kind = 'friend_loan' then
    v_price := (v_c.terms ->> 'amount')::bigint;
    if v_price is null or v_price < 100 then raise exception 'Valor inválido.'; end if;
    if v_party_a.balance < v_price then
      raise exception 'Quem ofereceu o empréstimo não tem mais saldo suficiente.';
    end if;

    update public.players set balance = balance - v_price where id = v_party_a.id;
    update public.players set balance = balance + v_price where id = v_party_b.id;

    if v_c.is_formal then
      insert into public.loans (game_id, borrower_player_id, lender_player_id, principal, remaining, interest_rate, due_at)
      values (v_c.game_id, v_party_b.id, v_party_a.id, v_price, round(v_price * 1.05)::bigint, 0.0500, now() + interval '7 days');
    end if;

    update public.contracts set status = 'active' where id = v_c.id returning * into v_c;

    insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
    values (v_c.game_id, v_party_a.id, v_party_b.id, v_price, 'friend_loan',
      case when v_c.is_formal then 'Empréstimo formal entre jogadores' else 'Empréstimo de boca entre jogadores' end);

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (v_c.game_id, v_party_b.id, 'contract',
      case when v_c.is_formal then 'Empréstimo formal fechado' else 'Acordo de boca fechado!' end,
      v_party_a.display_name || ' emprestou R$ ' || v_price || ' para ' || v_party_b.display_name ||
      case when v_c.is_formal then ' (com cobrança automática).' else ' (na confiança!).' end);
  end if;

  return v_c;
end;
$$;

-- Quitar ou dar calote em contrato "de boca"
create or replace function public.resolve_informal_contract(p_contract_id uuid, p_honor boolean)
returns public.contracts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.contracts;
  v_debtor public.players;
  v_creditor public.players;
  v_amount bigint;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_c from public.contracts where id = p_contract_id for update;
  if v_c.id is null or v_c.status <> 'active' or v_c.is_formal then
    raise exception 'Apenas acordos de boca ativos podem ser encerrados assim.';
  end if;

  select * into v_debtor from public.players where id = v_c.party_b and user_id = v_uid for update;
  if v_debtor.id is null then raise exception 'Apenas o devedor pode pagar ou quebrar este acordo.'; end if;

  select * into v_creditor from public.players where id = v_c.party_a for update;
  v_amount := coalesce((v_c.terms ->> 'amount')::bigint, 0);

  if p_honor then
    if v_debtor.balance < v_amount then raise exception 'Saldo insuficiente (R$ %).', v_amount; end if;
    update public.players set balance = balance - v_amount, reputation = least(100, reputation + 3) where id = v_debtor.id;
    update public.players set balance = balance + v_amount where id = v_creditor.id;
    update public.contracts set status = 'completed' where id = v_c.id returning * into v_c;

    insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
    values (v_c.game_id, v_debtor.id, v_creditor.id, v_amount, 'informal_repay', 'Pagamento de acordo de boca');

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (v_c.game_id, v_debtor.id, 'contract', 'Palavra honrada!',
      v_debtor.display_name || ' pagou R$ ' || v_amount || ' e honrou o acordo de boca com ' || v_creditor.display_name || ' (+3 reputação).');
  else
    update public.players set reputation = greatest(0, reputation - 10) where id = v_debtor.id;
    update public.contracts set status = 'broken' where id = v_c.id returning * into v_c;

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (v_c.game_id, v_debtor.id, 'scandal', 'CALOTE NA REPÚBLICA!',
      v_debtor.display_name || ' quebrou o acordo de boca de R$ ' || v_amount || ' com ' || v_creditor.display_name || ' (-10 reputação)!');
  end if;

  return v_c;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. ATUALIZAR roll_dice PARA PARCELA AUTOMÁTICA NO INÍCIO + ISENÇÃO DE ALUGUEL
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
  v_player public.players;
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

  select * into v_game from public.games where id = p_game_id;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.status <> 'active' then raise exception 'A partida ainda não foi iniciada.'; end if;

  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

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

  -- Ao passar pelo Início: recebe R$ 2.000 e desconta parcela automática de empréstimos formais (até R$ 1.000)
  if v_passed_start then
    v_salary_net := 2000;
    for v_loan in
      select * from public.loans
      where game_id = p_game_id and borrower_player_id = v_player.id and remaining > 0
      order by created_at asc
      for update
    loop
      exit when v_salary_net <= 1000; -- sempre deixa pelo menos R$ 1.000 de salário líquido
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

      -- Verifica contrato ativo de isenção de aluguel!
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

-- -----------------------------------------------------------------------------
-- 6. REALTIME PARA LEILÕES, EMPRÉSTIMOS E CONTRATOS
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'auctions') then
    alter publication supabase_realtime add table public.auctions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'loans') then
    alter publication supabase_realtime add table public.loans;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'contracts') then
    alter publication supabase_realtime add table public.contracts;
  end if;
end $$;
