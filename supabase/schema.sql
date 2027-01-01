-- =============================================================================
-- REPÚBLICA DO LUCRO — Schema completo, RLS, Realtime e Funções RPC (Supabase)
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em "Run".
-- =============================================================================

-- Extensões úteis
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. TABELAS
-- -----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Cidadão',
  avatar_color text not null default '#10b981',
  avatar_emoji text not null default '🎩',
  created_at timestamptz not null default now()
);

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  host_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'active', 'finished')),
  season_days int not null default 21 check (season_days between 1 and 90),
  max_players int not null default 5 check (max_players between 2 and 5),
  live_mode boolean not null default false,
  treasury bigint not null default 50000,
  inflation_rate numeric(5,4) not null default 1.0000,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ends_at timestamptz
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_color text not null default '#10b981',
  avatar_emoji text not null default '🎩',
  position int not null default 0 check (position between 0 and 39),
  balance bigint not null default 15000,
  dirty_money bigint not null default 0,
  reputation int not null default 50 check (reputation between 0 and 100),
  influence int not null default 10,
  rolls_available int not null default 5 check (rolls_available between 0 and 5),
  last_roll_recharge_at timestamptz not null default now(),
  office text not null default 'none' check (office in ('none', 'prefeito', 'juiz', 'fiscal')),
  in_jail_until timestamptz,
  turn_order int not null default 1,
  is_bankrupt boolean not null default false,
  created_at timestamptz not null default now(),
  unique (game_id, user_id)
);

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  tile_index int not null check (tile_index between 0 and 39),
  owner_id uuid references public.players(id) on delete set null,
  level int not null default 0 check (level between 0 and 4), -- 0:terreno, 1:casa, 2:prédio, 3:comércio, 4:arranha-céu
  condition int not null default 100 check (condition between 0 and 100),
  is_mortgaged boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (game_id, tile_index)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  from_player_id uuid references public.players(id) on delete set null,
  to_player_id uuid references public.players(id) on delete set null,
  amount bigint not null,
  currency text not null default 'clean' check (currency in ('clean', 'dirty')),
  kind text not null,
  description text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  actor_player_id uuid references public.players(id) on delete set null,
  kind text not null,
  title text not null,
  body text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  sender_player_id uuid not null references public.players(id) on delete cascade,
  recipient_player_id uuid references public.players(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now()
);

-- Tabelas estruturais para as próximas fases (Leilões, Licitações, Política, Crime, Contratos)

