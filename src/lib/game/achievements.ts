export interface AchievementDef {
  code: string;
  emoji: string;
  title: string;
  description: string;
  tier: "bronze" | "silver" | "gold" | "legendary";
}

export const ACHIEVEMENT_CATALOG: AchievementDef[] = [
  {
    code: "first_win",
    emoji: "🏆",
    title: "Primeiro Triunfo",
    description: "Vença sua primeira temporada na República do Lucro.",
    tier: "bronze",
  },
  {
    code: "veteran_3",
    emoji: "👑",
    title: "Tricampeão",
    description: "Conquiste 3 vitórias em temporadas.",
    tier: "silver",
  },
  {
    code: "legend_10",
    emoji: "🌟",
    title: "Lenda da República",
    description: "Alcance a marca histórica de 10 vitórias.",
    tier: "legendary",
  },
  {
    code: "monopoly_king",
    emoji: "🗺️",
    title: "Rei do Monopólio",
    description: "Domine todos os 22 imóveis do tabuleiro em uma partida.",
    tier: "legendary",
  },
  {
    code: "last_survivor",
    emoji: "💀",
    title: "Último Sobrevivente",
    description: "Vença levando todos os rivais da sala à falência.",
    tier: "gold",
  },
  {
    code: "tycoon",
    emoji: "💎",
    title: "Magnata",
    description: "Termine uma temporada com R$ 100.000+ de patrimônio.",
    tier: "gold",
  },
  {
    code: "high_legacy",
    emoji: "🏅",
    title: "Legado Histórico",
    description: "Ultrapasse 1.000 pontos de Legado em uma temporada.",
    tier: "gold",
  },
  {
    code: "elected_mayor",
    emoji: "🏛️",
    title: "Prefeito Eleito",
    description: "Termine uma temporada ocupando a Prefeitura da cidade.",
    tier: "silver",
  },
  {
    code: "clean_hands",
    emoji: "🛡️",
    title: "Ficha Limpa",
    description: "Conclua uma partida com 80 ou mais de Reputação.",
    tier: "silver",
  },
  {
    code: "wall_street",
    emoji: "📈",
    title: "Barão da Bolsa",
    description: "Abra o capital (IPO) de uma empresa na Bolsa de Valores.",
    tier: "bronze",
  },
];

export interface PlayerProfileData {
  user_id: string;
  display_name: string;
  friend_code: string;
  games_won: number;
  games_played: number;
  best_legacy: number;
  created_at: string;
  achievements: { code: string; unlocked_at: string }[];
}
