import { create } from "zustand";
import type {
  Auction,
  ChatMessage,
  Company,
  Contract,
  CourtCase,
  Election,
  Evidence,
  Game,
  GameEvent,
  Loan,
  Player,
  Property,
  Proposal,
  RollResult,
  Shareholding,
  TaxLaws,
  Tender,
} from "@/lib/game/types";

interface GameState {
  game: Game | null;
  players: Player[];
  properties: Property[];
  events: GameEvent[];
  messages: ChatMessage[];
  auctions: Auction[];
  loans: Loan[];
  contracts: Contract[];
  elections: Election[];
  laws: TaxLaws | null;
  tenders: Tender[];
  proposals: Proposal[];
  evidence: Evidence[];
  cases: CourtCase[];
  companies: Company[];
  shareholdings: Shareholding[];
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
    auctions: Auction[];
    loans: Loan[];
    contracts: Contract[];
    elections: Election[];
    laws: TaxLaws | null;
    tenders: Tender[];
    proposals: Proposal[];
    evidence: Evidence[];
    cases: CourtCase[];
    companies: Company[];
    shareholdings: Shareholding[];
    currentUserId: string;
  }) => void;
  setGame: (game: Game) => void;
  upsertPlayer: (player: Player) => void;
  upsertProperty: (property: Property) => void;
  upsertAuction: (auction: Auction) => void;
  upsertLoan: (loan: Loan) => void;
  upsertContract: (contract: Contract) => void;
  upsertElection: (election: Election) => void;
  setLaws: (laws: TaxLaws) => void;
  upsertTender: (tender: Tender) => void;
  upsertProposal: (proposal: Proposal) => void;
  upsertEvidence: (ev: Evidence) => void;
  upsertCase: (c: CourtCase) => void;
  upsertCompany: (c: Company) => void;
  upsertShareholding: (s: Shareholding) => void;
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
  auctions: [],
  loans: [],
  contracts: [],
  elections: [],
  laws: null,
  tenders: [],
  proposals: [],
  evidence: [],
  cases: [],
  companies: [],
  shareholdings: [],
  currentUserId: null,
  selectedTile: null,
  lastRoll: null,
  busyAction: null,
  toast: null,

  setSnapshot: ({
    game,
    players,
    properties,
    events,
    messages,
    auctions,
    loans,
    contracts,
    elections,
    laws,
    tenders,
    proposals,
    evidence,
    cases,
    companies,
    shareholdings,
    currentUserId,
  }) =>
    set({
      game,
      players: [...players].sort((a, b) => a.turn_order - b.turn_order),
      properties,
      events,
      messages,
      auctions,
      loans,
      contracts,
      elections,
      laws,
      tenders,
      proposals,
      evidence,
      cases,
      companies,
      shareholdings,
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

  upsertAuction: (auction) =>
    set((state) => {
      const exists = state.auctions.some((a) => a.id === auction.id);
      return {
        auctions: exists
          ? state.auctions.map((a) => (a.id === auction.id ? auction : a))
          : [auction, ...state.auctions],
      };
    }),

  upsertLoan: (loan) =>
    set((state) => {
      const exists = state.loans.some((l) => l.id === loan.id);
      return {
        loans: exists
          ? state.loans.map((l) => (l.id === loan.id ? loan : l))
          : [loan, ...state.loans],
      };
    }),

  upsertContract: (contract) =>
    set((state) => {
      const exists = state.contracts.some((c) => c.id === contract.id);
      return {
        contracts: exists
          ? state.contracts.map((c) => (c.id === contract.id ? contract : c))
          : [contract, ...state.contracts],
      };
    }),

  upsertElection: (election) =>
    set((state) => {
      const exists = state.elections.some((e) => e.id === election.id);
      return {
        elections: exists
          ? state.elections.map((e) => (e.id === election.id ? election : e))
          : [election, ...state.elections],
      };
    }),

  setLaws: (laws) => set({ laws }),

  upsertTender: (tender) =>
    set((state) => {
      const exists = state.tenders.some((t) => t.id === tender.id);
      return {
        tenders: exists
          ? state.tenders.map((t) => (t.id === tender.id ? tender : t))
          : [tender, ...state.tenders],
      };
    }),

  upsertProposal: (proposal) =>
    set((state) => {
      const exists = state.proposals.some((p) => p.id === proposal.id);
      return {
        proposals: exists
          ? state.proposals.map((p) => (p.id === proposal.id ? proposal : p))
          : [proposal, ...state.proposals],
      };
    }),

  upsertEvidence: (ev) =>
    set((state) => {
      const exists = state.evidence.some((e) => e.id === ev.id);
      return {
        evidence: exists
          ? state.evidence.map((e) => (e.id === ev.id ? ev : e))
          : [ev, ...state.evidence],
      };
    }),

  upsertCase: (c) =>
    set((state) => {
      const exists = state.cases.some((x) => x.id === c.id);
      return {
        cases: exists
          ? state.cases.map((x) => (x.id === c.id ? c : x))
          : [c, ...state.cases],
      };
    }),

  upsertCompany: (c) =>
    set((state) => {
      const exists = state.companies.some((x) => x.id === c.id);
      return {
        companies: exists
          ? state.companies.map((x) => (x.id === c.id ? c : x))
          : [c, ...state.companies],
      };
    }),

  upsertShareholding: (s) =>
    set((state) => {
      const exists = state.shareholdings.some((x) => x.id === s.id);
      return {
        shareholdings: exists
          ? state.shareholdings.map((x) => (x.id === s.id ? s : x))
          : [...state.shareholdings, s],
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
      auctions: [],
      loans: [],
      contracts: [],
      selectedTile: null,
      lastRoll: null,
      busyAction: null,
      toast: null,
    }),
}));