create table if not exists public.auctions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  tile_index int not null check (tile_index between 0 and 39),
  kind text not null default 'english' check (kind in ('english', 'dutch', 'sealed', 'judicial')),
  current_bid bigint not null default 0,
  leader_id uuid references public.players(id) on delete set null,
  ends_at timestamptz not null,
  settled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.bids (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auctions(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.tenders (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  created_by uuid references public.players(id) on delete set null,
  work_type text not null check (work_type in ('asfalto', 'hospital', 'escola', 'porto', 'estadio')),
  district text,
  budget_cap bigint not null,
  deadline_days int not null default 3,
  closes_at timestamptz not null,
  winner_proposal_id uuid,
  status text not null default 'open' check (status in ('open', 'awarded', 'completed', 'annulled')),
  created_at timestamptz not null default now()
);

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  price bigint not null check (price > 0),
  quality text not null check (quality in ('baixa', 'media', 'alta')),
  duration_days int not null check (duration_days > 0),
  score numeric(6,2),
  created_at timestamptz not null default now(),
  unique (tender_id, player_id)
);

create table if not exists public.elections (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  office text not null default 'prefeito',
  closes_at timestamptz not null,
  winner_player_id uuid references public.players(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete cascade,
  voter_player_id uuid not null references public.players(id) on delete cascade,
  candidate_player_id uuid not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (election_id, voter_player_id)
);

create table if not exists public.laws (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  property_tax_rate numeric(5,4) not null default 0.0500,
  income_tax_rate numeric(5,4) not null default 0.1000,
  transaction_tax_rate numeric(5,4) not null default 0.0300,
  updated_at timestamptz not null default now(),
  unique (game_id)
);

create table if not exists public.secret_acts (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  actor_player_id uuid not null references public.players(id) on delete cascade,
  kind text not null,
  amount bigint not null default 0,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.evidence (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  secret_act_id uuid not null references public.secret_acts(id) on delete cascade,
  discovered_by uuid references public.players(id) on delete set null,
  clue_text text not null,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  defendant_player_id uuid not null references public.players(id) on delete cascade,
  accuser_player_id uuid references public.players(id) on delete set null,
  judge_player_id uuid references public.players(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'verdict', 'dismissed')),
  verdict text,
  fine_amount bigint not null default 0,
  closes_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.contracts (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  party_a uuid not null references public.players(id) on delete cascade,
  party_b uuid not null references public.players(id) on delete cascade,
  kind text not null,
  is_formal boolean not null default true,
  terms jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('pending', 'active', 'completed', 'broken')),
  created_at timestamptz not null default now()
);

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  borrower_player_id uuid not null references public.players(id) on delete cascade,
  lender_player_id uuid references public.players(id) on delete set null, -- null = Banco
  principal bigint not null check (principal > 0),
  remaining bigint not null check (remaining >= 0),
  interest_rate numeric(5,4) not null default 0.0800,
  due_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Índices úteis
create index if not exists idx_players_game on public.players(game_id);
create index if not exists idx_players_user on public.players(user_id);
create index if not exists idx_properties_game on public.properties(game_id);
create index if not exists idx_events_game_created on public.events(game_id, created_at desc);
create index if not exists idx_messages_game_created on public.messages(game_id, created_at asc);
create index if not exists idx_transactions_game_created on public.transactions(game_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. TRIGGER DE PERFIL AUTOMÁTICO NO SIGNUP
-- -----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_colors text[] := array['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444'];
  v_emojis text[] := array['🎩', '💼', '🏛️', '⚖️', '📰', '🦊'];
  v_idx int;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'cidadao'), '@', 1)
  );
  v_idx := 1 + floor(random() * array_length(v_colors, 1))::int;

  insert into public.profiles (id, display_name, avatar_color, avatar_emoji)
  values (new.id, v_name, v_colors[v_idx], v_emojis[v_idx])
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3. FUNÇÃO AUXILIAR DE TABULEIRO (40 CASAS EM 5 BAIRROS)
-- -----------------------------------------------------------------------------

