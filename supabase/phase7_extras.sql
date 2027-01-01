-- =============================================================================
-- REPÚBLICA DO LUCRO — FASE 7: Bolsa, Jornal de Jogadores, Eventos e Profissões
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PROFISSÕES INICIAIS
-- -----------------------------------------------------------------------------

alter table public.players
  add column if not exists profession text not null default 'comerciante'
    check (profession in ('comerciante', 'advogado', 'contador', 'construtor', 'influenciador')),
  add column if not exists profession_chosen boolean not null default false;

create or replace function public.choose_profession(p_game_id uuid, p_profession text)
returns public.players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_profession not in ('comerciante', 'advogado', 'contador', 'construtor', 'influenciador') then
    raise exception 'Profissão inválida.';
  end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;
  if v_me.profession_chosen then raise exception 'Você já escolheu sua profissão nesta temporada.'; end if;

  update public.players
  set profession = p_profession,
      profession_chosen = true,
      balance = balance + case when p_profession in ('comerciante', 'contador') then 1000 else 0 end,
      reputation = least(100, reputation + case when p_profession = 'influenciador' then 10 when p_profession = 'advogado' then 5 else 0 end),
      influence = influence + case when p_profession = 'influenciador' then 5 when p_profession = 'construtor' then 3 else 1 end
  where id = v_me.id
  returning * into v_me;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_me.id, 'system', 'Carreira escolhida',
    v_me.display_name || ' iniciou sua trajetória como ' || initcap(p_profession) || '.');

  return v_me;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. BOLSA DE VALORES (EMPRESAS & AÇÕES)
-- -----------------------------------------------------------------------------

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  founder_player_id uuid not null references public.players(id) on delete cascade,
  name text not null,
  ticker text not null,
  share_price bigint not null default 100 check (share_price >= 10),
  total_shares int not null default 100,
  available_shares int not null default 40 check (available_shares >= 0),
  created_at timestamptz not null default now(),
  unique (game_id, ticker)
);

create table if not exists public.shareholdings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  shares int not null default 0 check (shares >= 0),
  unique (company_id, player_id)
);

alter table public.companies enable row level security;
alter table public.shareholdings enable row level security;

drop policy if exists "companies_select_member" on public.companies;
create policy "companies_select_member" on public.companies
  for select to authenticated using (public.is_game_member(game_id));

drop policy if exists "shareholdings_select_member" on public.shareholdings;
create policy "shareholdings_select_member" on public.shareholdings
  for select to authenticated using (
    exists (
      select 1 from public.companies c
      where c.id = shareholdings.company_id and public.is_game_member(c.game_id)
    )
  );

create or replace function public.create_company(
  p_game_id uuid,
  p_name text,
  p_ticker text
)
returns public.companies
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_ticker text;
  v_comp public.companies;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if trim(coalesce(p_name, '')) = '' then raise exception 'Informe o nome da empresa.'; end if;
  v_ticker := upper(regexp_replace(trim(coalesce(p_ticker, '')), '[^A-Za-z0-9]', '', 'g'));
  if char_length(v_ticker) < 3 or char_length(v_ticker) > 6 then
    raise exception 'Ticker deve ter entre 3 e 6 letras/números (ex: LUCR3).';
  end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;
  if v_me.balance < 4000 then raise exception 'Precisa de R$ 4.000 limpos para abrir capital na Bolsa.'; end if;

  update public.players set balance = balance - 4000, influence = influence + 4 where id = v_me.id;

  insert into public.companies (game_id, founder_player_id, name, ticker, share_price, total_shares, available_shares)
  values (p_game_id, v_me.id, trim(p_name), v_ticker, 100, 100, 40)
  returning * into v_comp;

  insert into public.shareholdings (company_id, player_id, shares)
  values (v_comp.id, v_me.id, 60);

  insert into public.transactions (game_id, from_player_id, amount, kind, description)
  values (p_game_id, v_me.id, 4000, 'ipo', 'Abertura de capital: ' || v_comp.name || ' (' || v_comp.ticker || ')');

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_me.id, 'exchange', 'IPO na Bolsa de Valores!',
    v_me.display_name || ' abriu a empresa ' || v_comp.name || ' (' || v_comp.ticker || ') a R$ 100/ação!');

  return v_comp;
end;
$$;

