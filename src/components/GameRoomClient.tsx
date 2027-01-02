"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getErrorMessage } from "@/lib/game/errors";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useGameStore } from "@/store/gameStore";
import {
  BOARD_TILES,
  DISTRICTS,
  LEVEL_EMOJIS,
  LEVEL_NAMES,
  PLAYER_EMOJIS,
  computeLegacy,
  computeNetWorth,
  formatMoney,
  getMaintenanceCost,
  getTileGuide,
  getUpgradeCost,
} from "@/lib/game/board";
import {
  getSavedSoundEnabled,
  playSound,
  setSoundEnabled,
} from "@/lib/game/sound";
import type {
  Auction,
  ChatMessage,
  Company,
  Contract,
  CourtCase,
  Election,
  Evidence,
  FriendItem,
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
  WhileAwaySummary,
} from "@/lib/game/types";
import Board2D from "@/components/Board2D";
import RulesModal from "@/components/RulesModal";
import PlayerProfileModal from "@/components/PlayerProfileModal";
import PwaInstallPrompt from "@/components/PwaInstallPrompt";
import MarketPanel from "@/components/MarketPanel";
import PoliticsPanel from "@/components/PoliticsPanel";
import CrimeCourtPanel from "@/components/CrimeCourtPanel";
import WhileAwayModal from "@/components/WhileAwayModal";
import {
  ArrowLeft,
  Bell,
  BellOff,
  BookOpen,
  Bot,
  Building2,
  Check,
  Coins,
  Copy,
  Crown,
  Gavel,
  Hammer,
  Landmark,
  Lightbulb,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Newspaper,
  Play,
  RotateCcw,
  RotateCw,
  Scale,
  Send,
  Shield,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
  Vote,
  Wrench,
  X,
  Zap,
} from "lucide-react";

interface GameRoomClientProps {
  initialGame: Game;
  initialPlayers: Player[];
  initialProperties: Property[];
  initialEvents: GameEvent[];
  initialMessages: ChatMessage[];
  initialAuctions: Auction[];
  initialLoans: Loan[];
  initialContracts: Contract[];
  initialElections: Election[];
  initialLaws: TaxLaws | null;
  initialTenders: Tender[];
  initialProposals: Proposal[];
  initialEvidence: Evidence[];
  initialCases: CourtCase[];
  initialCompanies: Company[];
  initialShareholdings: Shareholding[];
  currentUserId: string;
}

type TabId =
  | "board"
  | "market"
  | "politics"
  | "crime"
  | "properties"
  | "ranking"
  | "news"
  | "chat";