create or replace function public.get_tile_config(p_tile int)
returns table (
  tile_index int,
  name text,
  kind text,
  district text,
  price bigint,
  base_rent bigint
)
language sql
immutable
as $$
  select * from (values
    -- BAIRRO 1: PERIFERIA (0..7)
    (0,  'Praça da República (Início)', 'start',     null,                0::bigint,    0::bigint),
    (1,  'Vila Esperança',              'property',  'periferia',      1200::bigint,  140::bigint),
    (2,  'Jornal Popular',              'news',      null,                0::bigint,    0::bigint),
    (3,  'Beco do Comércio',            'property',  'periferia',      1400::bigint,  160::bigint),
    (4,  'Imposto Predial',             'tax',       null,                0::bigint,  600::bigint),
    (5,  'Estação Periferia',           'property',  'periferia',      1800::bigint,  220::bigint),
    (6,  'Largo da Feira',              'property',  'periferia',      1600::bigint,  190::bigint),
    (7,  'Sorte ou Azar',               'chance',    null,                0::bigint,    0::bigint),

    -- BAIRRO 2: CENTRO (8..15)
    (8,  'Delegacia Central',           'police',    null,                0::bigint,    0::bigint),
    (9,  'Rua Direita',                 'property',  'centro',         2400::bigint,  280::bigint),
    (10, 'Cadeia Municipal',            'jail',      null,                0::bigint,    0::bigint),
    (11, 'Galeria do Relógio',          'property',  'centro',         2600::bigint,  310::bigint),
    (12, 'Cartório Central',            'notary',    null,                0::bigint,    0::bigint),
    (13, 'Av. dos Bancários',           'property',  'centro',         2900::bigint,  350::bigint),
    (14, 'Banco da República',          'bank',      null,                0::bigint,    0::bigint),
    (15, 'Praça do Mercado',            'property',  'centro',         3100::bigint,  380::bigint),

    -- BAIRRO 3: PORTO (16..23)
    (16, 'Cais Antigo',                 'property',  'porto',          3600::bigint,  440::bigint),
    (17, 'Sorte ou Azar',               'chance',    null,                0::bigint,    0::bigint),
    (18, 'Armazém Alfandegário',        'property',  'porto',          3900::bigint,  480::bigint),
    (19, 'Casa de Leilões',             'auction',   null,                0::bigint,    0::bigint),
    (20, 'Prefeitura Municipal',        'city_hall', null,                0::bigint,    0::bigint),
    (21, 'Terminal de Contêineres',     'property',  'porto',          4200::bigint,  520::bigint),
    (22, 'Jornal da Cidade',            'news',      null,                0::bigint,    0::bigint),
    (23, 'Doca Sul',                    'property',  'porto',          4500::bigint,  560::bigint),

    -- BAIRRO 4: ORLA (24..31)
    (24, 'Calçadão das Palmeiras',      'property',  'orla',           5200::bigint,  650::bigint),
    (25, 'Bolsa de Valores',            'exchange',  null,                0::bigint,    0::bigint),
    (26, 'Marina do Sol',               'property',  'orla',           5600::bigint,  700::bigint),
    (27, 'Mirante Atlântico',           'property',  'orla',           6000::bigint,  760::bigint),
    (28, 'Sorte ou Azar',               'chance',    null,                0::bigint,    0::bigint),
    (29, 'Hotel Beira-Mar',             'property',  'orla',           6400::bigint,  820::bigint),
    (30, 'Tribunal de Contas',          'court',     null,                0::bigint,    0::bigint),
    (31, 'Píer Imperial',               'property',  'orla',           6800::bigint,  880::bigint),

    -- BAIRRO 5: DISTRITO DO PODER (32..39)
    (32, 'Alameda dos Ministérios',     'property',  'distrito_poder', 7800::bigint, 1020::bigint),
    (33, 'Sorte ou Azar',               'chance',    null,                0::bigint,    0::bigint),
    (34, 'Edifício das Embaixadas',     'property',  'distrito_poder', 8400::bigint, 1120::bigint),
    (35, 'Imposto sobre Grandes Fortunas','tax',     null,                0::bigint, 1400::bigint),
    (36, 'Torre do Tesouro',            'property',  'distrito_poder', 9200::bigint, 1250::bigint),
    (37, 'Palácio das Licitações',      'city_hall', null,                0::bigint,    0::bigint),
    (38, 'Cobertura Presidencial',      'property',  'distrito_poder',10500::bigint, 1480::bigint),
    (39, 'Praça dos Três Poderes',      'property',  'distrito_poder',12000::bigint, 1750::bigint)
  ) as t(tile_index, name, kind, district, price, base_rent)
  where t.tile_index = p_tile;
$$;

-- -----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS) EM TODAS AS TABELAS
-- -----------------------------------------------------------------------------

create or replace function public.is_game_member(p_game_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.players
    where game_id = p_game_id and user_id = auth.uid()
  );
$$;

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.players enable row level security;
alter table public.properties enable row level security;
alter table public.transactions enable row level security;
alter table public.events enable row level security;
alter table public.messages enable row level security;
alter table public.auctions enable row level security;
alter table public.bids enable row level security;
alter table public.tenders enable row level security;
alter table public.proposals enable row level security;
alter table public.elections enable row level security;
alter table public.votes enable row level security;
alter table public.laws enable row level security;
alter table public.secret_acts enable row level security;
alter table public.evidence enable row level security;
alter table public.cases enable row level security;
alter table public.contracts enable row level security;
alter table public.loans enable row level security;

-- Profiles: qualquer autenticado pode ler nomes/avatares; só o dono edita o seu
drop policy if exists "profiles_select_auth" on public.profiles;
create policy "profiles_select_auth" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Games: somente membros da sala podem ler
drop policy if exists "games_select_member" on public.games;
create policy "games_select_member" on public.games
  for select to authenticated using (public.is_game_member(id));