create or replace function public.trade_shares(
  p_company_id uuid,
  p_quantity int,
  p_side text -- 'buy' | 'sell'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_comp public.companies;
  v_me public.players;
  v_hold public.shareholdings;
  v_total bigint;
  v_new_price bigint;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception 'Quantidade inválida.'; end if;
  if p_side not in ('buy', 'sell') then raise exception 'Operação inválida.'; end if;

  select * into v_comp from public.companies where id = p_company_id for update;
  if v_comp.id is null then raise exception 'Empresa não encontrada.'; end if;

  select * into v_me from public.players where game_id = v_comp.game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;

  v_total := v_comp.share_price * p_quantity;

  if p_side = 'buy' then
    if v_comp.available_shares < p_quantity then
      raise exception 'Apenas % ações disponíveis no mercado.', v_comp.available_shares;
    end if;
    if v_me.balance < v_total then
      raise exception 'Saldo insuficiente (precisa de R$ %).', v_total;
    end if;

    v_new_price := greatest(20, round(v_comp.share_price * (1 + least(0.20, p_quantity * 0.015)))::bigint);

    update public.players set balance = balance - v_total where id = v_me.id;
    update public.companies
    set available_shares = available_shares - p_quantity, share_price = v_new_price
    where id = v_comp.id;

    insert into public.shareholdings (company_id, player_id, shares)
    values (v_comp.id, v_me.id, p_quantity)
    on conflict (company_id, player_id)
    do update set shares = shareholdings.shares + excluded.shares;

    insert into public.transactions (game_id, from_player_id, amount, kind, description)
    values (v_comp.game_id, v_me.id, v_total, 'stock_buy', 'Compra de ' || p_quantity || 'x ' || v_comp.ticker);

    return jsonb_build_object('side', 'buy', 'total', v_total, 'new_price', v_new_price);
  else
    select * into v_hold from public.shareholdings where company_id = v_comp.id and player_id = v_me.id for update;
    if v_hold.id is null or v_hold.shares < p_quantity then
      raise exception 'Você não possui % ações de %.', p_quantity, v_comp.ticker;
    end if;

    v_new_price := greatest(20, round(v_comp.share_price * (1 - least(0.20, p_quantity * 0.015)))::bigint);

    update public.players set balance = balance + v_total where id = v_me.id;
    update public.companies
    set available_shares = available_shares + p_quantity, share_price = v_new_price
    where id = v_comp.id;
    update public.shareholdings set shares = shares - p_quantity where id = v_hold.id;

    insert into public.transactions (game_id, to_player_id, amount, kind, description)
    values (v_comp.game_id, v_me.id, v_total, 'stock_sell', 'Venda de ' || p_quantity || 'x ' || v_comp.ticker);

    return jsonb_build_object('side', 'sell', 'total', v_total, 'new_price', v_new_price);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. JORNAL ESCRITO POR JOGADORES (INCLUSIVE FAKE NEWS SUJEITA A PROCESSO)
-- -----------------------------------------------------------------------------

create or replace function public.publish_news(
  p_game_id uuid,
  p_headline text,
  p_body text,
  p_target_player_id uuid default null,
  p_is_fake boolean default false
)
returns public.events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.players;
  v_target public.players;
  v_secret_id uuid;
  v_event public.events;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  if char_length(trim(coalesce(p_headline, ''))) < 4 then raise exception 'Escreva uma manchete.'; end if;

  select * into v_me from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_me.id is null then raise exception 'Você não está nesta sala.'; end if;
  if v_me.balance < 300 then raise exception 'Publicar matéria no Jornal custa R$ 300.'; end if;

  update public.players set balance = balance - 300, influence = influence + 1 where id = v_me.id;

  if p_target_player_id is not null and p_is_fake then
    select * into v_target from public.players where id = p_target_player_id and game_id = p_game_id for update;
    if v_target.id is not null and v_target.id <> v_me.id then
      update public.players set reputation = greatest(0, reputation - 4) where id = v_target.id;

      insert into public.secret_acts (game_id, actor_player_id, kind, amount)
      values (p_game_id, v_me.id, 'fake_news', 300)
      returning id into v_secret_id;

      insert into public.evidence (game_id, secret_act_id, clue_text, is_public)
      values (p_game_id, v_secret_id, 'Matéria falsa difamando ' || v_target.display_name || ' rastreada até ' || v_me.display_name || '.', false);
    end if;
  end if;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    p_game_id, v_me.id, 'press',
    '📰 ' || trim(p_headline),
    trim(coalesce(p_body, '')) || ' — (por ' || v_me.display_name || ')'
  )
  returning * into v_event;

  return v_event;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. EVENTOS GLOBAIS DA CIDADE (ENCHENTE, APAGÃO, FESTA JUNINA, CRISE, COPA, OPERAÇÃO)
