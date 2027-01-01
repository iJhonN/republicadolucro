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
  treasury: number;
  inflation_rate: number;
  created_at: string;
  started_at: string | null;
  ends_at: string | null;
}

export interface Player {
  id: string;
  game_id: string;
  user_id: string;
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
  message: string;
}