-- Players: somente membros da sala podem ler (sem escrita direta do cliente!)
drop policy if exists "players_select_member" on public.players;
create policy "players_select_member" on public.players
  for select to authenticated using (public.is_game_member(game_id));

-- Properties: somente membros da sala podem ler
drop policy if exists "properties_select_member" on public.properties;
create policy "properties_select_member" on public.properties
  for select to authenticated using (public.is_game_member(game_id));

-- Transactions: somente membros da sala podem ler (dinheiro limpo; transações sujas só para envolvidos)
drop policy if exists "transactions_select_member" on public.transactions;
create policy "transactions_select_member" on public.transactions
  for select to authenticated using (
    public.is_game_member(game_id)
    and (
      currency = 'clean'
      or from_player_id in (select id from public.players where user_id = auth.uid())
      or to_player_id in (select id from public.players where user_id = auth.uid())
    )
  );

-- Events: somente membros da sala podem ler
drop policy if exists "events_select_member" on public.events;
create policy "events_select_member" on public.events
  for select to authenticated using (public.is_game_member(game_id));

-- Messages: chat geral da sala ou mensagens privadas envolvendo o jogador
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated using (
    public.is_game_member(game_id)
    and (
      recipient_player_id is null
      or sender_player_id in (select id from public.players where user_id = auth.uid())
      or recipient_player_id in (select id from public.players where user_id = auth.uid())
    )
  );

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated with check (
    public.is_game_member(game_id)
    and sender_player_id in (
      select id from public.players where game_id = messages.game_id and user_id = auth.uid()
    )
  );

-- Auctions & Bids
drop policy if exists "auctions_select_member" on public.auctions;
create policy "auctions_select_member" on public.auctions
  for select to authenticated using (public.is_game_member(game_id));

drop policy if exists "bids_select_member" on public.bids;
create policy "bids_select_member" on public.bids
  for select to authenticated using (
    exists (
      select 1 from public.auctions a
      where a.id = bids.auction_id
        and public.is_game_member(a.game_id)
        and (
          a.kind <> 'sealed'
          or a.ends_at <= now()
          or bids.player_id in (select id from public.players where user_id = auth.uid())
        )
    )
  );

-- Tenders & Proposals (propostas secretas até o prazo acabar!)
drop policy if exists "tenders_select_member" on public.tenders;
create policy "tenders_select_member" on public.tenders
  for select to authenticated using (public.is_game_member(game_id));

drop policy if exists "proposals_select_secret" on public.proposals;
create policy "proposals_select_secret" on public.proposals
  for select to authenticated using (
    exists (
      select 1 from public.tenders t
      where t.id = proposals.tender_id
        and public.is_game_member(t.game_id)
        and (
          t.closes_at <= now()
          or t.status <> 'open'
          or proposals.player_id in (select id from public.players where user_id = auth.uid())
        )
    )
  );

-- Elections & Votes (votos secretos até encerrar)
drop policy if exists "elections_select_member" on public.elections;
create policy "elections_select_member" on public.elections
  for select to authenticated using (public.is_game_member(game_id));

drop policy if exists "votes_select_secret" on public.votes;
create policy "votes_select_secret" on public.votes
  for select to authenticated using (
    exists (
      select 1 from public.elections e
      where e.id = votes.election_id
        and public.is_game_member(e.game_id)
        and (
          e.status = 'closed'
          or votes.voter_player_id in (select id from public.players where user_id = auth.uid())
        )
    )
  );

-- Laws, Cases, Contracts, Loans
drop policy if exists "laws_select_member" on public.laws;
create policy "laws_select_member" on public.laws
  for select to authenticated using (public.is_game_member(game_id));

drop policy if exists "cases_select_member" on public.cases;
create policy "cases_select_member" on public.cases
  for select to authenticated using (public.is_game_member(game_id));

drop policy if exists "contracts_select_member" on public.contracts;
create policy "contracts_select_member" on public.contracts
  for select to authenticated using (public.is_game_member(game_id));

drop policy if exists "loans_select_member" on public.loans;
create policy "loans_select_member" on public.loans
  for select to authenticated using (public.is_game_member(game_id));