export default function GameRoomClient({
  initialGame,
  initialPlayers,
  initialProperties,
  initialEvents,
  initialMessages,
  initialAuctions,
  initialLoans,
  initialContracts,
  initialElections,
  initialLaws,
  initialTenders,
  initialProposals,
  initialEvidence,
  initialCases,
  initialCompanies,
  initialShareholdings,
  currentUserId,
}: GameRoomClientProps) {
  const {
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
    selectedTile,
    lastRoll,
    busyAction,
    toast,
    setSnapshot,
    setGame,
    upsertPlayer,
    upsertProperty,
    upsertAuction,
    upsertLoan,
    upsertContract,
    upsertElection,
    setLaws,
    upsertTender,
    upsertProposal,
    upsertEvidence,
    upsertCase,
    upsertCompany,
    upsertShareholding,
    pushEvent,
    pushMessage,
    setSelectedTile,
    setLastRoll,
    setBusyAction,
    setToast,
  } = useGameStore();

  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>("board");
  const [sideTab, setSideTab] = useState<
    | "guide"
    | "market"
    | "politics"
    | "crime"
    | "ranking"
    | "properties"
    | "news"
    | "chat"
  >("guide");
  const [chatInput, setChatInput] = useState("");
  const [chatRecipientId, setChatRecipientId] = useState<string>("");
  const [chatOpen, setChatOpen] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [lastReadMsgCount, setLastReadMsgCount] = useState(initialMessages.length);
  const [newsHeadline, setNewsHeadline] = useState("");
  const [newsBody, setNewsBody] = useState("");
  const [newsTargetId, setNewsTargetId] = useState("");
  const [newsIsFake, setNewsIsFake] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [emojiModalOpen, setEmojiModalOpen] = useState(false);
  const [myFriends, setMyFriends] = useState<FriendItem[]>([]);
  const [invitedFriendIds, setInvitedFriendIds] = useState<string[]>([]);
  const [offerPriceInput, setOfferPriceInput] = useState<string>("");
  const [npcCounter, setNpcCounter] = useState<{
    tileIndex: number;
    tileName: string;
    ownerName: string;
    counterPrice: number;
  } | null>(null);
  const [activeStatInfo, setActiveStatInfo] = useState<
    "treasury" | "balance" | "dirty" | "reputation" | "influence" | "legacy" | null
  >(null);
  const [hideRotateHint, setHideRotateHint] = useState(false);
  const [whileAway, setWhileAway] = useState<WhileAwaySummary | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [showLiveAlerts, setShowLiveAlerts] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [autoRoll, setAutoRoll] = useState(false);
  const [liveAlerts, setLiveAlerts] = useState<
    { id: string; title: string; body: string; kind: string }[]
  >([]);
  const myPlayerIdRef = useRef<string | null>(null);
  const notificationsEnabledRef = useRef(false);
  const showLiveAlertsRef = useRef(true);
  const playersRef = useRef<Player[]>(initialPlayers);
  const lastTurnIdRef = useRef<string | null>(
    initialGame.current_turn_player_id ?? null
  );

  // Restaura preferência de notificações e som
  useEffect(() => {
    setSoundOn(getSavedSoundEnabled());
    const supabase = createClient();
    supabase.rpc("list_friends").then(({ data }) => {
      if (data) {
        setMyFriends(
          (data as FriendItem[]).filter((f) => f.status === "accepted")
        );
      }
    });
    if (typeof window === "undefined") return;
    const savedAlerts = window.localStorage.getItem("rl_live_alerts");
    if (savedAlerts === "off") {
      setShowLiveAlerts(false);
      showLiveAlertsRef.current = false;
    }
    if (!("Notification" in window)) return;
    const saved = window.localStorage.getItem("rl_notifications");
    if (Notification.permission === "granted" && saved !== "off") {
      setNotificationsEnabled(true);
      notificationsEnabledRef.current = true;
    }
  }, []);

  function handleToggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playSound("notify");
  }

  async function handleToggleOrientation() {
    if (typeof window === "undefined") return;
    const isCurrentlyLandscape = window.innerWidth > window.innerHeight;
    const target = isCurrentlyLandscape ? "portrait" : "landscape";
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | undefined;

    if (orientation?.lock) {
      try {
        await orientation.lock(target);
        showToast(
          "info",
          target === "landscape"
            ? "Tela girada para deitado (paisagem)."
            : "Tela girada para em pé (retrato)."
        );
        return;
      } catch {
        // Alguns navegadores exigem rotação física ou tela cheia
      }
    }

    showToast(
      "info",
      "Rotação livre ativada — basta girar o celular (verifique se a rotação automática do aparelho está ligada)."
    );
  }

  function pushLiveAlert(
    id: string,
    title: string,
    body: string,
    kind: string
  ) {
    if (!showLiveAlertsRef.current) return;

    setLiveAlerts((prev) => {
      if (prev.some((a) => a.id === id)) return prev;
      return [{ id, title, body, kind }, ...prev].slice(0, 2);
    });
    playSound(
      kind === "auction" || kind === "court" || kind === "city_event"
        ? "gavel"
        : "notify"
    );
    setTimeout(() => {
      setLiveAlerts((prev) => prev.filter((a) => a.id !== id));
    }, 4500);

    // Notificação nativa do celular/navegador (PWA) quando ativada
    if (
      notificationsEnabledRef.current &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.ready
          .then((reg) =>
            reg.showNotification(title, {
              body,
              icon: "/icon-192.png",
              badge: "/icon-192.png",
              tag: id,
            })
          )
          .catch(() => {
            try {
              new Notification(title, { body, icon: "/icon-192.png", tag: id });
            } catch {
              // Ignora se bloqueado pelo sistema
            }
          });
      } else {
        try {
          new Notification(title, { body, icon: "/icon-192.png", tag: id });
        } catch {
          // Ignora
        }
      }
    }
  }

  async function handleToggleNotifications() {
    if (showLiveAlerts) {
      setShowLiveAlerts(false);
      showLiveAlertsRef.current = false;
      setLiveAlerts([]);
      setNotificationsEnabled(false);
      notificationsEnabledRef.current = false;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("rl_live_alerts", "off");
        window.localStorage.setItem("rl_notifications", "off");
      }
      showToast("info", "Notificações de ações ocultadas.");
      return;
    }

    setShowLiveAlerts(true);
    showLiveAlertsRef.current = true;
    if (typeof window !== "undefined") {
      window.localStorage.setItem("rl_live_alerts", "on");
    }

    if (typeof window !== "undefined" && "Notification" in window) {
      const perm =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (perm === "granted") {
        setNotificationsEnabled(true);
        notificationsEnabledRef.current = true;
        window.localStorage.setItem("rl_notifications", "on");
      }
    }

    showToast("success", "Notificações de ações reativadas!");
  }

  useEffect(() => {
    setSnapshot({
      game: initialGame,
      players: initialPlayers,
      properties: initialProperties,
      events: initialEvents,
      messages: initialMessages,
      auctions: initialAuctions,
      loans: initialLoans,
      contracts: initialContracts,
      elections: initialElections,
      laws: initialLaws,
      tenders: initialTenders,
      proposals: initialProposals,
      evidence: initialEvidence,
      cases: initialCases,
      companies: initialCompanies,
      shareholdings: initialShareholdings,
      currentUserId,
    });
  }, [
    initialGame,
    initialPlayers,
    initialProperties,
    initialEvents,
    initialMessages,
    initialAuctions,
    initialLoans,
    initialContracts,
    initialElections,
    initialLaws,
    initialTenders,
    initialProposals,
    initialEvidence,
    initialCases,
    initialCompanies,
    initialShareholdings,
    currentUserId,
    setSnapshot,
  ]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`game-room-${initialGame.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "games",
          filter: `id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            router.push("/lobby");
            return;
          }
          if (payload.new) {
            const updatedGame = payload.new as Game;
            setGame(updatedGame);
            const nextTurn = updatedGame.current_turn_player_id ?? null;
            if (
              nextTurn &&
              nextTurn !== lastTurnIdRef.current &&
              nextTurn === myPlayerIdRef.current &&
              playersRef.current.length > 1
            ) {
              pushLiveAlert(
                `turn-${Date.now()}`,
                "🎲 É a sua vez!",
                "Sua vez de rolar os dados no tabuleiro.",
                "turn"
              );
            }
            lastTurnIdRef.current = nextTurn;
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "players",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertPlayer(payload.new as Player);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "properties",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertProperty(payload.new as Property);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "events",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) {
            const ev = payload.new as GameEvent;
            pushEvent(ev);

            // Atualiza instantaneamente de quem é a vez e se está aguardando decisão usando metadata do evento
            const nextTurnFromEv =
              typeof ev.metadata?.next_turn_player_id === "string"
                ? ev.metadata.next_turn_player_id
                : null;
            const awaitingFromEv =
              typeof ev.metadata?.awaiting_turn_action === "boolean"
                ? ev.metadata.awaiting_turn_action
                : undefined;
            if (nextTurnFromEv || awaitingFromEv !== undefined) {
              const currentGame = useGameStore.getState().game;
              if (currentGame) {
                const updatedTurn =
                  nextTurnFromEv ?? currentGame.current_turn_player_id;
                const updatedAwaiting =
                  awaitingFromEv !== undefined
                    ? awaitingFromEv
                    : currentGame.awaiting_turn_action;
                if (
                  currentGame.current_turn_player_id !== updatedTurn ||
                  currentGame.awaiting_turn_action !== updatedAwaiting
                ) {
                  setGame({
                    ...currentGame,
                    current_turn_player_id: updatedTurn,
                    awaiting_turn_action: updatedAwaiting,
                  });
                }
              }
              if (
                nextTurnFromEv &&
                nextTurnFromEv !== lastTurnIdRef.current &&
                nextTurnFromEv === myPlayerIdRef.current &&
                !awaitingFromEv &&
                playersRef.current.length > 1
              ) {
                pushLiveAlert(
                  `turn-${ev.id}`,
                  "🎲 É a sua vez!",
                  "Sua vez de rolar os dados no tabuleiro.",
                  "turn"
                );
              }
              if (nextTurnFromEv) {
                lastTurnIdRef.current = nextTurnFromEv;
              }
            }

            if (
              !ev.actor_player_id ||
              ev.actor_player_id !== myPlayerIdRef.current
            ) {
              pushLiveAlert(ev.id, ev.title, ev.body, ev.kind);
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) {
            const msg = payload.new as ChatMessage;
            pushMessage(msg);
            if (msg.sender_player_id !== myPlayerIdRef.current) {
              const sender = playersRef.current.find(
                (p) => p.id === msg.sender_player_id
              );
              const prefix = msg.recipient_player_id ? "🔒 Privado de " : "💬 ";
              pushLiveAlert(
                `msg-${msg.id}`,
                `${prefix}${sender?.display_name ?? "Jogador"}`,
                msg.content,
                "chat"
              );
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "auctions",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertAuction(payload.new as Auction);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "loans",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertLoan(payload.new as Loan);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "contracts",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertContract(payload.new as Contract);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "elections",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertElection(payload.new as Election);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "laws",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) setLaws(payload.new as TaxLaws);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tenders",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertTender(payload.new as Tender);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "evidence",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertEvidence(payload.new as Evidence);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "cases",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertCase(payload.new as CourtCase);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "companies",
          filter: `game_id=eq.${initialGame.id}`,
        },
        (payload) => {
          if (payload.new) upsertCompany(payload.new as Company);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "shareholdings",
        },
        (payload) => {
          if (payload.new) upsertShareholding(payload.new as Shareholding);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [
    initialGame.id,
    setGame,
    upsertPlayer,
    upsertProperty,
    upsertAuction,
    upsertLoan,
    upsertContract,
    upsertElection,
    setLaws,
    upsertTender,
    upsertEvidence,
    upsertCase,
    upsertCompany,
    upsertShareholding,
    pushEvent,
    pushMessage,
  ]);

  // Sincronização de segurança quando o celular volta do segundo plano ou a cada 8s se estiver esperando a vez
  useEffect(() => {
    const supabase = createClient();
    async function syncTurnAndPlayers() {
      const [gRes, pRes] = await Promise.all([
        supabase
          .from("games")
          .select("*")
          .eq("id", initialGame.id)
          .maybeSingle(),
        supabase
          .from("players")
          .select("*")
          .eq("game_id", initialGame.id)
          .order("turn_order", { ascending: true }),
      ]);
      if (gRes.data) {
        const fresh = gRes.data as Game;
        setGame(fresh);
        const nextTurn = fresh.current_turn_player_id ?? null;
        if (
          nextTurn &&
          nextTurn !== lastTurnIdRef.current &&
          nextTurn === myPlayerIdRef.current &&
          playersRef.current.length > 1
        ) {
          pushLiveAlert(
            `turn-sync-${Date.now()}`,
            "🎲 É a sua vez!",
            "Sua vez de rolar os dados no tabuleiro.",
            "turn"
          );
        }
        lastTurnIdRef.current = nextTurn;
      }
      if (pRes.data) {
        for (const pl of pRes.data as Player[]) {
          upsertPlayer(pl);
        }
      }
    }

    function onVisibility() {
      if (document.visibilityState === "visible") {
        syncTurnAndPlayers();
      }
    }

    document.addEventListener("visibilitychange", onVisibility);
    const interval = setInterval(syncTurnAndPlayers, 8000);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(interval);
    };
  }, [initialGame.id, setGame, upsertPlayer]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast, setToast]);

  // Zera contador de não lidas enquanto o balão do chat estiver aberto
  useEffect(() => {
    if (chatOpen) {
      setLastReadMsgCount(messages.length);
    }
  }, [chatOpen, messages.length]);

  const unreadMessagesCount = chatOpen
    ? 0
    : Math.max(0, messages.length - lastReadMsgCount);

  // Busca resumo "Enquanto você estava fora" ao entrar numa sala ativa
  useEffect(() => {
    if (initialGame.status !== "active") return;
    let cancelled = false;
    const supabase = createClient();
    supabase
      .rpc("get_while_away_summary", { p_game_id: initialGame.id })
      .then(({ data }) => {
        if (cancelled || !data) return;
        const summary = data as WhileAwaySummary;
        if (
          summary.event_count > 0 ||
          summary.rent_earned > 0 ||
          summary.rent_paid > 0
        ) {
          setWhileAway(summary);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialGame.id, initialGame.status]);

  const activeGame = game ?? initialGame;
  const activePlayers = players.length > 0 ? players : initialPlayers;
  const activeProperties = properties;
  const me = useMemo(
    () => activePlayers.find((p) => p.user_id === currentUserId),
    [activePlayers, currentUserId]
  );

  useEffect(() => {
    myPlayerIdRef.current = me?.id ?? null;
    playersRef.current = activePlayers;
  }, [me?.id, activePlayers]);
  const isHost = activeGame.host_id === currentUserId;

  // Turno automático dos NPCs (Bots): quando for a vez de um NPC, executa a jogada em ritmo natural
  const botRunningRef = useRef(false);
  useEffect(() => {
    if (activeGame.status !== "active") return;
    const turnId = activeGame.current_turn_player_id;
    if (!turnId) return;
    const currentTurnPlayer = activePlayers.find((p) => p.id === turnId);
    if (!currentTurnPlayer?.is_bot) return;

    const delayMs = isHost ? 1350 : 2800;
    const timer = setTimeout(async () => {
      if (botRunningRef.current) return;
      botRunningRef.current = true;
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("play_bot_turn", {
          p_game_id: activeGame.id,
        });
        if (!error && data) {
          const res = data as {
            skipped?: boolean;
            next_turn_player_id?: string | null;
          };
          if (!res.skipped) {
            const [gRes, pRes, prRes] = await Promise.all([
              supabase
                .from("games")
                .select("*")
                .eq("id", activeGame.id)
                .maybeSingle(),
              supabase
                .from("players")
                .select("*")
                .eq("game_id", activeGame.id)
                .order("turn_order", { ascending: true }),
              supabase
                .from("properties")
                .select("*")
                .eq("game_id", activeGame.id),
            ]);
            if (gRes.data) {
              const freshGame = gRes.data as Game;
              setGame(freshGame);
              lastTurnIdRef.current = freshGame.current_turn_player_id ?? null;
            }
            if (pRes.data) {
              for (const pl of pRes.data as Player[]) upsertPlayer(pl);
            }
            if (prRes.data) {
              for (const prop of prRes.data as Property[]) upsertProperty(prop);
            }
          }
        }
      } finally {
        botRunningRef.current = false;
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    activeGame.id,
    activeGame.status,
    activeGame.current_turn_player_id,
    activePlayers,
    isHost,
    setGame,
    upsertPlayer,
    upsertProperty,
  ]);

  // Finalização automática de leilões assim que o tempo chega a 00:00 (inclusive quando um bot vence!)
  const settlingAuctionIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (activeGame.status !== "active") return;
    const openAuctions = auctions.filter((a) => !a.settled);
    if (openAuctions.length === 0) return;

    const nowMs = Date.now();
    const timers: ReturnType<typeof setTimeout>[] = [];

    for (const auc of openAuctions) {
      if (settlingAuctionIdsRef.current.has(auc.id)) continue;
      const msLeft = new Date(auc.ends_at).getTime() - nowMs;
      const waitMs = Math.max(500, msLeft + 600);

      const t = setTimeout(async () => {
        if (settlingAuctionIdsRef.current.has(auc.id)) return;
        settlingAuctionIdsRef.current.add(auc.id);
        try {
          const supabase = createClient();
          const { error } = await supabase.rpc("settle_auction", {
            p_auction: auc.id,
            p_force_early: false,
          });
          if (!error) {
            upsertAuction({ ...auc, settled: true });
            const [pRes, prRes] = await Promise.all([
              supabase
                .from("players")
                .select("*")
                .eq("game_id", activeGame.id)
                .order("turn_order", { ascending: true }),
              supabase
                .from("properties")
                .select("*")
                .eq("game_id", activeGame.id),
            ]);
            if (pRes.data) {
              for (const pl of pRes.data as Player[]) upsertPlayer(pl);
            }
            if (prRes.data) {
              for (const prop of prRes.data as Property[]) upsertProperty(prop);
            }
          }
        } finally {
          settlingAuctionIdsRef.current.delete(auc.id);
        }
      }, waitMs);

      timers.push(t);
    }

    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [
    activeGame.id,
    activeGame.status,
    auctions,
    upsertAuction,
    upsertPlayer,
    upsertProperty,
  ]);

  // Jogar dado automaticamente (Auto-rolar) quando ativado pelo jogador
  useEffect(() => {
    if (!autoRoll || activeGame.status !== "active" || !me || busyAction !== null) {
      return;
    }
    const isMyTurnNow =
      !activeGame.current_turn_player_id ||
      activeGame.current_turn_player_id === me.id;
    if (!isMyTurnNow) return;

    if (me.in_jail_until && new Date(me.in_jail_until).getTime() > Date.now()) {
      setAutoRoll(false);
      showToast("info", "Auto-rolar pausado: você está na Cadeia!");
      return;
    }

    if (activeGame.awaiting_turn_action) {
      const t = setTimeout(() => {
        handleEndTurn();
      }, 1600);
      return () => clearTimeout(t);
    }

    if (!activeGame.live_mode && me.rolls_available <= 0) {
      setAutoRoll(false);
      showToast("info", "Auto-rolar pausado: sem dados disponíveis no modo Casual.");
      return;
    }

    const t = setTimeout(() => {
      handleRollDice();
    }, 900);
    return () => clearTimeout(t);
  }, [
    autoRoll,
    activeGame.status,
    activeGame.current_turn_player_id,
    activeGame.awaiting_turn_action,
    activeGame.live_mode,
    me,
    busyAction,
  ]);

  const ranking = useMemo(() => {
    return [...activePlayers]
      .map((pl) => ({
        player: pl,
        netWorth: computeNetWorth(pl, activeProperties),
        legacy: computeLegacy(pl, activeProperties),
        propCount: activeProperties.filter((p) => p.owner_id === pl.id).length,
      }))
      .sort((a, b) => {
        if (a.player.is_bankrupt !== b.player.is_bankrupt) {
          return a.player.is_bankrupt ? 1 : -1;
        }
        return b.legacy - a.legacy;
      });
  }, [activePlayers, activeProperties]);

  const myProperties = useMemo(
    () =>
      me
        ? activeProperties
            .filter((p) => p.owner_id === me.id)
            .sort((a, b) => a.tile_index - b.tile_index)
        : [],
    [activeProperties, me]
  );

  function showToast(type: "info" | "error" | "success", text: string) {
    setToast({ type, text });
  }

  function copyInviteCode() {
    navigator.clipboard.writeText(activeGame.invite_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  async function handleStartGame() {
    setBusyAction("start");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("start_game", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      setGame(data as Game);
      showToast("success", "Temporada iniciada! Boa sorte na República.");
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao iniciar.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFillBots() {
    setBusyAction("fill-bots");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("fill_with_bots", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      const { data: freshPlayers } = await supabase
        .from("players")
        .select("*")
        .eq("game_id", activeGame.id)
        .order("turn_order", { ascending: true });
      if (freshPlayers) {
        for (const pl of freshPlayers as Player[]) upsertPlayer(pl);
      }
      const res = data as { added?: number };
      showToast(
        "success",
        `${res.added ?? 0} NPC(s) adicionado(s) à sala!`
      );
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao adicionar NPCs.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRemoveBots() {
    setBusyAction("remove-bots");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("remove_bots", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      router.refresh();
      window.location.reload();
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao remover NPCs.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleInviteFriend(friendUserId: string, friendName: string) {
    setBusyAction(`invite-${friendUserId}`);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("invite_friend_to_game", {
        p_game_id: activeGame.id,
        p_friend_user_id: friendUserId,
      });
      if (error) throw error;
      setInvitedFriendIds((prev) =>
        prev.includes(friendUserId) ? prev : [...prev, friendUserId]
      );
      showToast("success", `Convite enviado para ${friendName}!`);
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao convidar amigo.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleChangeEmoji(emoji: string) {
    if (!me || me.avatar_emoji === emoji) return;
    setBusyAction(`emoji-${emoji}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("change_player_emoji", {
        p_game_id: activeGame.id,
        p_emoji: emoji,
      });
      if (error) throw error;
      upsertPlayer(data as Player);
      playSound("notify");
      showToast("success", `Peão atualizado para ${emoji}!`);
      setEmojiModalOpen(false);
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao trocar emoji.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleLiveMode() {
    setBusyAction("live");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("toggle_live_mode", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      setGame(data as Game);
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao alternar modo.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRollDice() {
    setBusyAction("roll");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("roll_dice", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      const result = data as RollResult;
      setLastRoll(result);
      setSelectedTile(result.new_position);
      if (result.next_turn_player_id || result.awaiting_turn_action !== undefined) {
        setGame({
          ...activeGame,
          current_turn_player_id:
            result.next_turn_player_id ?? activeGame.current_turn_player_id,
          awaiting_turn_action: Boolean(result.awaiting_turn_action),
        });
        if (result.next_turn_player_id) {
          lastTurnIdRef.current = result.next_turn_player_id;
        }
      }
      playSound("dice");
      if (result.rent_paid > 0 || result.tile_kind === "tax") {
        setTimeout(() => playSound("pay"), 320);
      } else if (result.passed_start) {
        setTimeout(() => playSound("coin"), 320);
      }
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao rolar dados.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleBuyProperty() {
    setBusyAction("buy");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("buy_property", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      upsertProperty(data as Property);
      playSound("coin");
      const { data: freshGame } = await supabase
        .from("games")
        .select("*")
        .eq("id", activeGame.id)
        .maybeSingle();
      if (freshGame) {
        setGame(freshGame as Game);
        lastTurnIdRef.current = (freshGame as Game).current_turn_player_id ?? null;
      }
      showToast("success", "Imóvel registrado no seu nome!");
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao comprar imóvel.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleBuyPropertyWithLoan() {
    setBusyAction("buy-loan");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("buy_property_with_loan", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      upsertProperty(data as Property);
      playSound("coin");
      const [gRes, lRes] = await Promise.all([
        supabase
          .from("games")
          .select("*")
          .eq("id", activeGame.id)
          .maybeSingle(),
        supabase.from("loans").select("*").eq("game_id", activeGame.id),
      ]);
      if (gRes.data) {
        setGame(gRes.data as Game);
        lastTurnIdRef.current = (gRes.data as Game).current_turn_player_id ?? null;
      }
      if (lRes.data) {
        for (const l of lRes.data as Loan[]) upsertLoan(l);
      }
      showToast(
        "success",
        "🏦 Empréstimo aprovado e imóvel comprado no seu nome!"
      );
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao financiar e comprar.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAuctionCurrentTile() {
    if (!me) return;
    setBusyAction("auction-current");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("create_auction", {
        p_game_id: activeGame.id,
        p_tile_index: me.position,
        p_kind: "english",
        p_duration_seconds: 180,
      });
      if (error) throw error;
      upsertAuction(data as Auction);
      playSound("gavel");
      const { data: freshGame } = await supabase
        .from("games")
        .select("*")
        .eq("id", activeGame.id)
        .maybeSingle();
      if (freshGame) {
        setGame(freshGame as Game);
        lastTurnIdRef.current = (freshGame as Game).current_turn_player_id ?? null;
      }
      setSideTab("market");
      setActiveTab("market");
      setMobilePanelOpen(true);
      showToast("success", "Terreno enviado para leilão! Todos podem dar lance.");
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao leiloar terreno.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleEndTurn() {
    setBusyAction("end-turn");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("end_turn", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      const res = data as {
        next_turn_player_id?: string | null;
        awaiting_turn_action?: boolean;
      };
      setGame({
        ...activeGame,
        current_turn_player_id:
          res.next_turn_player_id ?? activeGame.current_turn_player_id,
        awaiting_turn_action: false,
      });
      if (res.next_turn_player_id) {
        lastTurnIdRef.current = res.next_turn_player_id;
      }
      playSound("notify");
      showToast("info", "Vez passada para o próximo jogador.");
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao passar a vez.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUpgradeProperty(tileIndex: number) {
    setBusyAction(`upgrade-${tileIndex}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("upgrade_property", {
        p_game_id: activeGame.id,
        p_tile_index: tileIndex,
      });
      if (error) throw error;
      upsertProperty(data as Property);
      playSound("coin");
      showToast("success", "Construção concluída!");
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao construir.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMaintainProperty(tileIndex: number) {
    setBusyAction(`maintain-${tileIndex}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("maintain_property", {
        p_game_id: activeGame.id,
        p_tile_index: tileIndex,
      });
      if (error) throw error;
      upsertProperty(data as Property);
      showToast("success", "Conservação restaurada para 100%!");
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro na manutenção.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMakePropertyOffer(
    tileIndex: number,
    suggestedPrice: number,
    overridePrice?: number
  ) {
    const raw = overridePrice ?? Number(offerPriceInput);
    const amount = raw > 0 ? raw : suggestedPrice;
    setBusyAction(`offer-${tileIndex}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("make_property_offer", {
        p_game_id: activeGame.id,
        p_tile_index: tileIndex,
        p_price: amount,
      });
      if (error) throw error;
      const res = data as {
        instant?: boolean;
        accepted?: boolean;
        counter_price?: number;
        owner_name?: string;
        tile_name?: string;
        message?: string;
      };
      setOfferPriceInput("");
      if (res.accepted) {
        setNpcCounter(null);
        playSound("coin");
        const [pRes, prRes] = await Promise.all([
          supabase
            .from("players")
            .select("*")
            .eq("game_id", activeGame.id)
            .order("turn_order", { ascending: true }),
          supabase
            .from("properties")
            .select("*")
            .eq("game_id", activeGame.id),
        ]);
        if (pRes.data) {
          for (const pl of pRes.data as Player[]) upsertPlayer(pl);
        }
        if (prRes.data) {
          for (const pr of prRes.data as Property[]) upsertProperty(pr);
        }
        showToast("success", res.message ?? "Oferta aceita! Imóvel agora é seu.");
      } else {
        playSound("notify");
        if (res.counter_price && res.owner_name) {
          setNpcCounter({
            tileIndex,
            tileName: res.tile_name ?? BOARD_TILES[tileIndex]?.name ?? "Imóvel",
            ownerName: res.owner_name,
            counterPrice: res.counter_price,
          });
        }
        showToast(
          res.instant ? "info" : "success",
          res.message ?? "Oferta processada!"
        );
      }
    } catch (err) {
      showToast(
        "error",
        getErrorMessage(err, "Erro ao enviar oferta.")
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!me || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput("");

    const supabase = createClient();
    const { error } = await supabase.from("messages").insert({
      game_id: activeGame.id,
      sender_player_id: me.id,
      recipient_player_id: chatRecipientId || null,
      content: text,
    });
    if (error) {
      showToast("error", error.message);
      setChatInput(text);
    }
  }

  async function handleChooseProfession(
    prof: "comerciante" | "advogado" | "contador" | "construtor" | "influenciador"
  ) {
    setBusyAction("profession");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("choose_profession", {
        p_game_id: activeGame.id,
        p_profession: prof,
      });
      if (error) throw error;
      upsertPlayer(data as Player);
      showToast("success", `Profissão definida: ${prof}!`);
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro ao escolher profissão."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePublishNews(e: React.FormEvent) {
    e.preventDefault();
    if (!newsHeadline.trim()) return;
    setBusyAction("news");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("publish_news", {
        p_game_id: activeGame.id,
        p_headline: newsHeadline.trim(),
        p_body: newsBody.trim(),
        p_target_player_id: newsTargetId || null,
        p_is_fake: newsIsFake,
      });
      if (error) throw error;
      setNewsHeadline("");
      setNewsBody("");
      setNewsTargetId("");
      setNewsIsFake(false);
      showToast("success", "Matéria publicada no Jornal da República!");
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro ao publicar."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTriggerCityEvent() {
    setBusyAction("city-event");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trigger_city_event", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      const res = data as { title?: string };
      showToast("info", res.title ?? "Evento da Cidade disparado!");
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro no evento."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSetAttorney(attorneyId: string) {
    setBusyAction("attorney");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("set_attorney", {
        p_game_id: activeGame.id,
        p_attorney_player_id: attorneyId || null,
      });
      if (error) throw error;
      upsertPlayer(data as Player);
      showToast(
        "success",
        attorneyId ? "Procurador nomeado!" : "Procuração revogada."
      );
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro ao definir procurador."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunEconomyTick() {
    setBusyAction("economy");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trigger_economy_tick", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      const res = data as { inflation_rate?: number; collected?: number };
      showToast(
        "success",
        `Boletim publicado! Inflação ${Number(res.inflation_rate ?? 1).toFixed(2)}x • Arrecadado ${formatMoney(res.collected ?? 0)}.`
      );
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro no boletim."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRestartSeason() {
    if (
      !window.confirm(
        "Tem certeza que deseja reiniciar a temporada? Todos voltam para R$ 15.000 e os imóveis serão zerados."
      )
    ) {
      return;
    }
    setBusyAction("restart");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("restart_season", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      setGame(data as Game);
      window.location.reload();
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro ao reiniciar."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFinishSeasonEarly() {
    if (
      !window.confirm(
        "Encerrar esta temporada agora e coroar o líder do Ranking de Legado?"
      )
    ) {
      return;
    }
    setBusyAction("finish");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("finish_season_early", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      setGame(data as Game);
      playSound("gavel");
      showToast("success", "🏆 Temporada encerrada! Confira o Pódio Final.");
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro ao encerrar temporada."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteRoom() {
    if (
      !window.confirm(
        `Fechar e apagar permanentemente a sala "${activeGame.name}"? Todos os jogadores serão removidos.`
      )
    ) {
      return;
    }
    setBusyAction("delete-room");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("delete_game", {
        p_game_id: activeGame.id,
      });
      if (error) throw error;
      router.push("/lobby");
      router.refresh();
    } catch (err) {
      showToast("error", getErrorMessage(err, "Erro ao apagar sala."));
    } finally {
      setBusyAction(null);
    }
  }

  // Tela de Pódio quando a temporada termina
  if (activeGame.status === "finished") {
    const champion = ranking[0];
    return (
      <div className="min-h-dvh text-slate-100 p-4 flex flex-col items-center justify-center">
        <div className="w-full max-w-lg rounded-3xl border border-amber-400/30 bg-slate-900/85 backdrop-blur-xl p-6 space-y-6 shadow-2xl text-center">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-300 uppercase">
              🏆 Fim da Temporada
            </span>
            <h1 className="text-2xl font-black text-white">
              {champion
                ? `${champion.player.avatar_emoji} ${champion.player.display_name} venceu!`
                : "Temporada encerrada!"}
            </h1>
            {champion && (
              <p className="text-xs text-amber-200">
                Legado final: <strong>{champion.legacy}</strong> pontos (
                {formatMoney(champion.netWorth)} em patrimônio)
              </p>
            )}
          </div>

          <div className="space-y-2 text-left">
            {ranking.map((entry, idx) => (
              <div
                key={entry.player.id}
                className="rounded-2xl border border-white/10 bg-slate-950/70 px-3.5 py-2.5 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-black text-amber-300 w-5">
                    #{idx + 1}
                  </span>
                  <span className="text-sm font-bold text-white">
                    {entry.player.avatar_emoji} {entry.player.display_name}
                  </span>
                </div>
                <span className="font-mono text-sm font-black text-amber-300">
                  {entry.legacy} pts
                </span>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Link
              href="/lobby"
              className="flex-1 rounded-xl border border-white/10 bg-slate-800 hover:bg-slate-700 py-3 text-xs font-bold text-white transition"
            >
              Voltar ao Lobby
            </Link>
            {isHost && (
              <button
                type="button"
                onClick={handleRestartSeason}
                disabled={busyAction !== null}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 text-xs font-extrabold text-white cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Nova Temporada
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Tela de Lobby de Espera antes de iniciar a temporada
  if (activeGame.status === "lobby") {
    return (
      <div className="min-h-screen text-slate-100 p-4 flex flex-col items-center justify-center">
        <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-slate-900/80 backdrop-blur-xl p-6 space-y-6 shadow-2xl">
          <div className="flex items-center justify-between">
            <Link
              href="/lobby"
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition"
            >
              <ArrowLeft className="h-4 w-4" /> Voltar
            </Link>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
              >
                <BookOpen className="h-3 w-3" /> Regras
              </button>
              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/25 px-3 py-1 text-[11px] font-bold text-emerald-300">
                {activeGame.is_public ? "🌐 Pública" : "🔒 Privada"}
              </span>
            </div>
          </div>

          <div className="text-center space-y-2">
            <h1 className="text-2xl font-black text-white">
              {activeGame.name}
            </h1>
            <p className="text-xs text-slate-400">
              Envie este código para até {activeGame.max_players} amigos
              entrarem:
            </p>
            <button
              type="button"
              onClick={copyInviteCode}
              className="inline-flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-6 py-3 font-mono text-2xl font-extrabold tracking-[0.28em] text-amber-300 hover:bg-amber-500/20 transition cursor-pointer shadow-lg shadow-amber-500/10"
            >
              {activeGame.invite_code}
              {copiedCode ? (
                <Check className="h-5 w-5 text-emerald-400" />
              ) : (
                <Copy className="h-5 w-5" />
              )}
            </button>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Jogadores na sala ({activePlayers.length}/{activeGame.max_players})
            </h2>
            <div className="space-y-2">
              {activePlayers.map((pl) => (
                <div
                  key={pl.id}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-950/70 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-full text-base shadow"
                      style={{ backgroundColor: pl.avatar_color }}
                    >
                      {pl.avatar_emoji}
                    </span>
                    <span className="text-sm font-bold text-white">
                      {pl.display_name}
                    </span>
                    {pl.is_bot && (
                      <span className="rounded-full bg-violet-500/20 border border-violet-400/35 px-2 py-0.5 text-[10px] font-extrabold text-violet-200">
                        NPC
                      </span>
                    )}
                  </div>
                  {pl.user_id === activeGame.host_id && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                      <Crown className="h-3 w-3" /> Anfitrião
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Escolha seu emoji (peão no tabuleiro)
            </h2>
            <div className="grid grid-cols-6 gap-2">
              {PLAYER_EMOJIS.map((em) => {
                const usedBy = activePlayers.find(
                  (p) => p.avatar_emoji === em && p.id !== me?.id
                );
                const isMine = me?.avatar_emoji === em;
                return (
                  <button
                    key={em}
                    type="button"
                    disabled={Boolean(usedBy) || busyAction !== null}
                    onClick={() => handleChangeEmoji(em)}
                    title={
                      usedBy
                        ? `Bloqueado — em uso por ${usedBy.display_name}`
                        : isMine
                        ? "Seu emoji atual"
                        : `Escolher ${em}`
                    }
                    className={`relative flex h-11 items-center justify-center rounded-xl border text-xl transition ${
                      isMine
                        ? "border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-400/50 scale-105 cursor-default"
                        : usedBy
                        ? "border-white/5 bg-slate-950/40 opacity-35 grayscale cursor-not-allowed"
                        : "border-white/10 bg-slate-950/80 hover:border-amber-400/50 hover:bg-slate-800 cursor-pointer"
                    }`}
                  >
                    <span>{em}</span>
                    {usedBy && (
                      <Lock className="absolute bottom-1 right-1 h-2.5 w-2.5 text-slate-300" />
                    )}
                    {isMine && (
                      <Check className="absolute bottom-1 right-1 h-2.5 w-2.5 text-emerald-300" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {myFriends.length > 0 && activePlayers.length < activeGame.max_players && (
            <div className="space-y-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                👥 Convidar amigos
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {myFriends
                  .filter(
                    (fr) =>
                      !activePlayers.some((p) => p.user_id === fr.friend_user_id)
                  )
                  .map((fr) => {
                    const sent = invitedFriendIds.includes(fr.friend_user_id);
                    return (
                      <button
                        key={fr.friendship_id}
                        type="button"
                        disabled={sent || busyAction !== null}
                        onClick={() =>
                          handleInviteFriend(fr.friend_user_id, fr.display_name)
                        }
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                          sent
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 opacity-80"
                            : "border-white/10 bg-slate-950/80 text-white hover:border-emerald-400/50 hover:bg-slate-800"
                        }`}
                      >
                        {sent ? "✓ Convidado:" : "+ Convidar"}{" "}
                        <span>{fr.display_name}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5 flex items-start gap-2.5 text-xs text-slate-300">
            <Lightbulb className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              Dica: você pode iniciar mesmo sozinho para testar o tabuleiro, e
              amigos ainda conseguem entrar depois usando o código{" "}
              <strong className="font-mono text-white">
                {activeGame.invite_code}
              </strong>
              .
            </span>
          </div>

          {isHost ? (
            <div className="space-y-2">
              {activePlayers.length < activeGame.max_players && (
                <button
                  type="button"
                  onClick={handleFillBots}
                  disabled={busyAction !== null}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 hover:bg-violet-500/25 disabled:opacity-50 py-2.5 text-xs font-extrabold text-violet-200 transition cursor-pointer"
                >
                  {busyAction === "fill-bots" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Bot className="h-4 w-4" />
                  )}
                  🤖 Preencher {activeGame.max_players - activePlayers.length}{" "}
                  slot(s) com NPCs
                </button>
              )}
              {activePlayers.some((p) => p.is_bot) && (
                <button
                  type="button"
                  onClick={handleRemoveBots}
                  disabled={busyAction !== null}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-800/80 hover:bg-slate-800 disabled:opacity-50 py-2 text-[11px] font-bold text-slate-300 transition cursor-pointer"
                >
                  Remover NPCs
                </button>
              )}
              <button
                type="button"
                onClick={handleStartGame}
                disabled={busyAction !== null}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 active:translate-y-0.5 disabled:opacity-50 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-600/25 border-b-2 border-emerald-800 transition cursor-pointer"
              >
                {busyAction === "start" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                Iniciar Temporada ({activeGame.season_days} dias)
              </button>
              <button
                type="button"
                onClick={handleDeleteRoom}
                disabled={busyAction !== null}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 disabled:opacity-50 py-2.5 text-xs font-bold text-red-200 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Fechar e Apagar Sala
              </button>
            </div>
          ) : (
            <p className="text-center text-xs text-slate-400">
              Aguardando o anfitrião iniciar a partida...
            </p>
          )}
        </div>

        {emojiModalOpen && me && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setEmojiModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-white/10 bg-slate-900 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Escolha seu emoji no tabuleiro
                </h3>
                <p className="text-[11px] text-slate-400">
                  Emojis já usados por outros jogadores ficam bloqueados.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmojiModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {PLAYER_EMOJIS.map((em) => {
                const usedBy = activePlayers.find(
                  (p) => p.avatar_emoji === em && p.id !== me.id
                );
                const isMine = me.avatar_emoji === em;
                return (
                  <button
                    key={em}
                    type="button"
                    disabled={Boolean(usedBy) || busyAction !== null}
                    onClick={() => handleChangeEmoji(em)}
                    title={
                      usedBy
                        ? `Bloqueado — em uso por ${usedBy.display_name}`
                        : isMine
                        ? "Seu emoji atual"
                        : `Escolher ${em}`
                    }
                    className={`relative flex h-12 items-center justify-center rounded-xl border text-2xl transition ${
                      isMine
                        ? "border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-400/50 cursor-default"
                        : usedBy
                        ? "border-white/5 bg-slate-950/40 opacity-35 grayscale cursor-not-allowed"
                        : "border-white/10 bg-slate-950/80 hover:border-amber-400/50 hover:bg-slate-800 cursor-pointer"
                    }`}
                  >
                    <span>{em}</span>
                    {usedBy && (
                      <Lock className="absolute bottom-1 right-1 h-3 w-3 text-slate-300" />
                    )}
                    {isMine && (
                      <Check className="absolute bottom-1 right-1 h-3 w-3 text-emerald-300" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    );
  }

  const inspectedIndex = selectedTile ?? me?.position ?? 0;
  const inspectedTile = BOARD_TILES[inspectedIndex];
  const inspectedProp = activeProperties.find(
    (p) => p.tile_index === inspectedIndex
  );
  const inspectedOwner = inspectedProp?.owner_id
    ? activePlayers.find((p) => p.id === inspectedProp.owner_id)
    : undefined;
  const inspectedGuide = getTileGuide(
    inspectedTile,
    inspectedProp,
    inspectedOwner,
    me,
    activeProperties
  );
  const isInspectingCurrentPos = me?.position === inspectedIndex;
  const myLegacy = me ? computeLegacy(me, activeProperties) : 0;

  return (
    <div className="min-h-dvh text-slate-100 pb-20 landscape:pb-2 lg:pb-8">
      {/* Header responsivo ultra-compacto com suporte a Notch e Dynamic Island */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070b14]/90 backdrop-blur-xl pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <div className="mx-auto max-w-7xl px-3 sm:px-4 py-1.5 sm:py-2 flex flex-wrap md:flex-nowrap landscape:flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
          {/* Esquerda: Voltar + Nome da sala + Código + Cofre */}
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/lobby"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-900/90 text-slate-400 hover:text-white hover:border-white/20 transition"
              title="Voltar ao Lobby"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm font-black tracking-tight text-white truncate">
                {activeGame.name}
              </h1>
              <button
                type="button"
                onClick={copyInviteCode}
                title="Copiar código da sala"
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                {activeGame.invite_code}
                {copiedCode ? (
                  <Check className="h-2.5 w-2.5 text-emerald-400" />
                ) : (
                  <Copy className="h-2.5 w-2.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveStatInfo((prev) =>
                    prev === "treasury" ? null : "treasury"
                  )
                }
                onMouseEnter={() => setActiveStatInfo("treasury")}
                onMouseLeave={() => setActiveStatInfo(null)}
                className="hidden xl:inline-flex items-center gap-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 hover:border-emerald-400/50 transition cursor-pointer shrink-0"
              >
                <Landmark className="h-3 w-3" />
                {formatMoney(activeGame.treasury)}
              </button>
            </div>
          </div>

          {/* Centro: Status do jogador (na mesma linha no desktop e no celular deitado) */}
          {me && (
            <div className="order-3 md:order-2 landscape:order-2 w-full md:w-auto landscape:w-auto flex items-center justify-between md:justify-center landscape:justify-center gap-1.5 pt-1.5 md:pt-0 landscape:pt-0 border-t border-white/5 md:border-t-0 landscape:border-t-0 overflow-x-auto text-xs">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setEmojiModalOpen(true)}
                  title="Trocar meu emoji (peão no tabuleiro)"
                  style={{ backgroundColor: me.avatar_color }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/70 text-xs shadow hover:scale-110 transition cursor-pointer"
                >
                  {me.avatar_emoji}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveStatInfo((prev) =>
                      prev === "balance" ? null : "balance"
                    )
                  }
                  onMouseEnter={() => setActiveStatInfo("balance")}
                  onMouseLeave={() => setActiveStatInfo(null)}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 hover:border-emerald-400/60 px-2.5 py-0.5 font-extrabold text-emerald-300 transition cursor-pointer"
                >
                  <Coins className="h-3 w-3" />
                  {formatMoney(me.balance)}
                </button>
                {me.dirty_money > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveStatInfo((prev) =>
                        prev === "dirty" ? null : "dirty"
                      )
                    }
                    onMouseEnter={() => setActiveStatInfo("dirty")}
                    onMouseLeave={() => setActiveStatInfo(null)}
                    className="rounded-full border border-red-500/30 bg-red-500/10 hover:border-red-400/60 px-2 py-0.5 text-[11px] text-red-300 font-bold transition cursor-pointer"
                  >
                    Sujo: {formatMoney(me.dirty_money)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setActiveStatInfo((prev) =>
                      prev === "treasury" ? null : "treasury"
                    )
                  }
                  onMouseEnter={() => setActiveStatInfo("treasury")}
                  onMouseLeave={() => setActiveStatInfo(null)}
                  className="inline-flex xl:hidden items-center gap-1 rounded-full bg-slate-900/90 border border-white/10 hover:border-emerald-400/50 px-2 py-0.5 text-[11px] text-emerald-300/90 transition cursor-pointer"
                >
                  <Landmark className="h-3 w-3" />
                  {formatMoney(activeGame.treasury)}
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 text-slate-200">
                <button
                  type="button"
                  onClick={() =>
                    setActiveStatInfo((prev) =>
                      prev === "reputation" ? null : "reputation"
                    )
                  }
                  onMouseEnter={() => setActiveStatInfo("reputation")}
                  onMouseLeave={() => setActiveStatInfo(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-900 border border-white/10 hover:border-sky-400/60 px-2 py-0.5 transition cursor-pointer"
                >
                  <Shield className="h-3 w-3 text-sky-400" />
                  <span className="font-bold">{me.reputation}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveStatInfo((prev) =>
                      prev === "influence" ? null : "influence"
                    )
                  }
                  onMouseEnter={() => setActiveStatInfo("influence")}
                  onMouseLeave={() => setActiveStatInfo(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-900 border border-white/10 hover:border-violet-400/60 px-2 py-0.5 transition cursor-pointer"
                >
                  <Sparkles className="h-3 w-3 text-violet-400" />
                  <span className="font-bold">{me.influence}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveStatInfo((prev) =>
                      prev === "legacy" ? null : "legacy"
                    )
                  }
                  onMouseEnter={() => setActiveStatInfo("legacy")}
                  onMouseLeave={() => setActiveStatInfo(null)}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 hover:border-amber-400/70 px-2.5 py-0.5 font-extrabold text-amber-300 transition cursor-pointer"
                >
                  <Trophy className="h-3 w-3" />
                  {myLegacy}
                </button>
              </div>
            </div>
          )}

          {/* Direita: Girar Tela (mobile) + Som + Notificações + Instalar App + Regras + Noite de Jogo */}
          <div className="order-2 md:order-3 landscape:order-3 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleOrientation}
              title="Alternar tela em pé / deitada"
              className="inline-flex lg:hidden items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:text-white px-2 py-1 text-[11px] font-bold transition cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleSound}
              title={soundOn ? "Som ligado (clique para silenciar)" : "Som desligado (clique para ativar)"}
              className={`inline-flex items-center justify-center rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                soundOn
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-slate-900 text-slate-400 hover:text-white"
              }`}
            >
              {soundOn ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleNotifications}
              title={
                showLiveAlerts
                  ? "Notificações visíveis (clique para ocultar/silenciar)"
                  : "Notificações ocultas (clique para mostrar)"
              }
              className={`inline-flex items-center justify-center rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                showLiveAlerts
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-slate-900 text-slate-400 hover:text-white"
              }`}
            >
              {showLiveAlerts ? (
                <Bell className="h-3.5 w-3.5" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
            </button>
            <PwaInstallPrompt />
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Regras</span>
            </button>

            {isHost && (
              <button
                type="button"
                onClick={handleToggleLiveMode}
                disabled={busyAction !== null}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  activeGame.live_mode
                    ? "border-amber-400/40 bg-amber-500/20 text-amber-200"
                    : "border-white/10 bg-slate-900 text-slate-300 hover:border-white/25"
                }`}
                title="Alternar Noite de Jogo (rolagens livres)"
              >
                <Zap className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {activeGame.live_mode ? "Noite de Jogo" : "Casual"}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Explicação flutuante dos indicadores do cabeçalho (hover no PC / clique no celular) */}
      {activeStatInfo && (
        <div className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 w-[min(360px,calc(100vw-1.5rem))] px-2">
          <div className="rounded-2xl border border-amber-400/35 bg-[#0b1326]/95 backdrop-blur-xl p-3.5 shadow-2xl shadow-black/80 flex items-start justify-between gap-2.5">
            <div className="space-y-1 text-xs">
              <p className="font-extrabold text-amber-300">
                {activeStatInfo === "treasury"
                  ? "🏛️ Cofre Público da Cidade"
                  : activeStatInfo === "balance"
                  ? "🪙 Dinheiro Limpo (Saldo)"
                  : activeStatInfo === "dirty"
                  ? "💸 Dinheiro Sujo"
                  : activeStatInfo === "reputation"
                  ? "🛡️ Reputação (0 a 100)"
                  : activeStatInfo === "influence"
                  ? "✨ Influência"
                  : "🏆 Legado (Pontuação de Vitória)"}
              </p>
              <p className="text-[11px] text-slate-200 leading-relaxed">
                {activeStatInfo === "treasury"
                  ? "Arrecadado pela cidade em impostos, taxas e fianças. O Prefeito usa o Cofre Público para pagar obras e licitações."
                  : activeStatInfo === "balance"
                  ? "Seu dinheiro oficial em caixa. Usado para comprar imóveis, evoluir construções, dar lances em leilões e pagar aluguéis."
                  : activeStatInfo === "dirty"
                  ? "Dinheiro obtido em esquemas ilegais. Precisa ser lavado na aba Crime antes de virar dinheiro limpo sem risco de prisão."
                  : activeStatInfo === "reputation"
                  ? "Sua imagem na cidade. Sobe ao quitar empréstimos e jogar limpo; cai se for condenado no Tribunal. Serve de desempate nas eleições e conta no Legado."
                  : activeStatInfo === "influence"
                  ? "Seu peso político e de mercado. Ganhe comprando imóveis (+2), evoluindo construções (+3) e ocupando cargos públicos. Soma no seu Legado!"
                  : "Pontuação final que decide o campeão da temporada! Soma seu Patrimônio (saldo + imóveis) + Reputação + Influência."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveStatInfo(null)}
              className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Toast flutuante */}
      {toast && (
        <div className="fixed top-16 left-1/2 z-50 -translate-x-1/2 px-4 w-full max-w-md">
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-bold shadow-2xl backdrop-blur-xl flex items-center justify-between gap-2 ${
              toast.type === "error"
                ? "border-red-500/40 bg-red-950/90 text-red-100"
                : toast.type === "success"
                ? "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"
                : "border-white/15 bg-slate-900/95 text-slate-100"
            }`}
          >
            <span>{toast.text}</span>
            <button onClick={() => setToast(null)} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Notificações ao vivo de ações (canto inferior esquerdo, sem cobrir header, abas ou chat) */}
      {showLiveAlerts && liveAlerts.length > 0 && (
        <div
          style={{ left: "max(0.75rem, env(safe-area-inset-left))" }}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] landscape:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] lg:bottom-4 z-40 w-[min(300px,calc(100vw-5.5rem))] space-y-1.5 pointer-events-none"
        >
          {liveAlerts.map((alert) => (
            <div
              key={alert.id}
              className="pointer-events-auto rounded-2xl border border-emerald-400/35 bg-[#0d1629]/95 backdrop-blur-xl px-3 py-2 shadow-2xl shadow-black/70 flex items-start justify-between gap-2"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-extrabold text-emerald-300 truncate">
                  🔔 {alert.title}
                </p>
                <p className="text-[10px] text-slate-200 leading-snug line-clamp-2">
                  {alert.body}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleNotifications}
                  title="Ocultar todas as notificações"
                  className="text-slate-400 hover:text-amber-300 cursor-pointer p-0.5"
                >
                  <BellOff className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLiveAlerts((prev) => prev.filter((a) => a.id !== alert.id))
                  }
                  title="Fechar"
                  className="text-slate-400 hover:text-white cursor-pointer p-0.5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dica sutil para girar o celular quando estiver em pé */}
      {!hideRotateHint && (
        <div className="sm:hidden portrait:flex hidden items-center justify-between gap-2 mx-3 mt-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
          <span>📱 Dica: gire o celular deitado para ver o tabuleiro e o painel lado a lado.</span>
          <button
            type="button"
            onClick={() => setHideRotateHint(true)}
            className="text-amber-300 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Conteúdo principal (respeitando Notch / Dynamic Island nas laterais e barra inferior no iPhone/Android) */}
      <main
        className={`mx-auto max-w-[1440px] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] lg:px-4 pt-1.5 lg:pt-2 grid gap-2 lg:gap-3 lg:grid-cols-[auto_1fr] items-start transition-all duration-300 ${
          mobilePanelOpen
            ? "landscape:max-lg:grid-cols-[auto_1fr_auto]"
            : "landscape:max-lg:grid-cols-[1fr_auto]"
        }`}
      >
        {/* Coluna Esquerda: Tabuleiro */}
        <section
          className={
            activeTab === "board"
              ? "block"
              : "hidden landscape:block lg:block"
          }
        >
          <Board2D
            players={activePlayers}
            properties={activeProperties}
            loans={loans}
            me={me}
            selectedTile={selectedTile}
            onSelectTile={(idx) => {
              setSelectedTile(idx);
              setSideTab("guide");
              setMobilePanelOpen(true);
            }}
            onRoll={handleRollDice}
            onBuyCurrent={handleBuyProperty}
            onBuyWithLoan={handleBuyPropertyWithLoan}
            onAuctionCurrent={handleAuctionCurrentTile}
            onEndTurn={handleEndTurn}
            autoRoll={autoRoll}
            onToggleAutoRoll={() => {
              setAutoRoll((prev) => {
                const next = !prev;
                showToast(
                  next ? "success" : "info",
                  next
                    ? "⚡ Auto-rolar ativado! Seus dados vão rolar automaticamente na sua vez."
                    : "Auto-rolar desativado."
                );
                return next;
              });
            }}
            onOpenRules={() => setRulesOpen(true)}
            lastRoll={lastRoll}
            busyAction={busyAction}
            liveMode={activeGame.live_mode}
            currentTurnPlayerId={activeGame.current_turn_player_id}
            awaitingTurnAction={Boolean(activeGame.awaiting_turn_action)}
            isHost={isHost}
            compactMobileLandscape={mobilePanelOpen}
          />

          {/* Guia Explicativo da Casa (apenas no celular em pé; no desktop e no celular deitado fica na coluna direita!) */}
          <div className="mt-3 mx-auto max-w-[660px] landscape:hidden lg:hidden rounded-2xl border border-white/10 bg-slate-900/85 backdrop-blur-xl p-3.5 sm:p-4 space-y-3 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-950 border border-white/10 text-2xl">
                  {inspectedTile.emoji}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        isInspectingCurrentPos
                          ? "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {isInspectingCurrentPos
                        ? "📍 Você está aqui"
                        : `🔍 Casa #${inspectedTile.index}`}
                    </span>
                    {inspectedTile.district && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{
                          backgroundColor:
                            DISTRICTS[inspectedTile.district].color,
                        }}
                      >
                        {DISTRICTS[inspectedTile.district].name}
                      </span>
                    )}
                  </div>
                  <h3 className="font-extrabold text-sm sm:text-base text-white truncate mt-0.5">
                    {inspectedTile.name}
                  </h3>
                  <p className="text-[11px] text-emerald-300/90 font-semibold">
                    {inspectedGuide.roleTitle}
                  </p>
                </div>
              </div>

              {!isInspectingCurrentPos && me && (
                <button
                  type="button"
                  onClick={() => setSelectedTile(me.position)}
                  className="shrink-0 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  Minha casa
                </button>
              )}
            </div>

            {/* Explicação clara para iniciantes */}
            <div className="grid gap-2 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-white/5 bg-slate-950/65 p-2.5 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  O que é esta casa?
                </p>
                <p className="text-slate-200 leading-relaxed">
                  {inspectedGuide.whatIsIt}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-2.5 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  O que fazer agora?
                </p>
                <p className="text-emerald-50/90 leading-relaxed">
                  {inspectedGuide.whatToDo}
                </p>
              </div>
            </div>

            {/* Dica estratégica */}
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-100/90">
              <Lightbulb className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
              <p className="leading-snug">
                <strong className="text-amber-300">Dica:</strong>{" "}
                {inspectedGuide.proTip}
              </p>
            </div>

            {/* Ações da propriedade (quando for imóvel) */}
            {inspectedTile.kind === "property" && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
                {inspectedOwner && inspectedProp ? (
                  <>
                    <div className="space-y-0.5">
                      <p className="text-slate-300">
                        Dono:{" "}
                        <strong style={{ color: inspectedOwner.avatar_color }}>
                          {inspectedOwner.avatar_emoji}{" "}
                          {inspectedOwner.display_name}
                        </strong>
                      </p>
                      <p className="text-slate-400">
                        Nível: {LEVEL_EMOJIS[inspectedProp.level]}{" "}
                        <strong className="text-slate-200">
                          {LEVEL_NAMES[inspectedProp.level]}
                        </strong>{" "}
                        • Conservação:{" "}
                        <span
                          className={
                            inspectedProp.condition < 60
                              ? "text-amber-400 font-bold"
                              : "text-emerald-400 font-bold"
                          }
                        >
                          {inspectedProp.condition}%
                        </span>
                      </p>
                    </div>

                    {me && inspectedProp.owner_id === me.id && (
                      <div className="flex flex-wrap items-center gap-2">
                        {inspectedProp.condition < 100 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleMaintainProperty(inspectedTile.index)
                            }
                            disabled={busyAction !== null}
                            className="inline-flex items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 font-bold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                          >
                            <Wrench className="h-3.5 w-3.5" />
                            Reformar (
                            {formatMoney(
                              getMaintenanceCost(
                                inspectedTile.index,
                                inspectedProp.condition
                              )
                            )}
                            )
                          </button>
                        )}
                        {inspectedProp.level < 4 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpgradeProperty(inspectedTile.index)
                            }
                            disabled={busyAction !== null}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 font-bold text-white shadow cursor-pointer"
                          >
                            <Hammer className="h-3.5 w-3.5" />
                            Evoluir (
                            {formatMoney(
                              getUpgradeCost(
                                inspectedTile.index,
                                inspectedProp.level
                              )
                            )}
                            )
                          </button>
                        )}
                      </div>
                    )}

                    {me && inspectedProp.owner_id !== me.id && !inspectedProp.is_mortgaged && (
                      <div className="w-full pt-2 border-t border-white/10 space-y-2">
                        {npcCounter && npcCounter.tileIndex === inspectedTile.index && (
                          <div className="rounded-xl border border-violet-400/40 bg-violet-500/15 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <p className="text-violet-100">
                              🤖 <strong>{npcCounter.ownerName}</strong> contra-propôs{" "}
                              <strong className="text-amber-300">
                                {formatMoney(npcCounter.counterPrice)}
                              </strong>{" "}
                              para fechar acordo!
                            </p>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleMakePropertyOffer(
                                    npcCounter.tileIndex,
                                    npcCounter.counterPrice,
                                    npcCounter.counterPrice
                                  )
                                }
                                disabled={busyAction !== null}
                                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
                              >
                                🤝 Aceitar ({formatMoney(npcCounter.counterPrice)})
                              </button>
                              <button
                                type="button"
                                onClick={() => setNpcCounter(null)}
                                className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                              >
                                Recusar
                              </button>
                            </div>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="number"
                            min={100}
                            step={100}
                            value={offerPriceInput}
                            onChange={(e) => setOfferPriceInput(e.target.value)}
                            placeholder={`Oferta (ex: ${Math.round(
                              inspectedTile.price * (1 + inspectedProp.level * 0.55) * 1.25
                            )})`}
                            className="flex-1 min-w-[120px] rounded-xl border border-white/10 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleMakePropertyOffer(
                                inspectedTile.index,
                                Math.round(
                                  inspectedTile.price *
                                    (1 + inspectedProp.level * 0.55) *
                                    1.25
                                )
                              )
                            }
                            disabled={busyAction !== null}
                            className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 px-3 py-1.5 text-xs font-extrabold text-slate-950 shadow cursor-pointer"
                          >
                            💰 Fazer Oferta
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-emerald-400 font-semibold">
                      Disponível por {formatMoney(inspectedTile.price)} (aluguel{" "}
                      {formatMoney(inspectedTile.baseRent)})
                    </span>
                    {me?.position === inspectedTile.index && (
                      <button
                        type="button"
                        onClick={handleBuyProperty}
                        disabled={busyAction !== null}
                        className="shrink-0 rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-1.5 font-extrabold text-slate-950 shadow cursor-pointer"
                      >
                        Comprar agora
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Coluna Direita: Painéis laterais (no celular deitado SÓ aparece quando um botão lateral é apertado!) */}
        <aside
          className={`space-y-2.5 landscape:max-lg:max-h-[calc(100dvh-48px)] landscape:max-lg:overflow-y-auto lg:max-h-none lg:overflow-visible pr-0.5 min-w-0 ${
            mobilePanelOpen
              ? "landscape:max-lg:block"
              : "landscape:max-lg:hidden"
          }`}
        >
          {/* Botão rápido para recolher o painel no celular deitado e expandir o tabuleiro de volta */}
          <div className="hidden landscape:max-lg:flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/90 px-2.5 py-1 text-[11px]">
            <span className="font-bold text-slate-300 uppercase tracking-wider">
              {sideTab === "guide"
                ? "📍 Casa"
                : sideTab === "crime"
                ? "⚖️ Crime"
                : sideTab === "politics"
                ? "🗳️ Política"
                : sideTab === "market"
                ? "🔨 Mercado"
                : sideTab === "ranking"
                ? "🏆 Ranking"
                : sideTab === "properties"
                ? "🏢 Imóveis"
                : "📰 Jornal"}
            </span>
            <button
              type="button"
              onClick={() => setMobilePanelOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-200 cursor-pointer"
            >
              <X className="h-3 w-3" /> Fechar
            </button>
          </div>
          {/* Seletor de abas horizontal APENAS no desktop (no celular deitado virou barra lateral vertical!) */}
          <div className="hidden lg:flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-slate-900/85 p-1 text-[11px] sticky top-0 z-10 backdrop-blur">
            <button
              type="button"
              onClick={() => {
                setSideTab("guide");
                setActiveTab("board");
              }}
              className={`flex shrink-0 items-center justify-center gap-0.5 rounded-lg px-2.5 py-1.5 font-bold transition cursor-pointer ${
                sideTab === "guide"
                  ? "bg-amber-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Lightbulb className="h-3 w-3" />
              <span>Casa</span>
            </button>
            {(
              [
                ["crime", "Crime", Scale],
                ["politics", "Política", Vote],
                ["market", "Mercado", Gavel],
                ["ranking", "Ranking", Trophy],
                ["properties", "Imóveis", Building2],
                ["news", "Jornal", Newspaper],
              ] as const
            ).map(([id, label, Icon]) => {
              const isSelected = sideTab === id || activeTab === id;
              const badgeCount =
                id === "market"
                  ? auctions.filter((a) => !a.settled).length +
                    (me
                      ? contracts.filter(
                          (c) => c.status === "pending" && c.party_b === me.id
                        ).length
                      : 0)
                  : id === "politics"
                  ? elections.filter((e) => e.status === "open").length +
                    tenders.filter((t) => t.status === "open").length
                  : id === "crime"
                  ? cases.filter((c) => c.status === "open").length
                  : 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSideTab(id);
                    setActiveTab(id);
                  }}
                  className={`relative flex flex-1 shrink-0 items-center justify-center gap-0.5 rounded-lg px-2 py-1.5 font-bold transition cursor-pointer ${
                    isSelected
                      ? "bg-emerald-600 text-white shadow"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{label}</span>
                  {badgeCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-amber-400 px-1 text-[9px] font-black text-slate-950">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* CRIME, DELEGACIA, TRIBUNAL & CADEIA */}
          <div
            className={
              activeTab === "crime" || sideTab === "crime" ? "block" : "hidden"
            }
          >
            <CrimeCourtPanel
              game={activeGame}
              me={me}
              players={activePlayers}
              evidence={evidence}
              cases={cases}
              onToast={showToast}
              onCaseUpdated={upsertCase}
            />
          </div>

          {/* POLÍTICA (Urna, Cargos, Impostos e Licitações) */}
          <div
            className={
              activeTab === "politics" || sideTab === "politics"
                ? "block"
                : "hidden"
            }
          >
            <PoliticsPanel
              game={activeGame}
              me={me}
              players={activePlayers}
              elections={elections}
              laws={laws}
              tenders={tenders}
              proposals={proposals}
              isHost={isHost}
              onToast={showToast}
              onElectionUpdated={upsertElection}
              onLawsUpdated={setLaws}
              onTenderUpdated={upsertTender}
              onProposalUpdated={upsertProposal}
            />
          </div>

          {/* MERCADO (Banco, Hipoteca, Leilões e Contratos) */}
          <div
            className={
              activeTab === "market" || sideTab === "market"
                ? "block"
                : "hidden"
            }
          >
            <MarketPanel
              game={activeGame}
              me={me}
              players={activePlayers}
              properties={activeProperties}
              auctions={auctions}
              loans={loans}
              contracts={contracts}
              companies={companies}
              shareholdings={shareholdings}
              isHost={isHost}
              onToast={showToast}
              onPropertyUpdated={upsertProperty}
              onAuctionUpdated={upsertAuction}
              onLoanUpdated={upsertLoan}
              onContractUpdated={upsertContract}
              onCompanyUpdated={upsertCompany}
            />
          </div>

          {/* GUIA DA CASA LATERAL (visível no celular deitado e no desktop — aproveitando toda a coluna direita!) */}
          <div
            className={
              sideTab === "guide"
                ? "hidden landscape:block lg:block"
                : "hidden"
            }
          >
            <div className="rounded-3xl border border-white/10 bg-slate-900/85 backdrop-blur-xl p-4 space-y-3 shadow-xl text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-950 border border-white/10 text-2xl">
                    {inspectedTile.emoji}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          isInspectingCurrentPos
                            ? "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                            : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {isInspectingCurrentPos
                          ? "📍 Você está aqui"
                          : `🔍 Casa #${inspectedTile.index}`}
                      </span>
                      {inspectedTile.district && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{
                            backgroundColor:
                              DISTRICTS[inspectedTile.district].color,
                          }}
                        >
                          {DISTRICTS[inspectedTile.district].name}
                        </span>
                      )}
                    </div>
                    <h3 className="font-extrabold text-sm sm:text-base text-white truncate mt-0.5">
                      {inspectedTile.name}
                    </h3>
                    <p className="text-[11px] text-emerald-300/90 font-semibold">
                      {inspectedGuide.roleTitle}
                    </p>
                  </div>
                </div>
                {!isInspectingCurrentPos && me && (
                  <button
                    type="button"
                    onClick={() => setSelectedTile(me.position)}
                    className="shrink-0 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    Minha casa
                  </button>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-white/5 bg-slate-950/65 p-2.5 space-y-1">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    O que é esta casa?
                  </p>
                  <p className="text-slate-200 leading-relaxed">
                    {inspectedGuide.whatIsIt}
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-2.5 space-y-1">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                    O que fazer agora?
                  </p>
                  <p className="text-emerald-50/90 leading-relaxed">
                    {inspectedGuide.whatToDo}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-100/90">
                <Lightbulb className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
                <p className="leading-snug">
                  <strong className="text-amber-300">Dica:</strong>{" "}
                  {inspectedGuide.proTip}
                </p>
              </div>

              {inspectedTile.kind === "property" && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                  {inspectedOwner && inspectedProp ? (
                    <>
                      <div className="space-y-0.5">
                        <p className="text-slate-300">
                          Dono:{" "}
                          <strong style={{ color: inspectedOwner.avatar_color }}>
                            {inspectedOwner.avatar_emoji}{" "}
                            {inspectedOwner.display_name}
                          </strong>
                        </p>
                        <p className="text-slate-400">
                          Nível: {LEVEL_EMOJIS[inspectedProp.level]}{" "}
                          <strong className="text-slate-200">
                            {LEVEL_NAMES[inspectedProp.level]}
                          </strong>{" "}
                          • Conservação:{" "}
                          <span
                            className={
                              inspectedProp.condition < 60
                                ? "text-amber-400 font-bold"
                                : "text-emerald-400 font-bold"
                            }
                          >
                            {inspectedProp.condition}%
                          </span>
                        </p>
                      </div>

                      {me && inspectedProp.owner_id === me.id && (
                        <div className="flex flex-wrap gap-1.5">
                          {inspectedProp.condition < 100 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleMaintainProperty(inspectedTile.index)
                              }
                              disabled={busyAction !== null}
                              className="inline-flex items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 font-bold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                            >
                              <Wrench className="h-3.5 w-3.5" />
                              Reformar (
                              {formatMoney(
                                getMaintenanceCost(
                                  inspectedTile.index,
                                  inspectedProp.condition
                                )
                              )}
                              )
                            </button>
                          )}
                          {inspectedProp.level < 4 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpgradeProperty(inspectedTile.index)
                              }
                              disabled={busyAction !== null}
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 font-bold text-white shadow cursor-pointer"
                            >
                              <Hammer className="h-3.5 w-3.5" />
                              Evoluir (
                              {formatMoney(
                                getUpgradeCost(
                                  inspectedTile.index,
                                  inspectedProp.level
                                )
                              )}
                              )
                            </button>
                          )}
                        </div>
                      )}

                      {me && inspectedProp.owner_id !== me.id && !inspectedProp.is_mortgaged && (
                        <div className="w-full pt-2 border-t border-white/10 space-y-2">
                          {npcCounter && npcCounter.tileIndex === inspectedTile.index && (
                            <div className="rounded-xl border border-violet-400/40 bg-violet-500/15 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <p className="text-violet-100">
                                🤖 <strong>{npcCounter.ownerName}</strong> contra-propôs{" "}
                                <strong className="text-amber-300">
                                  {formatMoney(npcCounter.counterPrice)}
                                </strong>{" "}
                                para fechar acordo!
                              </p>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMakePropertyOffer(
                                      npcCounter.tileIndex,
                                      npcCounter.counterPrice,
                                      npcCounter.counterPrice
                                    )
                                  }
                                  disabled={busyAction !== null}
                                  className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
                                >
                                  🤝 Aceitar ({formatMoney(npcCounter.counterPrice)})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setNpcCounter(null)}
                                  className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                                >
                                  Recusar
                                </button>
                              </div>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="number"
                              min={100}
                              step={100}
                              value={offerPriceInput}
                              onChange={(e) => setOfferPriceInput(e.target.value)}
                              placeholder={`Oferta (ex: ${Math.round(
                                inspectedTile.price * (1 + inspectedProp.level * 0.55) * 1.25
                              )})`}
                              className="flex-1 min-w-[120px] rounded-xl border border-white/10 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleMakePropertyOffer(
                                  inspectedTile.index,
                                  Math.round(
                                    inspectedTile.price *
                                      (1 + inspectedProp.level * 0.55) *
                                      1.25
                                  )
                                )
                              }
                              disabled={busyAction !== null}
                              className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 px-3 py-1.5 text-xs font-extrabold text-slate-950 shadow cursor-pointer"
                            >
                              💰 Fazer Oferta
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-emerald-400 font-semibold">
                        Disponível por {formatMoney(inspectedTile.price)} (aluguel{" "}
                        {formatMoney(inspectedTile.baseRent)})
                      </span>
                      {me?.position === inspectedTile.index && (
                        <button
                          type="button"
                          onClick={handleBuyProperty}
                          disabled={busyAction !== null}
                          className="shrink-0 rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-1.5 font-extrabold text-slate-950 shadow cursor-pointer"
                        >
                          Comprar agora
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RANKING */}
          <div
            className={
              activeTab === "ranking" || sideTab === "ranking"
                ? "block"
                : "hidden"
            }
          >
            <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-4 space-y-3 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold flex items-center gap-2 text-white">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  Ranking de Legado
                </h2>
                <span className="text-[11px] text-slate-400">
                  Patrimônio + Rep + Infl
                </span>
              </div>

              {/* Escolha de Profissão Inicial (se ainda não escolheu) */}
              {me && !me.profession_chosen && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold text-amber-300">
                    🎯 Escolha sua Profissão Inicial (bônus único):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["comerciante", "💼 Comerciante (+R$1k)"],
                        ["advogado", "⚖️ Advogado (+5 Rep)"],
                        ["contador", "🧮 Contador (+R$1k)"],
                        ["construtor", "🏗️ Construtor (+3 Infl)"],
                        ["influenciador", "📱 Influenciador (+10 Rep)"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleChooseProfession(id)}
                        disabled={busyAction !== null}
                        className="rounded-lg border border-white/10 bg-slate-950/80 hover:border-amber-400 px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {ranking.map((entry, idx) => {
                  const badges: string[] = [];
                  if (entry.player.is_bankrupt) badges.push("💀 Falido");
                  if (!entry.player.is_bankrupt && entry.player.reputation >= 65) badges.push("🏅 Ficha Limpa");
                  if (!entry.player.is_bankrupt && (entry.netWorth >= 30000 || entry.propCount >= 5)) badges.push("👑 Magnata");
                  if (entry.player.dirty_money >= 3000) badges.push("🦊 Laranjal");
                  if (entry.player.office !== "none") badges.push(`🏛️ ${entry.player.office}`);
                  if (companies.some((c) => c.founder_player_id === entry.player.id)) {
                    badges.push("📈 IPO");
                  }
                  return (
                    <div
                      key={entry.player.id}
                      className={`rounded-2xl border p-3 flex items-center justify-between gap-2 transition ${
                        entry.player.is_bankrupt
                          ? "border-red-500/20 bg-red-950/20 opacity-60"
                          : entry.player.user_id === currentUserId
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : "border-white/5 bg-slate-950/60"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`font-mono text-xs font-black w-5 ${
                            idx === 0 && !entry.player.is_bankrupt
                              ? "text-amber-300"
                              : "text-slate-500"
                          }`}
                        >
                          {entry.player.is_bankrupt ? "💀" : `#${idx + 1}`}
                        </span>
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm shadow"
                          style={{ backgroundColor: entry.player.avatar_color }}
                        >
                          {entry.player.avatar_emoji}
                        </span>
                        <div className="min-w-0">
                          {entry.player.user_id ? (
                            <button
                              type="button"
                              onClick={() =>
                                setProfileUserId(entry.player.user_id)
                              }
                              title="Ver perfil, vitórias e conquistas"
                              className={`text-sm font-bold truncate hover:underline text-left cursor-pointer ${
                                entry.player.is_bankrupt
                                  ? "text-slate-400 line-through"
                                  : "text-white hover:text-amber-200"
                              }`}
                            >
                              {entry.player.display_name}
                            </button>
                          ) : (
                            <p
                              className={`text-sm font-bold truncate ${
                                entry.player.is_bankrupt
                                  ? "text-slate-400 line-through"
                                  : "text-white"
                              }`}
                            >
                              {entry.player.display_name}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400">
                            {formatMoney(entry.netWorth)} • {entry.propCount}{" "}
                            imóveis
                          </p>
                          {badges.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {badges.map((b) => (
                                <span
                                  key={b}
                                  className="rounded-md bg-slate-900 border border-white/10 px-1.5 py-0.5 text-[9px] font-bold text-slate-200"
                                >
                                  {b}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-base font-black text-amber-300">
                          {entry.legacy}
                        </p>
                        <p className="text-[10px] text-slate-500 uppercase">
                          legado
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Card de Temporada, Inflação e Procurador */}
              <div className="border-t border-white/10 pt-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 text-slate-300 font-semibold">
                    <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
                    Inflação: {Number(activeGame.inflation_rate ?? 1).toFixed(2)}x
                  </span>
                  {activeGame.ends_at && (
                    <span className="text-slate-400">
                      Fim: {new Date(activeGame.ends_at).toLocaleDateString("pt-BR")}
                    </span>
                  )}
                </div>

                {me && activePlayers.length > 1 && (
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                    <select
                      value={me.attorney_player_id ?? ""}
                      onChange={(e) => handleSetAttorney(e.target.value)}
                      disabled={busyAction !== null}
                      className="flex-1 rounded-lg border border-white/10 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
                    >
                      <option value="">Sem procurador</option>
                      {activePlayers
                        .filter((p) => p.id !== me.id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            Procurador: {p.display_name}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {isHost && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={handleRunEconomyTick}
                      disabled={busyAction !== null}
                      className="flex-1 rounded-xl border border-amber-400/30 bg-amber-500/10 hover:bg-amber-500/20 py-1.5 px-2 text-[11px] font-bold text-amber-200 cursor-pointer"
                    >
                      📈 Boletim Econômico
                    </button>
                    <button
                      type="button"
                      onClick={handleFinishSeasonEarly}
                      disabled={busyAction !== null}
                      title="Encerrar temporada agora e coroar o líder"
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 cursor-pointer"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      Encerrar
                    </button>
                    <button
                      type="button"
                      onClick={handleRestartSeason}
                      disabled={busyAction !== null}
                      className="rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 cursor-pointer"
                      title="Reiniciar temporada"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteRoom}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1.5 text-[11px] font-bold text-red-200 cursor-pointer"
                      title="Fechar e apagar sala"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Apagar Sala
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* MEUS IMÓVEIS */}
          <div
            className={
              activeTab === "properties" || sideTab === "properties"
                ? "block"
                : "hidden"
            }
          >
            <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-4 space-y-3 shadow-xl">
              <h2 className="text-sm font-extrabold flex items-center gap-2 text-white">
                <Building2 className="h-4 w-4 text-emerald-400" />
                Meus Imóveis ({myProperties.length})
              </h2>

              {myProperties.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Você ainda não possui imóveis. Role os dados e compre terrenos
                  pela cidade!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {myProperties.map((prop) => {
                    const tile = BOARD_TILES[prop.tile_index];
                    const district = tile.district
                      ? DISTRICTS[tile.district]
                      : null;
                    const upCost = getUpgradeCost(prop.tile_index, prop.level);
                    const maintCost = getMaintenanceCost(
                      prop.tile_index,
                      prop.condition
                    );

                    return (
                      <div
                        key={prop.id}
                        className="rounded-2xl border border-white/10 bg-slate-950/70 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-3 w-3 rounded-sm shrink-0"
                              style={{ backgroundColor: district?.color }}
                            />
                            <p className="text-xs font-bold text-white truncate">
                              {tile.name}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold text-slate-300 shrink-0">
                            {LEVEL_EMOJIS[prop.level]} {LEVEL_NAMES[prop.level]}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            Conservação:{" "}
                            <strong
                              className={
                                prop.condition < 60
                                  ? "text-amber-400"
                                  : "text-emerald-400"
                              }
                            >
                              {prop.condition}%
                            </strong>
                          </span>
                          <div className="flex gap-1.5">
                            {prop.condition < 100 && (
                              <button
                                onClick={() =>
                                  handleMaintainProperty(prop.tile_index)
                                }
                                disabled={busyAction !== null}
                                className="rounded-lg bg-sky-500/20 px-2.5 py-1 font-semibold text-sky-200 hover:bg-sky-500/30 cursor-pointer"
                              >
                                Reformar ({formatMoney(maintCost)})
                              </button>
                            )}
                            {prop.level < 4 && (
                              <button
                                onClick={() =>
                                  handleUpgradeProperty(prop.tile_index)
                                }
                                disabled={busyAction !== null}
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-500 cursor-pointer"
                              >
                                Evoluir ({formatMoney(upCost)})
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* JORNAL */}
          <div
            className={
              activeTab === "news" || sideTab === "news" ? "block" : "hidden"
            }
          >
            <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-4 space-y-3 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold flex items-center gap-2 text-white">
                  <Newspaper className="h-4 w-4 text-sky-400" />
                  Jornal da República
                </h2>
                {isHost && (
                  <button
                    type="button"
                    onClick={handleTriggerCityEvent}
                    disabled={busyAction !== null}
                    className="rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-[10px] font-extrabold text-amber-200 cursor-pointer"
                  >
                    🌪️ Evento Global
                  </button>
                )}
              </div>

              {/* Publicar matéria (R$ 300) */}
              <form
                onSubmit={handlePublishNews}
                className="rounded-2xl border border-white/10 bg-slate-950/75 p-2.5 space-y-1.5 text-xs"
              >
                <input
                  type="text"
                  required
                  maxLength={90}
                  value={newsHeadline}
                  onChange={(e) => setNewsHeadline(e.target.value)}
                  placeholder="✍️ Escreva uma manchete (R$ 300)..."
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
                />
                <input
                  type="text"
                  maxLength={220}
                  value={newsBody}
                  onChange={(e) => setNewsBody(e.target.value)}
                  placeholder="Corpo da matéria (opcional)..."
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-[11px] text-white"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={newsTargetId}
                    onChange={(e) => setNewsTargetId(e.target.value)}
                    className="flex-1 rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="">Sem alvo (matéria comum)</option>
                    {activePlayers
                      .filter((p) => p.id !== me?.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          Alvo: {p.display_name}
                        </option>
                      ))}
                  </select>
                  {newsTargetId && (
                    <label className="inline-flex items-center gap-1 text-[10px] text-red-300 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newsIsFake}
                        onChange={(e) => setNewsIsFake(e.target.checked)}
                      />
                      Fake (-4 Rep / pista)
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={busyAction !== null || !newsHeadline.trim()}
                    className="rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Publicar
                  </button>
                </div>
              </form>

              <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-2xl border border-white/5 bg-slate-950/65 p-3 space-y-0.5"
                  >
                    <p className="text-xs font-bold text-slate-100">
                      {ev.title}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {ev.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* CHAT (Geral e Privado) */}
          <div
            className={
              activeTab === "chat" || sideTab === "chat" ? "block" : "hidden"
            }
          >
            <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-4 flex flex-col h-[65vh] lg:h-[520px] shadow-xl">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <h2 className="text-sm font-extrabold flex items-center gap-2 text-white">
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  Chat
                </h2>
                <select
                  value={chatRecipientId}
                  onChange={(e) => setChatRecipientId(e.target.value)}
                  className="rounded-lg border border-white/10 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
                >
                  <option value="">💬 Todos (Geral)</option>
                  {activePlayers
                    .filter((p) => p.id !== me?.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        🔒 Privado: {p.display_name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-2 pr-1">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Nenhuma mensagem ainda. Comece as negociações!
                  </p>
                ) : (
                  messages.map((m) => {
                    const sender = activePlayers.find(
                      (p) => p.id === m.sender_player_id
                    );
                    const recipient = m.recipient_player_id
                      ? activePlayers.find((p) => p.id === m.recipient_player_id)
                      : null;
                    const isMine = sender?.user_id === currentUserId;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          isMine ? "items-end" : "items-start"
                        }`}
                      >
                        <span className="text-[10px] text-slate-500 px-1 mb-0.5">
                          {recipient && "🔒 "}
                          {sender?.avatar_emoji}{" "}
                          {sender?.display_name ?? "Jogador"}
                          {recipient ? ` → ${recipient.display_name}` : ""}
                        </span>
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-xs max-w-[85%] ${
                            recipient
                              ? "bg-violet-700/80 border border-violet-400/30 text-white"
                              : isMine
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-800 text-slate-100"
                          }`}
                        >
                          {m.content}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="flex items-center gap-2 pt-2 border-t border-white/10"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    chatRecipientId
                      ? "Mensagem privada secreta..."
                      : "Escreva no chat geral..."
                  }
                  maxLength={500}
                  className="flex-1 rounded-xl border border-white/10 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </aside>

        {/* Barra lateral vertical de botões APENAS no celular deitado (landscape e menor que lg) */}
        <div className="hidden landscape:max-lg:flex flex-col gap-1 rounded-2xl border border-white/10 bg-slate-900/90 p-1 max-h-[calc(100dvh-48px)] overflow-y-auto shrink-0">
          {(
            [
              ["guide", "Casa", Lightbulb],
              ["crime", "Crime", Scale],
              ["politics", "Política", Vote],
              ["market", "Mercado", Gavel],
              ["ranking", "Rank", Trophy],
              ["properties", "Imóveis", Building2],
              ["news", "Jornal", Newspaper],
            ] as const
          ).map(([id, label, Icon]) => {
            const isSelected = mobilePanelOpen && sideTab === id;
            const badgeCount =
              id === "market"
                ? auctions.filter((a) => !a.settled).length +
                  (me
                    ? contracts.filter(
                        (c) => c.status === "pending" && c.party_b === me.id
                      ).length
                    : 0)
                : id === "politics"
                ? elections.filter((e) => e.status === "open").length +
                  tenders.filter((t) => t.status === "open").length
                : id === "crime"
                ? cases.filter((c) => c.status === "open").length
                : 0;

            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (mobilePanelOpen && sideTab === id) {
                    setMobilePanelOpen(false);
                  } else {
                    setSideTab(id);
                    setActiveTab(id === "guide" ? "board" : id);
                    setMobilePanelOpen(true);
                  }
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 min-w-[48px] text-[9px] font-bold transition cursor-pointer ${
                  isSelected
                    ? id === "guide"
                      ? "bg-amber-500 text-slate-950 shadow"
                      : "bg-emerald-600 text-white shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {badgeCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-black text-white">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </main>

      {/* Balão flutuante de Chat (respeitando safe-area / Dynamic Island e barra home) */}
      <button
        type="button"
        onClick={() => setChatOpen((v) => !v)}
        aria-label="Abrir chat da sala"
        style={{
          right: "max(0.75rem, env(safe-area-inset-right))",
        }}
        className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] landscape:bottom-[max(0.75rem,env(safe-area-inset-bottom))] lg:bottom-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 text-white shadow-2xl shadow-emerald-900/60 border border-white/20 transition active:scale-95 cursor-pointer"
      >
        {chatOpen ? (
          <X className="h-5 w-5" />
        ) : (
          <MessageSquare className="h-5 w-5" />
        )}
        {unreadMessagesCount > 0 && !chatOpen && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-black text-white shadow-md ring-2 ring-[#070b14]">
            {unreadMessagesCount > 99 ? "99+" : unreadMessagesCount}
          </span>
        )}
      </button>

      {/* Gaveta / Popover flutuante do Chat */}
      {chatOpen && (
        <div
          style={{
            right: "max(0.75rem, env(safe-area-inset-right))",
          }}
          className="fixed left-[max(0.75rem,env(safe-area-inset-left))] bottom-[calc(7.75rem+env(safe-area-inset-bottom))] landscape:left-auto landscape:bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:left-auto lg:bottom-20 z-40 w-auto landscape:w-[340px] lg:w-[360px] h-[56dvh] landscape:h-[72dvh] lg:h-[460px] rounded-3xl border border-white/15 bg-[#0c1322]/95 backdrop-blur-xl p-3.5 flex flex-col shadow-2xl shadow-black/80"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
            <h2 className="text-sm font-extrabold flex items-center gap-2 text-white">
              <MessageSquare className="h-4 w-4 text-emerald-400" />
              Chat da Sala
            </h2>
            <div className="flex items-center gap-1.5">
              <select
                value={chatRecipientId}
                onChange={(e) => setChatRecipientId(e.target.value)}
                className="rounded-lg border border-white/10 bg-slate-950 px-2 py-1 text-[11px] text-slate-200 max-w-[140px]"
              >
                <option value="">💬 Todos</option>
                {activePlayers
                  .filter((p) => p.id !== me?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      🔒 {p.display_name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-2.5 space-y-2 pr-1">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                Nenhuma mensagem ainda. Comece as negociações!
              </p>
            ) : (
              messages.map((m) => {
                const sender = activePlayers.find(
                  (p) => p.id === m.sender_player_id
                );
                const recipient = m.recipient_player_id
                  ? activePlayers.find((p) => p.id === m.recipient_player_id)
                  : null;
                const isMine = sender?.user_id === currentUserId;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      isMine ? "items-end" : "items-start"
                    }`}
                  >
                    <span className="text-[10px] text-slate-500 px-1 mb-0.5">
                      {recipient && "🔒 "}
                      {sender?.avatar_emoji}{" "}
                      {sender?.display_name ?? "Jogador"}
                      {recipient ? ` → ${recipient.display_name}` : ""}
                    </span>
                    <div
                      className={`rounded-2xl px-3 py-1.5 text-xs max-w-[85%] ${
                        recipient
                          ? "bg-violet-700/80 border border-violet-400/30 text-white"
                          : isMine
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-800 text-slate-100"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSendMessage}
            className="flex items-center gap-2 pt-2 border-t border-white/10"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                chatRecipientId
                  ? "Mensagem privada secreta..."
                  : "Escreva no chat..."
              }
              maxLength={500}
              className="flex-1 rounded-xl border border-white/10 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* Navegação inferior no celular em pé (oculta quando deitado para dar 100% de altura ao tabuleiro) */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#070b14]/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] landscape:hidden lg:hidden">
        <div className="flex overflow-x-auto">
          {(
            [
              ["board", "Mapa", MapPin],
              ["crime", "Crime", Scale],
              ["politics", "Política", Vote],
              ["market", "Mercado", Gavel],
              ["properties", "Imóveis", Building2],
              ["ranking", "Rank", Trophy],
              ["news", "Jornal", Newspaper],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                if (id !== "board") setSideTab(id);
              }}
              className={`flex flex-1 min-w-[52px] flex-col items-center justify-center gap-0.5 py-2.5 text-[9px] font-semibold transition cursor-pointer ${
                activeTab === id ? "text-emerald-400" : "text-slate-500"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </nav>

      {emojiModalOpen && me && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setEmojiModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-white/10 bg-slate-900 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Escolha seu emoji no tabuleiro
                </h3>
                <p className="text-[11px] text-slate-400">
                  Emojis já usados por outros jogadores ficam bloqueados.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmojiModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {PLAYER_EMOJIS.map((em) => {
                const usedBy = activePlayers.find(
                  (p) => p.avatar_emoji === em && p.id !== me.id
                );
                const isMine = me.avatar_emoji === em;
                return (
                  <button
                    key={em}
                    type="button"
                    disabled={Boolean(usedBy) || busyAction !== null}
                    onClick={() => handleChangeEmoji(em)}
                    title={
                      usedBy
                        ? `Bloqueado — em uso por ${usedBy.display_name}`
                        : isMine
                        ? "Seu emoji atual"
                        : `Escolher ${em}`
                    }
                    className={`relative flex h-12 items-center justify-center rounded-xl border text-2xl transition ${
                      isMine
                        ? "border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-400/50 cursor-default"
                        : usedBy
                        ? "border-white/5 bg-slate-950/40 opacity-35 grayscale cursor-not-allowed"
                        : "border-white/10 bg-slate-950/80 hover:border-amber-400/50 hover:bg-slate-800 cursor-pointer"
                    }`}
                  >
                    <span>{em}</span>
                    {usedBy && (
                      <Lock className="absolute bottom-1 right-1 h-3 w-3 text-slate-300" />
                    )}
                    {isMine && (
                      <Check className="absolute bottom-1 right-1 h-3 w-3 text-emerald-300" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <WhileAwayModal
        summary={whileAway}
        inflationRate={activeGame.inflation_rate ?? 1}
        onClose={() => setWhileAway(null)}
      />
      <PlayerProfileModal
        userId={profileUserId}
        onClose={() => setProfileUserId(null)}
      />
    </div>
  );
}
