-- =============================================================================
-- REPÚBLICA DO LUCRO — Oferta de Compra direta para Imóvel de Outro Jogador/NPC
-- =============================================================================

create or replace function public.make_property_offer(
  p_game_id uuid,
  p_tile_index int,
  p_price bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_me public.players;
  v_prop public.properties;
  v_owner public.players;
  v_tile record;
  v_district_total int := 0;
  v_owner_district_count int := 0;
  v_base_val bigint := 0;
  v_min_accept bigint := 0;
  v_contract public.contracts;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_price is null or p_price < 100 then raise exception 'Informe um valor de oferta de pelo menos R$ 100.'; end if;

  select * into v_game from public.games where id = p_game_id;
  if v_game.id is null or v_game.status <> 'active' then
    raise exception 'Partida não está ativa.';
  end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;
  if v_me.balance < p_price then
    raise exception 'Saldo insuficiente para essa oferta (você tem R$ %).', v_me.balance;
  end if;

  select * into v_prop
  from public.properties
  where game_id = p_game_id and tile_index = p_tile_index
  for update;

  if v_prop.id is null or v_prop.owner_id is null then
    raise exception 'Este imóvel ainda não tem dono.';
  end if;
  if v_prop.owner_id = v_me.id then
    raise exception 'Este imóvel já é seu.';
  end if;
  if v_prop.is_mortgaged then
    raise exception 'Este imóvel está hipotecado e não pode ser negociado agora.';
  end if;

  if exists (
    select 1 from public.auctions
    where game_id = p_game_id and tile_index = p_tile_index and settled = false
  ) then
    raise exception 'Este imóvel está em leilão ativo — dê seu lance no Mercado!';
  end if;

  select * into v_owner from public.players where id = v_prop.owner_id for update;
  select * into v_tile from public.get_tile_config(p_tile_index);

  -- Se o dono for um NPC (Bot), avalia a proposta instantaneamente!
  if v_owner.is_bot then
    v_base_val := round(v_tile.price * (1 + v_prop.level * 0.55))::bigint;

    select count(*) into v_district_total
    from generate_series(0, 39) as idx
    cross join lateral public.get_tile_config(idx) tc
    where tc.district = v_tile.district;

    select count(*) into v_owner_district_count
    from public.properties pr
    cross join lateral public.get_tile_config(pr.tile_index) tc
    where pr.game_id = p_game_id and pr.owner_id = v_owner.id and tc.district = v_tile.district;

    if v_district_total > 0 and v_owner_district_count >= v_district_total then
      v_min_accept := round(v_base_val * 1.55)::bigint;
    elsif v_owner_district_count >= 2 then
      v_min_accept := round(v_base_val * 1.35)::bigint;
    else
      v_min_accept := round(v_base_val * 1.20)::bigint;
    end if;

    if p_price >= v_min_accept then
      update public.players set balance = balance - p_price where id = v_me.id;
      update public.players set balance = balance + p_price where id = v_owner.id;
      update public.properties set owner_id = v_me.id, updated_at = now() where id = v_prop.id;

      insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
      values (p_game_id, v_me.id, v_owner.id, p_price, 'property_offer', 'Compra via oferta de ' || v_tile.name);

      insert into public.events (game_id, actor_player_id, kind, title, body)
      values (
        p_game_id, v_me.id, 'contract', '🤝 Oferta aceita!',
        format('%s aceitou a oferta de R$ %s e vendeu %s para %s!', v_owner.display_name, p_price, v_tile.name, v_me.display_name)
      );

      return jsonb_build_object(
        'instant', true,
        'accepted', true,
        'message', format('🤝 %s aceitou R$ %s! %s agora é seu.', v_owner.display_name, p_price, v_tile.name)
      );
    else
      return jsonb_build_object(
        'instant', true,
        'accepted', false,
        'message', format(
          '%s recusou R$ %s por %s. %s',
          v_owner.display_name,
          p_price,
          v_tile.name,
          case
            when p_price >= round(v_min_accept * 0.85) then 'Chegou perto — tente subir um pouco!'
            else 'Ele acha que o imóvel vale bem mais.'
          end
        )
      );
    end if;
  end if;

  -- Se o dono for humano, envia proposta pendente em Contratos
  insert into public.contracts (game_id, party_a, party_b, kind, is_formal, terms, status)
  values (
    p_game_id, v_me.id, v_owner.id, 'property_offer', true,
    jsonb_build_object('tile_index', p_tile_index, 'price', p_price),
    'pending'
  )
  returning * into v_contract;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'contract', '💰 Nova oferta de compra!',
    format('%s ofereceu R$ %s para comprar %s de %s.', v_me.display_name, p_price, v_tile.name, v_owner.display_name)
  );

  return jsonb_build_object(
    'instant', false,
    'accepted', false,
    'contract_id', v_contract.id,
    'message', format('Oferta de R$ %s enviada para %s! Acompanhe em Mercado → Contratos.', p_price, v_owner.display_name)
  );
end;
$$;

-- Atualiza respond_contract para suportar kind = 'property_offer'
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

  elsif v_c.kind = 'property_offer' then
    v_tile_index := (v_c.terms ->> 'tile_index')::int;
    v_price := (v_c.terms ->> 'price')::bigint;

    select * into v_prop from public.properties where game_id = v_c.game_id and tile_index = v_tile_index for update;
    if v_prop.id is null or v_prop.owner_id <> v_party_b.id then
      raise exception 'Você não possui mais este imóvel.';
    end if;
    if v_party_a.balance < v_price then
      raise exception '% não tem mais saldo suficiente (R$ %).', v_party_a.display_name, v_price;
    end if;

    update public.players set balance = balance - v_price where id = v_party_a.id;
    update public.players set balance = balance + v_price where id = v_party_b.id;
    update public.properties set owner_id = v_party_a.id, updated_at = now() where id = v_prop.id;
    update public.contracts set status = 'completed' where id = v_c.id returning * into v_c;

    select * into v_tile from public.get_tile_config(v_tile_index);

    insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
    values (v_c.game_id, v_party_a.id, v_party_b.id, v_price, 'property_offer', 'Compra via oferta de ' || v_tile.name);

    insert into public.events (game_id, actor_player_id, kind, title, body)
    values (v_c.game_id, v_party_b.id, 'contract', '🤝 Oferta aceita!',
      v_party_b.display_name || ' aceitou a oferta e vendeu ' || v_tile.name || ' para ' || v_party_a.display_name || ' por R$ ' || v_price || '.');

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

revoke execute on function public.make_property_offer(uuid, int, bigint) from public, anon;
revoke execute on function public.respond_contract(uuid, boolean) from public, anon;
grant execute on function public.make_property_offer(uuid, int, bigint) to authenticated;
grant execute on function public.respond_contract(uuid, boolean) to authenticated;