-- Secret Acts & Evidence (crimes só visíveis para o próprio autor; pistas só se públicas ou descobertas)
drop policy if exists "secret_acts_select_own" on public.secret_acts;
create policy "secret_acts_select_own" on public.secret_acts
  for select to authenticated using (
    actor_player_id in (select id from public.players where user_id = auth.uid())
  );

drop policy if exists "evidence_select_allowed" on public.evidence;
create policy "evidence_select_allowed" on public.evidence
  for select to authenticated using (
    public.is_game_member(game_id)
    and (
      is_public = true
      or discovered_by in (select id from public.players where user_id = auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 5. FUNÇÕES RPC (LÓGICA AUTORITATIVA NO SERVIDOR)
-- -----------------------------------------------------------------------------

-- Criar nova sala
create or replace function public.create_game(
  p_name text,
  p_season_days int default 21,
  p_live_mode boolean default false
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
  v_game public.games;
  v_player public.players;
begin
  if v_uid is null then
    raise exception 'Faça login para criar uma sala.';
  end if;

  if trim(coalesce(p_name, '')) = '' then
    raise exception 'Informe um nome para a sala.';
  end if;

  -- Garante que o perfil existe
  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    insert into public.profiles (id, display_name)
    values (v_uid, 'Cidadão')
    returning * into v_profile;
  end if;

  -- Gera código de convite único de 6 caracteres
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.games where invite_code = v_code);
  end loop;

  insert into public.games (name, invite_code, host_id, season_days, live_mode)
  values (trim(p_name), v_code, v_uid, coalesce(p_season_days, 21), coalesce(p_live_mode, false))
  returning * into v_game;

  insert into public.laws (game_id) values (v_game.id);

  insert into public.players (game_id, user_id, display_name, avatar_color, avatar_emoji, turn_order)
  values (v_game.id, v_uid, v_profile.display_name, v_profile.avatar_color, v_profile.avatar_emoji, 1)
  returning * into v_player;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_game.id,
    v_player.id,
    'system',
    'Sala fundada!',
    v_player.display_name || ' fundou a República "' || v_game.name || '". Código de convite: ' || v_game.invite_code
  );

  return v_game;
end;
$$;

-- Entrar em uma sala usando código de convite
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
begin
  if v_uid is null then
    raise exception 'Faça login para entrar em uma sala.';
  end if;

  select * into v_game
  from public.games
  where invite_code = upper(trim(coalesce(p_invite_code, '')))
  for update;

  if v_game.id is null then
    raise exception 'Código de convite não encontrado.';
  end if;

  -- Se já está na sala, apenas retorna
  select * into v_existing
  from public.players
  where game_id = v_game.id and user_id = v_uid;

  if v_existing.id is not null then
    return v_game;
  end if;

  if v_game.status = 'finished' then
    raise exception 'Esta temporada já foi encerrada.';
  end if;

  select count(*) into v_count from public.players where game_id = v_game.id;
  if v_count >= v_game.max_players then
    raise exception 'Sala cheia (máximo de % jogadores).', v_game.max_players;
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.id is null then
    insert into public.profiles (id, display_name)
    values (v_uid, 'Cidadão')
    returning * into v_profile;
  end if;

  insert into public.players (game_id, user_id, display_name, avatar_color, avatar_emoji, turn_order)
  values (v_game.id, v_uid, v_profile.display_name, v_profile.avatar_color, v_profile.avatar_emoji, v_count + 1)
  returning * into v_player;

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (
    v_game.id,
    v_player.id,
    'join',
    'Novo cidadão na cidade',
    v_player.display_name || ' entrou na sala.'
  );

  return v_game;
end;
$$;

-- Iniciar partida (apenas o anfitrião)
create or replace function public.start_game(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
begin
  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then
    raise exception 'Sala não encontrada.';
  end if;
  if v_game.host_id <> v_uid then
    raise exception 'Apenas o criador da sala pode iniciar a temporada.';
  end if;
  if v_game.status <> 'lobby' then
    return v_game;
  end if;

  update public.games
  set status = 'active',
      started_at = now(),
      ends_at = now() + (v_game.season_days || ' days')::interval
  where id = v_game.id
  returning * into v_game;

  insert into public.events (game_id, kind, title, body)
  values (
    v_game.id,
    'system',
    'Temporada iniciada!',
    'Os dados estão liberados. Acumule patrimônio, reputação e influência para liderar o Legado!'
  );

  return v_game;
end;
$$;

-- Alternar modo Noite de Jogo (rolagens livres para jogar ao vivo)
create or replace function public.toggle_live_mode(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games;
begin
  select * into v_game from public.games where id = p_game_id for update;
  if v_game.id is null then raise exception 'Sala não encontrada.'; end if;
  if v_game.host_id <> v_uid then raise exception 'Apenas o anfitrião pode mudar o modo de jogo.'; end if;

  update public.games
  set live_mode = not live_mode
  where id = v_game.id
  returning * into v_game;

  insert into public.events (game_id, kind, title, body)
  values (
    v_game.id,
    'system',
    case when v_game.live_mode then 'Noite de Jogo ativada!' else 'Modo casual restaurado' end,
    case when v_game.live_mode
      then 'Rolagens ilimitadas ativadas para a sessão ao vivo.'
      else 'Recarga casual restaurada (1 rolagem a cada 3h, até 5 acumuladas).'
    end
  );

  return v_game;
end;
$$;

-- Rolar dados no servidor (100% autoritativo)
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
  v_tile record;
  v_prop public.properties;
  v_owner public.players;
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

  select * into v_player
  from public.players
  where game_id = p_game_id and user_id = v_uid
  for update;

  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  if v_player.in_jail_until is not null and v_player.in_jail_until > now() then
    raise exception 'Você está preso até %.', to_char(v_player.in_jail_until, 'DD/MM HH24:MI');
  end if;

  -- Recarga de rolagens (1 a cada 3 horas, até 5)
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

  -- Sorteio 2d6 no servidor
  v_die1 := 1 + floor(random() * 6)::int;
  v_die2 := 1 + floor(random() * 6)::int;
  v_old_pos := v_player.position;
  v_new_pos := (v_old_pos + v_die1 + v_die2) % 40;
  v_passed_start := (v_old_pos + v_die1 + v_die2) >= 40;

  -- Atualiza posição, rolagens e salário ao passar pelo início
  update public.players
  set position = v_new_pos,
      rolls_available = v_rolls,
      last_roll_recharge_at = case
        when v_player.rolls_available = 5 and not v_game.live_mode then now()
        else last_roll_recharge_at
      end,
      balance = balance + case when v_passed_start then 2000 else 0 end
  where id = v_player.id
  returning * into v_player;

  if v_passed_start then
    insert into public.transactions (game_id, to_player_id, amount, kind, description)
    values (p_game_id, v_player.id, 2000, 'salary', 'Salário por completar uma volta na cidade');
  end if;

  -- Inspeciona a casa onde caiu
  select * into v_tile from public.get_tile_config(v_new_pos);

  if v_tile.kind = 'property' then
    select * into v_prop
    from public.properties
    where game_id = p_game_id and tile_index = v_new_pos;

    if v_prop.id is null or v_prop.owner_id is null then
      v_can_buy := true;
      v_msg := 'Caiu em ' || v_tile.name || ' (disponível por R$ ' || v_tile.price || ').';
    elsif v_prop.owner_id = v_player.id then
      v_msg := 'Visitou seu próprio imóvel: ' || v_tile.name || '.';
    elsif v_prop.is_mortgaged then
      v_msg := 'Caiu em ' || v_tile.name || ', mas o imóvel está hipotecado (aluguel isento).';
    else
      select * into v_owner from public.players where id = v_prop.owner_id for update;

      -- Calcula multiplicador de nível + conservação + bônus de monopólio do bairro
      select count(*) into v_district_total
      from generate_series(0, 39) as gs(i)
      cross join lateral public.get_tile_config(gs.i) tc
      where tc.district = v_tile.district;

      select count(*) into v_district_owned
      from public.properties pr
      cross join lateral public.get_tile_config(pr.tile_index) tc
      where pr.game_id = p_game_id
        and pr.owner_id = v_owner.id
        and tc.district = v_tile.district;

      v_rent := round(
        v_tile.base_rent
        * (case v_prop.level when 0 then 1.0 when 1 then 2.2 when 2 then 4.0 when 3 then 6.5 else 10.0 end)
        * (greatest(30, v_prop.condition) / 100.0)
        * (case when v_district_owned >= v_district_total then 1.5 else 1.0 end)
      )::bigint;

      -- Se dono estiver preso, aluguel rende metade
      if v_owner.in_jail_until is not null and v_owner.in_jail_until > now() then
        v_rent := greatest(50, v_rent / 2);
      end if;

      -- Cobra aluguel (sem eliminação: se quebrar, banco ajuda com resgate)
      if v_player.balance >= v_rent then
        update public.players set balance = balance - v_rent where id = v_player.id;
        update public.players set balance = balance + v_rent where id = v_owner.id;
      else
        -- Paga o que tem e recebe auxílio bancário de R$ 2.500 para continuar no jogo
        update public.players set balance = balance + greatest(0, v_player.balance) where id = v_owner.id;
        update public.players set balance = 2500, reputation = greatest(0, reputation - 5) where id = v_player.id;
        insert into public.events (game_id, actor_player_id, kind, title, body)
        values (p_game_id, v_player.id, 'bailout', 'Resgate bancário!', v_player.display_name || ' zerou o caixa e recebeu auxílio emergencial de R$ 2.500 do Banco.');
      end if;

      -- Desgasta conservação do imóvel em 4%
      update public.properties
      set condition = greatest(20, condition - 4), updated_at = now()
      where id = v_prop.id;

      insert into public.transactions (game_id, from_player_id, to_player_id, amount, kind, description)
      values (p_game_id, v_player.id, v_owner.id, v_rent, 'rent', 'Aluguel de ' || v_tile.name);

      v_msg := 'Pagou R$ ' || v_rent || ' de aluguel para ' || v_owner.display_name || ' em ' || v_tile.name || '.';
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
    p_game_id,
    v_player.id,
    'roll',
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

-- Comprar a propriedade onde o jogador está
create or replace function public.buy_property(p_game_id uuid)
returns public.properties
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_player public.players;
  v_tile record;
  v_existing public.properties;
  v_prop public.properties;
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_player
  from public.players
  where game_id = p_game_id and user_id = v_uid
  for update;

  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_tile from public.get_tile_config(v_player.position);
  if v_tile.kind <> 'property' then
    raise exception 'Esta casa não está à venda.';
  end if;

  select * into v_existing
  from public.properties
  where game_id = p_game_id and tile_index = v_player.position
  for update;

  if v_existing.id is not null and v_existing.owner_id is not null then
    raise exception 'Este imóvel já pertence a outro jogador.';
  end if;

  if v_player.balance < v_tile.price then
    raise exception 'Saldo limpo insuficiente (precisa de R$ %).', v_tile.price;
  end if;

  update public.players
  set balance = balance - v_tile.price,
      influence = influence + 2
  where id = v_player.id;

  insert into public.properties (game_id, tile_index, owner_id, level, condition)
  values (p_game_id, v_player.position, v_player.id, 0, 100)
  on conflict (game_id, tile_index)
  do update set owner_id = excluded.owner_id, level = 0, condition = 100, is_mortgaged = false, updated_at = now()
  returning * into v_prop;

  insert into public.transactions (game_id, from_player_id, amount, kind, description)
  values (p_game_id, v_player.id, v_tile.price, 'buy_property', 'Compra de ' || v_tile.name);

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_player.id, 'buy', 'Imóvel adquirido!', v_player.display_name || ' comprou ' || v_tile.name || ' por R$ ' || v_tile.price || '.');

  return v_prop;
end;
$$;

-- Evoluir propriedade (0:terreno -> 1:casa -> 2:prédio -> 3:comércio -> 4:arranha-céu)
create or replace function public.upgrade_property(p_game_id uuid, p_tile_index int)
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
  v_cost bigint;
  v_level_names text[] := array['Terreno', 'Casa', 'Prédio', 'Comércio', 'Arranha-céu'];
begin
  if v_uid is null then raise exception 'Não autenticado.'; end if;

  select * into v_player
  from public.players
  where game_id = p_game_id and user_id = v_uid
  for update;

  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_prop
  from public.properties
  where game_id = p_game_id and tile_index = p_tile_index
  for update;

  if v_prop.id is null or v_prop.owner_id <> v_player.id then
    raise exception 'Você não é dono deste imóvel.';
  end if;

  if v_prop.is_mortgaged then
    raise exception 'Não é possível construir em imóvel hipotecado.';
  end if;

  if v_prop.level >= 4 then
    raise exception 'Este imóvel já atingiu o nível máximo (Arranha-céu).';
  end if;

  select * into v_tile from public.get_tile_config(p_tile_index);
  v_cost := round(v_tile.price * (0.55 + v_prop.level * 0.25))::bigint;

  if v_player.balance < v_cost then
    raise exception 'Saldo insuficiente para construir (precisa de R$ %).', v_cost;
  end if;

  update public.players
  set balance = balance - v_cost,
      influence = influence + 3
  where id = v_player.id;

  update public.properties
  set level = level + 1,
      condition = 100,
      updated_at = now()
  where id = v_prop.id
  returning * into v_prop;

  insert into public.transactions (game_id, from_player_id, amount, kind, description)
  values (p_game_id, v_player.id, v_cost, 'upgrade', 'Evolução de ' || v_tile.name || ' para ' || v_level_names[v_prop.level + 1]);

  insert into public.events (game_id, actor_player_id, kind, title, body)
  values (p_game_id, v_player.id, 'upgrade', 'Obra concluída!', v_player.display_name || ' evoluiu ' || v_tile.name || ' para ' || v_level_names[v_prop.level + 1] || '.');

  return v_prop;
end;
$$;

-- Fazer manutenção em propriedade (restaura conservação para 100%)
create or replace function public.maintain_property(p_game_id uuid, p_tile_index int)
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
  v_cost bigint;
begin
  select * into v_player from public.players where game_id = p_game_id and user_id = v_uid for update;
  if v_player.id is null then raise exception 'Você não está nesta sala.'; end if;

  select * into v_prop from public.properties where game_id = p_game_id and tile_index = p_tile_index for update;
  if v_prop.id is null or v_prop.owner_id <> v_player.id then raise exception 'Você não é dono deste imóvel.'; end if;
  if v_prop.condition >= 100 then return v_prop; end if;

  select * into v_tile from public.get_tile_config(p_tile_index);
  v_cost := greatest(100, round(v_tile.price * ((100 - v_prop.condition) / 100.0) * 0.2)::bigint);

  if v_player.balance < v_cost then
    raise exception 'Saldo insuficiente para manutenção (R$ %).', v_cost;
  end if;

  update public.players set balance = balance - v_cost where id = v_player.id;
  update public.properties set condition = 100, updated_at = now() where id = v_prop.id returning * into v_prop;

  insert into public.transactions (game_id, from_player_id, amount, kind, description)
  values (p_game_id, v_player.id, v_cost, 'maintenance', 'Manutenção de ' || v_tile.name);

  return v_prop;
end;
$$;

-- Lance de leilão sem trapaça (pronto para Fase 3)
create or replace function public.place_bid(p_auction uuid, p_amount bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.auctions;
  p public.players;
begin
  select * into a from public.auctions where id = p_auction for update;
  if a.id is null or a.ends_at <= now() then
    raise exception 'Leilão encerrado';
  end if;

  select * into p from public.players
  where game_id = a.game_id and user_id = auth.uid();
  if p.id is null then raise exception 'Você não está nesta sala'; end if;
  if p_amount is null or p_amount <= a.current_bid then
    raise exception 'Lance baixo';
  end if;
  if p.balance < p_amount then raise exception 'Saldo insuficiente'; end if;

  insert into public.bids (auction_id, player_id, amount)
  values (a.id, p.id, p_amount);

  update public.auctions
  set current_bid = p_amount,
      leader_id = p.id,
      ends_at = greatest(ends_at, now() + interval '60 seconds')
  where id = a.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION
-- -----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'games') then
    alter publication supabase_realtime add table public.games;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'players') then
    alter publication supabase_realtime add table public.players;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'properties') then
    alter publication supabase_realtime add table public.properties;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'events') then
    alter publication supabase_realtime add table public.events;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
