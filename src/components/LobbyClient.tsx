"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RulesModal from "@/components/RulesModal";
import PwaInstallPrompt from "@/components/PwaInstallPrompt";
import type { Game } from "@/lib/game/types";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  Copy,
  KeyRound,
  Landmark,
  Lightbulb,
  Loader2,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";

interface LobbyClientProps {
  currentUserId: string;
  userEmail: string;
  displayName: string;
  avatarEmoji: string;
  initialGames: Game[];
}

export default function LobbyClient({
  currentUserId,
  userEmail,
  displayName,
  avatarEmoji,
  initialGames,
}: LobbyClientProps) {
  const router = useRouter();
  const [games, setGames] = useState<Game[]>(initialGames);
  const [roomName, setRoomName] = useState("");
  const [seasonDays, setSeasonDays] = useState(21);
  const [startingBalance, setStartingBalance] = useState(15000);
  const [liveMode, setLiveMode] = useState(true);
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState<"create" | "join" | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  async function handleCreateGame(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading("create");

    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("create_game", {
        p_name: roomName.trim() || "República dos Amigos",
        p_season_days: seasonDays,
        p_live_mode: liveMode,
        p_starting_balance: startingBalance,
      });

      if (rpcError) throw rpcError;
      const created = data as Game;
      setGames((prev) => [created, ...prev]);
      router.push(`/game/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar sala.");
    } finally {
      setLoading(null);
    }
  }

  async function handleCreateGameWithBots() {
    setError(null);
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
        err instanceof Error ? err.message : "Erro ao criar partida com NPCs."
      );
    } finally {
      setLoading(null);
    }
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
      setError(err instanceof Error ? err.message : "Código inválido.");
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
      setError(err instanceof Error ? err.message : "Erro ao apagar sala.");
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
                {avatarEmoji} {displayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <PwaInstallPrompt />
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

            <div className="space-y-2">
              <button
                type="submit"
                disabled={loading !== null}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 active:translate-y-0.5 disabled:opacity-50 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-600/25 border-b-2 border-emerald-800 transition cursor-pointer"
              >
                {loading === "create" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Fundar sala (com amigos)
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
    </div>
  );
}
