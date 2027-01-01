import { create } from "zustand";
import type {
  ChatMessage,
  Game,
  GameEvent,
  Player,
  Property,
  RollResult,
} from "@/lib/game/types";

interface GameState {
  game: Game | null;
  players: Player[];
  properties: Property[];
  events: GameEvent[];
  messages: ChatMessage[];
  currentUserId: string | null;
  selectedTile: number | null;
  lastRoll: RollResult | null;
  busyAction: string | null;
  toast: { type: "info" | "error" | "success"; text: string } | null;

  setSnapshot: (payload: {
    game: Game;
    players: Player[];
    properties: Property[];
    events: GameEvent[];
    messages: ChatMessage[];
    currentUserId: string;
  }) => void;
  setGame: (game: Game) => void;
  upsertPlayer: (player: Player) => void;
  upsertProperty: (property: Property) => void;
  pushEvent: (event: GameEvent) => void;
  pushMessage: (message: ChatMessage) => void;
  setSelectedTile: (tileIndex: number | null) => void;
  setLastRoll: (roll: RollResult | null) => void;
  setBusyAction: (action: string | null) => void;
  setToast: (
    toast: { type: "info" | "error" | "success"; text: string } | null
  ) => void;
  reset: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  game: null,
  players: [],
  properties: [],
  events: [],
  messages: [],
  currentUserId: null,
  selectedTile: null,
  lastRoll: null,
  busyAction: null,
  toast: null,

  setSnapshot: ({ game, players, properties, events, messages, currentUserId }) =>
    set({
      game,
      players: [...players].sort((a, b) => a.turn_order - b.turn_order),
      properties,
      events,
      messages,
      currentUserId,
    }),

  setGame: (game) => set({ game }),

  upsertPlayer: (player) =>
    set((state) => {
      const exists = state.players.some((p) => p.id === player.id);
      const next = exists
        ? state.players.map((p) => (p.id === player.id ? player : p))
        : [...state.players, player];
      return {
        players: next.sort((a, b) => a.turn_order - b.turn_order),
      };
    }),

  upsertProperty: (property) =>
    set((state) => {
      const exists = state.properties.some((p) => p.id === property.id);
      return {
        properties: exists
          ? state.properties.map((p) => (p.id === property.id ? property : p))
          : [...state.properties, property],
      };
    }),

  pushEvent: (event) =>
    set((state) => {
      if (state.events.some((e) => e.id === event.id)) return state;
      return { events: [event, ...state.events].slice(0, 60) };
    }),

  pushMessage: (message) =>
    set((state) => {
      if (state.messages.some((m) => m.id === message.id)) return state;
      return { messages: [...state.messages, message].slice(-100) };
    }),

  setSelectedTile: (selectedTile) => set({ selectedTile }),
  setLastRoll: (lastRoll) => set({ lastRoll }),
  setBusyAction: (busyAction) => set({ busyAction }),
  setToast: (toast) => set({ toast }),

  reset: () =>
    set({
      game: null,
      players: [],
      properties: [],
      events: [],
      messages: [],
      selectedTile: null,
      lastRoll: null,
      busyAction: null,
      toast: null,
    }),
}));
