export type DistrictId =
  | "periferia"
  | "centro"
  | "porto"
  | "orla"
  | "distrito_poder";

export type TileKind =
  | "start"
  | "property"
  | "news"
  | "tax"
  | "chance"
  | "police"
  | "jail"
  | "notary"
  | "bank"
  | "auction"
  | "city_hall"
  | "exchange"
  | "court";

export interface TileConfig {
  index: number;
  name: string;
  shortName: string;
  kind: TileKind;
  district: DistrictId | null;
  price: number;
  baseRent: number;
  emoji: string;
}

export interface Game {
  id: string;
  name: string;
  invite_code: string;
  host_id: string;
  status: "lobby" | "active" | "finished";
  season_days: number;
  max_players: number;
  live_mode: boolean;
  is_public?: boolean;
  starting_balance?: number;
  treasury: number;
  inflation_rate: number;
  winner_player_id?: string | null;
  last_mayor_player_id?: string | null;
  current_turn_player_id?: string | null;
  awaiting_turn_action?: boolean;
  last_economy_tick_at?: string;
  created_at: string;
  started_at: string | null;
  ends_at: string | null;
}

export interface Player {
  id: string;
  game_id: string;
  user_id: string | null;
  is_bot?: boolean;
  display_name: string;
  avatar_color: string;
  avatar_emoji: string;
  position: number;
  balance: number;
  dirty_money: number;
  reputation: number;
  influence: number;
  rolls_available: number;
  last_roll_recharge_at: string;
  office: "none" | "prefeito" | "juiz" | "fiscal";
  in_jail_until: string | null;
  turn_order: number;
  is_bankrupt: boolean;
  last_seen_at?: string;
  attorney_player_id?: string | null;
  profession?: "comerciante" | "advogado" | "contador" | "construtor" | "influenciador";
  profession_chosen?: boolean;
  created_at: string;
}

export interface Property {
  id: string;
  game_id: string;
  tile_index: number;
  owner_id: string | null;
  level: number;
  condition: number;
  is_mortgaged: boolean;
  updated_at: string;
}

export interface GameEvent {
  id: string;
  game_id: string;
  actor_player_id: string | null;
  kind: string;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  game_id: string;
  sender_player_id: string;
  recipient_player_id: string | null;
  content: string;
  created_at: string;
}

export interface RollResult {
  die1: number;
  die2: number;
  total: number;
  old_position: number;
  new_position: number;
  passed_start: boolean;
  tile_name: string;
  tile_kind: TileKind;
  can_buy: boolean;
  buy_price: number;
  rent_paid: number;
  next_turn_player_id?: string | null;
  awaiting_turn_action?: boolean;
  message: string;
}

export interface Auction {
  id: string;
  game_id: string;
  tile_index: number;
  kind: "english" | "dutch" | "sealed" | "judicial";
  seller_id: string | null;
  starting_price: number;
  min_price: number;
  current_bid: number;
  leader_id: string | null;
  duration_seconds: number;
  ends_at: string;
  settled: boolean;
  close_votes?: string[];
  created_at: string;
}

export interface Loan {
  id: string;
  game_id: string;
  borrower_player_id: string;
  lender_player_id: string | null;
  principal: number;
  remaining: number;
  interest_rate: number;
  due_at: string;
  created_at: string;
}

export interface Contract {
  id: string;
  game_id: string;
  party_a: string;
  party_b: string;
  kind: "property_sale" | "property_offer" | "rent_waiver" | "friend_loan";
  is_formal: boolean;
  terms: Record<string, unknown>;
  status: "pending" | "active" | "completed" | "broken";
  created_at: string;
}

export interface WhileAwaySummary {
  since: string;
  event_count: number;
  rent_earned: number;
  rent_paid: number;
  events: {
    id: string;
    kind: string;
    title: string;
    body: string;
    created_at: string;
  }[];
}

export interface Election {
  id: string;
  game_id: string;
  office: "prefeito" | "juiz" | "impeachment";
  closes_at: string;
  winner_player_id: string | null;
  status: "open" | "closed";
  created_at: string;
}

export interface TaxLaws {
  id: string;
  game_id: string;
  property_tax_rate: number;
  income_tax_rate: number;
  transaction_tax_rate: number;
  updated_at: string;
}

export interface Tender {
  id: string;
  game_id: string;
  created_by: string | null;
  work_type: "asfalto" | "hospital" | "escola" | "porto" | "estadio";
  district: string | null;
  budget_cap: number;
  deadline_days: number;
  closes_at: string;
  winner_proposal_id: string | null;
  winner_player_id?: string | null;
  winner_is_npc?: boolean;
  award_justification?: string | null;
  status: "open" | "awarded" | "completed" | "annulled";
  created_at: string;
}

export interface Proposal {
  id: string;
  tender_id: string;
  player_id: string;
  price: number;
  quality: "baixa" | "media" | "alta";
  duration_days: number;
  score: number | null;
  created_at: string;
}

export interface Evidence {
  id: string;
  game_id: string;
  secret_act_id: string;
  discovered_by: string | null;
  clue_text: string;
  is_public: boolean;
  created_at: string;
}

export interface CourtCase {
  id: string;
  game_id: string;
  defendant_player_id: string;
  accuser_player_id: string | null;
  judge_player_id: string | null;
  status: "open" | "verdict" | "dismissed";
  verdict: string | null;
  fine_amount: number;
  closes_at: string;
  created_at: string;
}

export interface Company {
  id: string;
  game_id: string;
  founder_player_id: string;
  name: string;
  ticker: string;
  share_price: number;
  total_shares: number;
  available_shares: number;
  created_at: string;
}

export interface Shareholding {
  id: string;
  company_id: string;
  player_id: string;
  shares: number;
}

export interface PublicGame {
  id: string;
  name: string;
  status: "lobby" | "active";
  season_days: number;
  live_mode: boolean;
  starting_balance: number;
  max_players: number;
  player_count: number;
  host_name: string;
  created_at: string;
}

export interface FriendItem {
  friendship_id: string;
  friend_user_id: string;
  display_name: string;
  friend_code: string;
  status: "pending" | "accepted";
  direction: "incoming" | "outgoing";
  created_at: string;
}

export interface GameInvite {
  invite_id: string;
  game_id: string;
  game_name: string;
  from_name: string;
  starting_balance: number;
  live_mode: boolean;
  created_at: string;
}
