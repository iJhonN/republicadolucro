-- =============================================================================
-- REPÚBLICA DO LUCRO — Contra-propostas em Negociações (Humanos + NPCs)
-- =============================================================================

-- 1. Atualiza make_property_offer para o NPC sempre sugerir um valor de contra-proposta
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
  v_counter_price bigint := 0;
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

  -- Se o dono for um NPC (Bot), avalia e responde na hora (com contra-proposta!)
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

    -- Arredonda a contra-proposta para múltiplos de R$ 50
    v_counter_price := (ceil(v_min_accept / 50.0) * 50)::bigint;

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
        'counter_price', v_counter_price,
        'owner_name', v_owner.display_name,
        'tile_index', p_tile_index,
        'tile_name', v_tile.name,
        'message', format(
          '🤖 %s recusou R$ %s, mas fez uma contra-proposta: aceita fechar %s por R$ %s!',
          v_owner.display_name, p_price, v_tile.name, v_counter_price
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

-- 2. RPC para enviar contra-proposta em contratos de compra/venda de imóveis entre humanos
create or replace function public.counter_contract(p_contract_id uuid, p_new_price bigint)
returns public.contracts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.contracts;
  v_me public.players;
  v_other public.players;
  v_new_kind text;
  v_tile_index int;
  v_tile record;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_new_price is null or p_new_price < 100 then
    raise exception 'Informe um valor de contra-proposta de pelo menos R$ 100.';
  end if;

  select * into v_c from public.contracts where id = p_contract_id for update;
  if v_c.id is null or v_c.status <> 'pending' then
    raise exception 'Proposta não encontrada ou já respondida.';
  end if;
  if v_c.kind not in ('property_sale', 'property_offer') then
    raise exception 'Contra-proposta disponível apenas para compra e venda de imóveis.';
  end if;

  select * into v_me from public.players where id = v_c.party_b and user_id = v_uid;
  if v_me.id is null then
    raise exception 'Apenas quem recebeu a proposta pode enviar contra-proposta.';
  end if;

  select * into v_other from public.players where id = v_c.party_a;

  -- Inverte o sentido da proposta (offer <-> sale) e os papéis (party_a <-> party_b)
  v_new_kind := case when v_c.kind = 'property_offer' then 'property_sale' else 'property_offer' end;
  v_tile_index := (v_c.terms ->> 'tile_index')::int;
  select * into v_tile from public.get_tile_config(v_tile_index);

  update public.contracts
  set party_a = v_me.id,
      party_b = v_other.id,
      kind = v_new_kind,
      terms = v_c.terms || jsonb_build_object('price', p_new_price, 'is_counter', true)
  where id = v_c.id
  returning * into v_c;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_c.game_id, v_me.id, 'contract', '💬 Contra-proposta enviada!',
    format('%s enviou uma contra-proposta de R$ %s por %s para %s.', v_me.display_name, p_new_price, v_tile.name, v_other.display_name)
  );

  return v_c;
end;
$$;

revoke execute on function public.make_property_offer(uuid, int, bigint) from public, anon;
revoke execute on function public.counter_contract(uuid, bigint) from public, anon;
grant execute on function public.make_property_offer(uuid, int, bigint) to authenticated;
grant execute on function public.counter_contract(uuid, bigint) to authenticated;
