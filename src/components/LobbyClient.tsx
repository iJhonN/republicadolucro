"use client";

import { useState } from "react";
import { getErrorMessage } from "@/lib/game/errors";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RulesModal from "@/components/RulesModal";
import PlayerProfileModal from "@/components/PlayerProfileModal";
import PwaInstallPrompt from "@/components/PwaInstallPrompt";
import type { FriendItem, Game, GameInvite, PublicGame } from "@/lib/game/types";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  Copy,
  Globe,
  KeyRound,
  Landmark,
  Lightbulb,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";

interface LobbyClientProps {
  currentUserId: string;
  userEmail: string;
  displayName: string;
  avatarEmoji: string;
  friendCode: string;
  initialGames: Game[];
  initialPublicGames: PublicGame[];
  initialFriends: FriendItem[];
  initialInvites: GameInvite[];
}

export default function LobbyClient({
  currentUserId,
  userEmail,
  displayName,
  friendCode,
  initialGames,
  initialPublicGames,
  initialFriends,
  initialInvites,
}: LobbyClientProps) {
  const router = useRouter();
  const [games, setGames] = useState<Game[]>(initialGames);
  const [publicGames, setPublicGames] = useState<PublicGame[]>(initialPublicGames);
  const [friends, setFriends] = useState<FriendItem[]>(initialFriends);
  const [invites, setInvites] = useState<GameInvite[]>(initialInvites);
  const [roomName, setRoomName] = useState("");
  const [seasonDays, setSeasonDays] = useState(21);
  const [startingBalance, setStartingBalance] = useState(15000);
  const [liveMode, setLiveMode] = useState(true);
  const [isPublic, setIsPublic] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [friendInput, setFriendInput] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedFriendCode, setCopiedFriendCode] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  async function handleCreateGame(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading("create");

    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("create_game", {
        p_name: roomName.trim() || "República dos Amigos",
        p_season_days: seasonDays,
        p_live_mode: liveMode,
        p_starting_balance: startingBalance,
        p_is_public: isPublic,
      });

      if (rpcError) throw rpcError;
      const created = data as Game;
      setGames((prev) => [created, ...prev]);
      router.push(`/game/${created.id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Erro ao criar sala."));
    } finally {
      setLoading(null);
    }
  }

  async function handleCreateGameWithBots() {
    setError(null);
    setNotice(null);
    setLoading("create-bots");

    try {
      const supabase = createClient();
      const { data: createdData, error: createErr } = await supabase.rpc(
        "create_game",
        {
          p_name: roomName.trim() || "República vs NPCs",
          p_season_days: seasonDays,
          p_live_mode: true,
          p_starting_balance: startingBalance,
          p_is_public: false,
        }
      );
      if (createErr) throw createErr;
      const created = createdData as Game;

      const { error: botErr } = await supabase.rpc("fill_with_bots", {
        p_game_id: created.id,
      });
      if (botErr) throw botErr;

      const { error: startErr } = await supabase.rpc("start_game", {
        p_game_id: created.id,
      });
      if (startErr) throw startErr;

      setGames((prev) => [created, ...prev]);
      router.push(`/game/${created.id}`);
    } catch (err) {
      setError(
        getErrorMessage(err, "Erro ao criar partida com NPCs.")
      );
    } finally {
      setLoading(null);
    }
  }

  async function handleRefreshPublicAndFriends() {
    setLoading("refresh");
    try {
      const supabase = createClient();
      const [pubRes, frRes, invRes] = await Promise.all([
        supabase.rpc("list_public_games"),
        supabase.rpc("list_friends"),
        supabase.rpc("list_game_invites"),
      ]);
      if (pubRes.data) setPublicGames(pubRes.data as PublicGame[]);
      if (frRes.data) setFriends(frRes.data as FriendItem[]);
      if (invRes.data) setInvites(invRes.data as GameInvite[]);
    } finally {
      setLoading(null);
    }
  }

  async function handleJoinPublicGame(gameId: string) {
    setError(null);
    setLoading(`pub-${gameId}`);
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("join_public_game", {
        p_game_id: gameId,
      });
      if (rpcError) throw rpcError;
      const joined = data as Game;
      router.push(`/game/${joined.id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Erro ao entrar na sala pública."));
    } finally {
      setLoading(null);
    }
  }

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    if (!friendInput.trim()) return;
    setError(null);
    setNotice(null);
    setLoading("add-friend");
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("send_friend_request", {
        p_identifier: friendInput.trim(),
      });
      if (rpcError) throw rpcError;
      const res = data as { status?: string; name?: string };
      setFriendInput("");
      setNotice(
        res.status === "accepted"
          ? `Agora você e ${res.name} são amigos!`
          : `Pedido de amizade enviado para ${res.name}!`
      );
      const { data: fresh } = await supabase.rpc("list_friends");
      if (fresh) setFriends(fresh as FriendItem[]);
    } catch (err) {
      setError(getErrorMessage(err, "Erro ao adicionar amigo."));
    } finally {
      setLoading(null);
    }
  }

  async function handleRespondFriend(friendshipId: string, accept: boolean) {
    setError(null);
    setLoading(`fr-${friendshipId}`);
    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("respond_friend_request", {
        p_friendship_id: friendshipId,
        p_accept: accept,
      });
      if (rpcError) throw rpcError;
      const { data: fresh } = await supabase.rpc("list_friends");
      if (fresh) setFriends(fresh as FriendItem[]);
    } catch (err) {
      setError(getErrorMessage(err, "Erro ao responder pedido."));
    } finally {
      setLoading(null);
    }
  }

  async function handleRemoveFriend(friendshipId: string) {
    setError(null);
    setLoading(`rm-${friendshipId}`);
    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("remove_friend", {
        p_friendship_id: friendshipId,
      });
      if (rpcError) throw rpcError;
      setFriends((prev) => prev.filter((f) => f.friendship_id !== friendshipId));
    } catch (err) {
      setError(getErrorMessage(err, "Erro ao remover amigo."));
    } finally {
      setLoading(null);
    }
  }

  async function handleAcceptInvite(inviteId: string) {
    setError(null);
    setLoading(`inv-${inviteId}`);
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("accept_game_invite", {
        p_invite_id: inviteId,
      });
      if (rpcError) throw rpcError;
      const joined = data as Game;
      router.push(`/game/${joined.id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Erro ao aceitar convite."));
    } finally {
      setLoading(null);
    }
  }

  async function handleDeclineInvite(inviteId: string) {
    setLoading(`dec-${inviteId}`);
    try {
      const supabase = createClient();
      await supabase.rpc("decline_game_invite", { p_invite_id: inviteId });
      setInvites((prev) => prev.filter((i) => i.invite_id !== inviteId));
    } finally {
      setLoading(null);
    }
  }

  function copyMyFriendCode() {
    if (!friendCode) return;
    navigator.clipboard.writeText(friendCode);
    setCopiedFriendCode(true);
    setTimeout(() => setCopiedFriendCode(false), 1800);
  }

  async function handleJoinGame(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading("join");

    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("join_game_by_code", {
        p_invite_code: inviteCode.trim().toUpperCase(),
      });

      if (rpcError) throw rpcError;
      const joined = data as Game;
      router.push(`/game/${joined.id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Código inválido."));
    } finally {
      setLoading(null);
    }
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  async function handleDeleteGame(game: Game) {
    if (
      !window.confirm(
        `Fechar e apagar permanentemente a sala "${game.name}"? Todos os dados desta partida serão removidos.`
      )
    ) {
      return;
    }
    setError(null);
    setLoading(`delete-${game.id}`);
    try {
      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("delete_game", {
        p_game_id: game.id,
      });
      if (rpcError) throw rpcError;
      setGames((prev) => prev.filter((item) => item.id !== game.id));
    } catch (err) {
      setError(getErrorMessage(err, "Erro ao apagar sala."));
    } finally {
      setLoading(null);
    }
  }

  function copyCode(game: Game) {
    navigator.clipboard.writeText(game.invite_code);
    setCopiedId(game.id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="min-h-screen text-slate-100 pb-14">
      {/* Header com suporte a Notch / Dynamic Island */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#070b14]/85 backdrop-blur-xl pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/25 to-amber-500/20 border border-amber-400/30 text-amber-300 shadow-lg shadow-emerald-500/10">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-black tracking-tight text-white">
                República do Lucro
              </h1>
              <p className="text-xs text-slate-400">
                {displayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <PwaInstallPrompt />
            <button
              type="button"
              onClick={() => setProfileUserId("me")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-emerald-200 transition cursor-pointer"
            >
              <Users className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">Perfil</span>
            </button>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-amber-200 transition cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">Regras</span>
            </button>

            <button
              onClick={handleLogout}
              title={userEmail}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-300 hover:border-white/20 hover:text-white transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] pt-6 space-y-6">
        {/* Banner Guia Rápido */}
        <div className="rounded-3xl border border-emerald-500/20 bg-gradient-to-r from-emerald-500/10 via-slate-900/85 to-amber-500/10 p-5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/25 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                <Lightbulb className="h-3 w-3" />
                Guia rápido
              </div>
              <h2 className="text-lg font-extrabold text-white">
                Construa seu império — limpo ou no esquema.
              </h2>
              <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
                Cada jogador começa com <strong>R$ 15.000</strong>. Role os
                dados, compre imóveis nos 5 bairros, evolua até{" "}
                <strong>Arranha-céu</strong> e lidere o{" "}
                <strong className="text-amber-300">Legado</strong> (patrimônio +
                reputação + influência).
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-950/70 hover:bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition cursor-pointer"
            >
              <BookOpen className="h-4 w-4 text-amber-300" />
              Abrir Manual Completo
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {notice}
          </div>
        )}

        {/* Convites de Sala recebidos de Amigos */}
        {invites.length > 0 && (
          <section className="rounded-3xl border border-amber-400/35 bg-amber-500/10 p-4 space-y-2.5 shadow-xl">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              📩 Convites de amigos ({invites.length})
            </h2>
            <div className="space-y-2">
              {invites.map((inv) => (
                <div
                  key={inv.invite_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-950/75 px-3.5 py-2.5"
                >
                  <div className="text-xs">
                    <p className="font-bold text-white">
                      {inv.from_name} te convidou para{" "}
                      <span className="text-amber-300">{inv.game_name}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Saldo inicial R${" "}
                      {Number(inv.starting_balance).toLocaleString("pt-BR")}{" "}
                      {inv.live_mode ? "• ⚡ Ao Vivo" : "• ⏳ Casual"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDeclineInvite(inv.invite_id)}
                      disabled={loading !== null}
                      className="rounded-xl border border-white/10 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 cursor-pointer"
                    >
                      Recusar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAcceptInvite(inv.invite_id)}
                      disabled={loading !== null}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                    >
                      Aceitar e Entrar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {/* Criar sala */}
          <form
            onSubmit={handleCreateGame}
            className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <Plus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-extrabold text-base text-white">
                  Criar nova sala
                </h2>
                <p className="text-[11px] text-slate-400">
                  Você será o anfitrião e receberá um código de convite
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Nome da República
              </label>
              <input
                type="text"
                required
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Ex: República da Quinta"
                className="w-full rounded-xl border border-white/10 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none transition"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Temporada (dias)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={seasonDays}
                  onChange={(e) => setSeasonDays(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-slate-950/90 px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Ritmo inicial
                </label>
                <button
                  type="button"
                  onClick={() => setLiveMode((v) => !v)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    liveMode
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                      : "border-white/10 bg-slate-950/90 text-slate-300"
                  }`}
                >
                  {liveMode ? "⚡ Noite de Jogo" : "⏳ Casual (3h)"}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  Dinheiro inicial de cada jogador
                </label>
                <span className="font-mono text-xs font-bold text-emerald-300">
                  R$ {startingBalance.toLocaleString("pt-BR")}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { val: 5000, label: "5k" },
                  { val: 15000, label: "15k" },
                  { val: 30000, label: "30k" },
                  { val: 50000, label: "50k" },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setStartingBalance(opt.val)}
                    className={`rounded-xl border py-1.5 text-xs font-bold transition cursor-pointer ${
                      startingBalance === opt.val
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-white/10 bg-slate-950/90 text-slate-300 hover:border-white/25"
                    }`}
                  >
                    R$ {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={3000}
                max={200000}
                step={1000}
                value={startingBalance}
                onChange={(e) => setStartingBalance(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-slate-950/90 px-3 py-1.5 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
                placeholder="Ou digite um valor (R$ 3.000 a 200.000)"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Visibilidade da sala
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsPublic(false)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                    !isPublic
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-slate-950/90 text-slate-400 hover:text-white"
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Privada (código)
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublic(true)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                    isPublic
                      ? "border-sky-400 bg-sky-500/20 text-sky-200"
                      : "border-white/10 bg-slate-950/90 text-slate-400 hover:text-white"
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Pública (aberta)
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="submit"
                disabled={loading !== null}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 active:translate-y-0.5 disabled:opacity-50 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-600/25 border-b-2 border-emerald-800 transition cursor-pointer"
              >
                {loading === "create" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPublic ? (
                  <Globe className="h-4 w-4" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {isPublic ? "Criar sala pública" : "Fundar sala privada"}
              </button>

              <button
                type="button"
                onClick={handleCreateGameWithBots}
                disabled={loading !== null}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 hover:bg-violet-500/25 active:translate-y-0.5 disabled:opacity-50 py-2.5 text-xs font-extrabold text-violet-200 transition cursor-pointer"
              >
                {loading === "create-bots" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Bot className="h-4 w-4" />
                )}
                🤖 Jogar agora contra 4 NPCs (Teste Rápido)
              </button>
            </div>
          </form>

          {/* Entrar com código */}
          <form
            onSubmit={handleJoinGame}
            className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-5 flex flex-col justify-between space-y-4 shadow-xl"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-extrabold text-base text-white">
                    Entrar com código
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Sala fechada para até 5 amigos
                  </p>
                </div>
              </div>

              <input
                type="text"
                required
                maxLength={6}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="EX: A1B2C3"
                className="w-full rounded-xl border border-white/10 bg-slate-950/90 px-4 py-3.5 text-center font-mono text-xl font-bold tracking-[0.28em] uppercase text-white placeholder:text-slate-600 focus:border-sky-400 focus:outline-none transition"
              />
            </div>

            <button
              type="submit"
              disabled={loading !== null || inviteCode.trim().length < 4}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 active:translate-y-0.5 disabled:opacity-50 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-sky-600/25 border-b-2 border-sky-800 transition cursor-pointer"
            >
              {loading === "join" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              Entrar na sala
            </button>
          </form>
        </div>

        {/* Salas Públicas Abertas + Amigos */}
        <div className="grid gap-4 md:grid-cols-2">
          {/* Salas Públicas Abertas */}
          <section className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
                  <Globe className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-extrabold text-sm text-white">
                    Salas Públicas ({publicGames.length})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Entre direto sem precisar de código
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRefreshPublicAndFriends}
                disabled={loading !== null}
                title="Atualizar salas públicas"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-slate-950/80 text-slate-300 hover:text-white cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    loading === "refresh" ? "animate-spin" : ""
                  }`}
                />
              </button>
            </div>

            {publicGames.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 bg-slate-950/40 p-5 text-center text-xs text-slate-500">
                Nenhuma sala pública aberta agora. Crie uma marcando{" "}
                <strong className="text-sky-300">Pública (aberta)</strong>!
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {publicGames.map((pg) => (
                  <div
                    key={pg.id}
                    className="rounded-2xl border border-white/10 bg-slate-950/75 p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-white truncate">
                        {pg.name}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        Por {pg.host_name} • {pg.player_count}/{pg.max_players}{" "}
                        jogadores • R${" "}
                        {Number(pg.starting_balance).toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleJoinPublicGame(pg.id)}
                      disabled={loading !== null}
                      className="shrink-0 rounded-xl bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                    >
                      {loading === `pub-${pg.id}` ? "..." : "Entrar"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Amigos */}
          <section className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-extrabold text-sm text-white">
                    Amigos ({friends.filter((f) => f.status === "accepted").length})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Adicione por código ou e-mail e convide para salas
                  </p>
                </div>
              </div>
              {friendCode && (
                <button
                  type="button"
                  onClick={copyMyFriendCode}
                  title="Copiar seu código de amigo"
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer shrink-0"
                >
                  {friendCode}
                  {copiedFriendCode ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              )}
            </div>

            <form onSubmit={handleAddFriend} className="flex gap-1.5">
              <input
                type="text"
                value={friendInput}
                onChange={(e) => setFriendInput(e.target.value)}
                placeholder="Código (RL-XXXXXX) ou e-mail..."
                className="flex-1 rounded-xl border border-white/10 bg-slate-950/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading !== null || !friendInput.trim()}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-3 py-2 text-xs font-extrabold text-white cursor-pointer shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Adicionar
              </button>
            </form>

            {friends.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 bg-slate-950/40 p-4 text-center text-xs text-slate-500">
                Nenhum amigo adicionado ainda. Compartilhe seu código{" "}
                <strong className="font-mono text-amber-300">
                  {friendCode || "RL-..."}
                </strong>
                !
              </p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {friends.map((fr) => (
                  <div
                    key={fr.friendship_id}
                    className="rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setProfileUserId(fr.friend_user_id)}
                      className="min-w-0 text-left hover:opacity-85 transition cursor-pointer"
                      title="Ver perfil e conquistas"
                    >
                      <p className="font-bold text-xs text-white truncate flex items-center gap-1.5">
                        {fr.display_name}
                        {fr.status === "accepted" && (
                          <UserCheck className="h-3 w-3 text-emerald-400 shrink-0" />
                        )}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono">
                        {fr.status === "pending"
                          ? fr.direction === "incoming"
                            ? "Pedido recebido"
                            : "Pedido enviado"
                          : `${fr.friend_code} • Ver perfil`}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {fr.status === "pending" && fr.direction === "incoming" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleRespondFriend(fr.friendship_id, true)
                            }
                            disabled={loading !== null}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                          >
                            Aceitar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleRespondFriend(fr.friendship_id, false)
                            }
                            disabled={loading !== null}
                            className="rounded-lg border border-white/10 bg-slate-800 hover:bg-slate-700 p-1 text-slate-300 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRemoveFriend(fr.friendship_id)}
                          disabled={loading !== null}
                          title="Remover"
                          className="rounded-lg border border-white/10 bg-slate-900 hover:bg-red-500/20 hover:text-red-300 p-1.5 text-slate-400 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Minhas salas */}
        <section className="space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-[0.16em] text-slate-400">
            Suas salas ({games.length})
          </h2>

          {games.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/10 bg-slate-900/40 p-10 text-center text-sm text-slate-500">
              Você ainda não participa de nenhuma sala. Crie uma acima ou entre
              com o código de um amigo.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {games.map((g) => (
                <div
                  key={g.id}
                  className="rounded-2xl border border-white/10 bg-slate-900/75 backdrop-blur p-4 flex items-center justify-between gap-3 hover:border-emerald-500/40 transition shadow-lg"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-white truncate">{g.name}</h3>
                      {g.is_public && (
                        <span className="rounded-full bg-sky-500/15 border border-sky-400/30 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                          🌐 Pública
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          g.status === "active"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
                            : g.status === "lobby"
                            ? "bg-amber-500/15 text-amber-300 border border-amber-500/25"
                            : "bg-slate-700 text-slate-300"
                        }`}
                      >
                        {g.status === "active"
                          ? "Em jogo"
                          : g.status === "lobby"
                          ? "Aguardando"
                          : "Encerrada"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <button
                        type="button"
                        onClick={() => copyCode(g)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 px-2 py-0.5 font-mono text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        {g.invite_code}
                        {copiedId === g.id ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                      <span>• {g.season_days} dias</span>
                      {g.live_mode && (
                        <span className="text-amber-300 font-semibold">
                          • ⚡ Ao Vivo
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {g.host_id === currentUserId && (
                      <button
                        type="button"
                        onClick={() => handleDeleteGame(g)}
                        disabled={loading !== null}
                        title="Fechar e apagar sala"
                        className="flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 disabled:opacity-40 text-red-300 transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => router.push(`/game/${g.id}`)}
                      className="rounded-xl bg-emerald-600/90 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow transition cursor-pointer"
                    >
                      Abrir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <PlayerProfileModal
        userId={profileUserId}
        onClose={() => setProfileUserId(null)}
      />
    </div>
  );
}