-- -----------------------------------------------------------------------------

create or replace function public.trigger_city_event(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_kinds text[] := array['enchente', 'apagao', 'festa_junina', 'crise', 'copa', 'operacao_policial'];
  v_pick text;
  v_title text;
  v_body text;
  v_clue public.evidence;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;
  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null or v_game.status <> 'active' then raise exception 'Partida não está ativa.'; end if;
  if v_game.host_id <> v_uid then raise exception 'Apenas o anfitrião pode sortear um Evento da Cidade.'; end if;

  v_pick := v_kinds[1 + floor(random() * array_length(v_kinds, 1))::int];

  if v_pick = 'enchente' then
    update public.properties set condition = greatest(20, condition - 12) where game_id = p_game_id;
    v_title := '🌧️ Enchente na República!';
    v_body := 'Chuvas fortes atingiram a cidade: todos os imóveis perderam 12% de conservação.';

  elsif v_pick = 'apagao' then
    update public.players set balance = greatest(0, balance - 500) where game_id = p_game_id;
    v_title := '⚡ Apagão Geral!';
    v_body := 'Queda de energia gerou R$ 500 de despesas emergenciais para cada cidadão.';

  elsif v_pick = 'festa_junina' then
    update public.players set balance = balance + 1200 where game_id = p_game_id;
    v_title := '🎉 Festa Junina na Praça!';
    v_body := 'O turismo bombou e cada jogador recebeu +R$ 1.200 em vendas e movimentação!';

  elsif v_pick = 'crise' then
    update public.companies set share_price = greatest(20, round(share_price * 0.85)::bigint) where game_id = p_game_id;
    update public.games set inflation_rate = least(1.6000, inflation_rate + 0.0500) where id = p_game_id;
    v_title := '📉 Crise Econômica!';
    v_body := 'Ações na Bolsa caíram 15% e a inflação subiu.';

  elsif v_pick = 'copa' then
    update public.companies set share_price = round(share_price * 1.15)::bigint where game_id = p_game_id;
    update public.players set balance = balance + 1500 where game_id = p_game_id;
    v_title := '⚽ Copa na Cidade!';
    v_body := 'Estádios lotados! Ações subiram 15% e cada cidadão faturou +R$ 1.500!';

  else
    select * into v_clue from public.evidence
    where game_id = p_game_id and is_public = false
    order by random() limit 1 for update;

    if v_clue.id is not null then
      update public.evidence set is_public = true where id = v_clue.id;
      v_title := '🚓 Operação Policial!';
      v_body := 'Batida surpresa revelou uma prova oculta: "' || v_clue.clue_text || '"';
    else
      v_title := '🚓 Operação Policial!';
      v_body := 'A polícia fez uma varredura na cidade, mas nenhuma pista oculta foi encontrada.';
    end if;
  end if;

  insert into public.events (game_id, kind, title, body)
  values (p_game_id, 'city_event', v_title, v_body);

  return jsonb_build_object('event', v_pick, 'title', v_title, 'body', v_body);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. SEGURANÇA & REALTIME
-- -----------------------------------------------------------------------------

revoke execute on function public.choose_profession(uuid, text) from public, anon;
grant execute on function public.choose_profession(uuid, text) to authenticated;

revoke execute on function public.create_company(uuid, text, text) from public, anon;
grant execute on function public.create_company(uuid, text, text) to authenticated;

revoke execute on function public.trade_shares(uuid, int, text) from public, anon;
grant execute on function public.trade_shares(uuid, int, text) to authenticated;

revoke execute on function public.publish_news(uuid, text, text, uuid, boolean) from public, anon;
grant execute on function public.publish_news(uuid, text, text, uuid, boolean) to authenticated;

revoke execute on function public.trigger_city_event(uuid) from public, anon;
grant execute on function public.trigger_city_event(uuid) to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'companies') then
    alter publication supabase_realtime add table public.companies;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'shareholdings') then
    alter publication supabase_realtime add table public.shareholdings;
  end if;
end $$;
