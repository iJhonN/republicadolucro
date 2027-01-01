"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/game/board";
import type { CourtCase, Evidence, Game, Player } from "@/lib/game/types";
import {
  AlertTriangle,
  Eye,
  Flame,
  Gavel,
  Lock,
  Scale,
  Search,
  Sparkles,
} from "lucide-react";

interface CrimeCourtPanelProps {
  game: Game;
  me: Player | undefined;
  players: Player[];
  evidence: Evidence[];
  cases: CourtCase[];
  onToast: (type: "info" | "error" | "success", text: string) => void;
  onCaseUpdated: (c: CourtCase) => void;
}

export default function CrimeCourtPanel({
  game,
  me,
  players,
  evidence,
  cases,
  onToast,
  onCaseUpdated,
}: CrimeCourtPanelProps) {
  const [subTab, setSubTab] = useState<"esquemas" | "delegacia" | "tribunal">(
    "esquemas"
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [launderAmount, setLaunderAmount] = useState(1000);
  const [suspectId, setSuspectId] = useState("");
  const [defendantId, setDefendantId] = useState("");

  const otherPlayers = useMemo(
    () => (me ? players.filter((p) => p.id !== me.id) : []),
    [me, players]
  );

  const isJailed = Boolean(
    me?.in_jail_until && new Date(me.in_jail_until).getTime() > Date.now()
  );
  const openCases = useMemo(
    () => cases.filter((c) => c.status === "open"),
    [cases]
  );

  function playerName(id: string | null) {
    if (!id) return "🤖 Juiz NPC";
    const pl = players.find((p) => p.id === id);
    return pl ? `${pl.avatar_emoji} ${pl.display_name}` : "Jogador";
  }

  async function handleScheme(kind: "embezzle" | "tax_evasion" | "bribe") {
    setBusy(`scheme-${kind}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("commit_scheme", {
        p_game_id: game.id,
        p_kind: kind,
      });
      if (error) throw error;
      const res = data as { message?: string };
      onToast("info", res.message ?? "Esquema executado na surdina.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro no esquema.");
    } finally {
      setBusy(null);
    }
  }

  async function handleLaunder() {
    setBusy("launder");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("launder_money", {
        p_game_id: game.id,
        p_amount: launderAmount,
      });
      if (error) throw error;
      const res = data as { clean_received?: number };
      onToast(
        "success",
        `Lavagem concluída! +${formatMoney(res.clean_received ?? 0)} em dinheiro limpo.`
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro na lavagem.");
    } finally {
      setBusy(null);
    }
  }

  async function handleInvestigate() {
    const target = suspectId || otherPlayers[0]?.id;
    if (!target) return;
    setBusy("investigate");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("investigate_player", {
        p_game_id: game.id,
        p_suspect_player_id: target,
      });
      if (error) throw error;
      const res = data as { found?: boolean; clue?: string; message?: string };
      if (res.found) {
        onToast("success", `Pista descoberta: ${res.clue}`);
      } else {
        onToast("info", res.message ?? "Nenhuma pista encontrada.");
      }
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Erro na investigação."
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleFileLawsuit() {
    const target = defendantId || otherPlayers[0]?.id;
    if (!target) return;
    setBusy("lawsuit");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("file_lawsuit", {
        p_game_id: game.id,
        p_defendant_player_id: target,
      });
      if (error) throw error;
      onCaseUpdated(data as CourtCase);
      setSubTab("tribunal");
      onToast("success", "Processo protocolado no Tribunal!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao denunciar.");
    } finally {
      setBusy(null);
    }
  }

  async function handleJudge(
    caseId: string,
    verdict: "absolvido" | "multa" | "confisco" | "cadeia"
  ) {
    setBusy(`judge-${caseId}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("judge_case", {
        p_case_id: caseId,
        p_verdict: verdict,
      });
      if (error) throw error;
      onCaseUpdated(data as CourtCase);
      onToast("success", `Sentença proferida: ${verdict.toUpperCase()}!`);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao julgar.");
    } finally {
      setBusy(null);
    }
  }

  async function handleJailAction(action: "bail" | "plea_deal" | "escape") {
    setBusy(`jail-${action}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("jail_action", {
        p_game_id: game.id,
        p_action: action,
      });
      if (error) throw error;
      const res = data as { freed?: boolean; message?: string };
      onToast(res.freed ? "success" : "error", res.message ?? "Ação executada.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro na cadeia.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-3.5 space-y-3 shadow-xl text-xs">
      {/* Alerta de Cadeia (se preso) */}
      {isJailed && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/15 p-3 space-y-2">
          <div className="flex items-center gap-2 text-red-200 font-extrabold">
            <Lock className="h-4 w-4" />
            Você está na Cadeia Municipal!
          </div>
          <p className="text-[11px] text-red-100/80">
            Sem rolar dados e aluguéis pela metade até cumprir a pena. Escolha
            sua saída:
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => handleJailAction("bail")}
              disabled={busy !== null}
              className="rounded-lg bg-amber-400 hover:bg-amber-300 py-1.5 font-extrabold text-slate-950 cursor-pointer"
            >
              Fiança (3k)
            </button>
            <button
              type="button"
              onClick={() => handleJailAction("plea_deal")}
              disabled={busy !== null}
              className="rounded-lg bg-sky-600 hover:bg-sky-500 py-1.5 font-bold text-white cursor-pointer"
            >
              Delação
            </button>
            <button
              type="button"
              onClick={() => handleJailAction("escape")}
              disabled={busy !== null}
              className="rounded-lg border border-red-400/50 bg-red-500/20 hover:bg-red-500/30 py-1.5 font-bold text-red-100 cursor-pointer"
            >
              Fugir (40%)
            </button>
          </div>
        </div>
      )}

      {/* Sub-abas */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950/90 p-1 border border-white/5">
        <button
          type="button"
          onClick={() => setSubTab("esquemas")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "esquemas"
              ? "bg-red-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          Esquemas
        </button>
        <button
          type="button"
          onClick={() => setSubTab("delegacia")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "delegacia"
              ? "bg-sky-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Search className="h-3.5 w-3.5" />
          Delegacia
        </button>
        <button
          type="button"
          onClick={() => setSubTab("tribunal")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "tribunal"
              ? "bg-amber-500 text-slate-950"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Scale className="h-3.5 w-3.5" />
          Tribunal
          {openCases.length > 0 && (
            <span className="rounded-full bg-black/25 px-1 text-[9px]">
              {openCases.length}
            </span>
          )}
        </button>
      </div>

      {/* ==================== 1. ESQUEMAS & LAVAGEM ==================== */}
      {subTab === "esquemas" && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-red-500/25 bg-red-500/5 p-3 flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-bold text-red-300">
                Seu Dinheiro Sujo
              </p>
              <p className="text-lg font-black text-white">
                {formatMoney(me?.dirty_money ?? 0)}
              </p>
            </div>
            <span className="text-[10px] text-slate-400 text-right max-w-[160px]">
              Não compra imóveis sem lavar (taxa 20%). Cada esquema gera pistas
              ocultas!
            </span>
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => handleScheme("tax_evasion")}
              disabled={busy !== null || isJailed}
              className="w-full rounded-xl border border-white/10 bg-slate-950/75 hover:border-red-400/50 p-2.5 flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <p className="font-bold text-white">🧾 Sonegação Fiscal</p>
                <p className="text-[10px] text-slate-400">
                  +R$ 2.200 sujo • gera 1 pista oculta
                </p>
              </div>
              <span className="text-red-300 font-bold text-[11px]">Operar</span>
            </button>

            <button
              type="button"
              onClick={() => handleScheme("bribe")}
              disabled={busy !== null || isJailed}
              className="w-full rounded-xl border border-white/10 bg-slate-950/75 hover:border-red-400/50 p-2.5 flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <p className="font-bold text-white flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-violet-400" /> Suborno nos
                  Bastidores
                </p>
                <p className="text-[10px] text-slate-400">
                  Paga R$ 2.000 (sujo ou limpo) → +6 Influência • 1 pista
                </p>
              </div>
              <span className="text-violet-300 font-bold text-[11px]">
                Comprar
              </span>
            </button>

            {me?.office === "prefeito" && (
              <button
                type="button"
                onClick={() => handleScheme("embezzle")}
                disabled={busy !== null || isJailed}
                className="w-full rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 p-2.5 flex items-center justify-between text-left cursor-pointer"
              >
                <div>
                  <p className="font-bold text-red-200 flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" /> Desviar Cofre
                    Público
                  </p>
                  <p className="text-[10px] text-red-200/70">
                    Até R$ 8.000 sujo (20% do Cofre) • gera 2 pistas ocultas!
                  </p>
                </div>
                <span className="text-red-200 font-extrabold text-[11px]">
                  Desviar
                </span>
              </button>
            )}
          </div>

          {/* Lavagem de Dinheiro */}
          {(me?.dirty_money ?? 0) >= 500 && (
            <div className="rounded-2xl border border-emerald-500/25 bg-slate-950/75 p-3 space-y-2">
              <p className="font-extrabold text-emerald-300">
                🧼 Empresa de Fachada (Lavar Dinheiro)
              </p>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={500}
                  max={me?.dirty_money ?? 500}
                  step={500}
                  value={launderAmount}
                  onChange={(e) => setLaunderAmount(Number(e.target.value))}
                  className="w-28 rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                />
                <button
                  type="button"
                  onClick={handleLaunder}
                  disabled={busy !== null}
                  className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-1.5 font-extrabold text-white cursor-pointer"
                >
                  Lavar (+{formatMoney(Math.round(launderAmount * 0.8))})
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 2. DELEGACIA & PISTAS ==================== */}
      {subTab === "delegacia" && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-sky-500/25 bg-slate-950/75 p-3 space-y-2">
            <p className="font-extrabold text-sky-300">
              🔍 Investigar Suspeito (
              {me?.office === "fiscal" ? "Grátis p/ Fiscal" : "R$ 800"})
            </p>
            <div className="flex gap-2">
              <select
                value={suspectId}
                onChange={(e) => setSuspectId(e.target.value)}
                className="flex-1 rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
              >
                <option value="">Escolher suspeito...</option>
                {otherPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.avatar_emoji} {p.display_name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleInvestigate}
                disabled={busy !== null || otherPlayers.length === 0}
                className="rounded-xl bg-sky-600 hover:bg-sky-500 px-3 py-1.5 font-extrabold text-white cursor-pointer"
              >
                Investigar
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-slate-950/75 p-3 space-y-2">
            <p className="font-extrabold text-amber-300">
              ⚖️ Denunciar ao Tribunal (requer 1+ pista pública)
            </p>
            <div className="flex gap-2">
              <select
                value={defendantId}
                onChange={(e) => setDefendantId(e.target.value)}
                className="flex-1 rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
              >
                <option value="">Escolher réu...</option>
                {otherPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.avatar_emoji} {p.display_name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleFileLawsuit}
                disabled={busy !== null || otherPlayers.length === 0}
                className="rounded-xl bg-amber-500 hover:bg-amber-400 px-3 py-1.5 font-extrabold text-slate-950 cursor-pointer"
              >
                Denunciar
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Eye className="h-3 w-3" /> Pistas reveladas ({evidence.length})
            </p>
            {evidence.length === 0 ? (
              <p className="text-center text-slate-500 py-3">
                Nenhuma pista descoberta ainda.
              </p>
            ) : (
              evidence.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-white/10 bg-slate-950/60 p-2.5 text-[11px] text-slate-200"
                >
                  🔎 {ev.clue_text}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== 3. TRIBUNAL ==================== */}
      {subTab === "tribunal" && (
        <div className="space-y-2.5">
          {openCases.length === 0 ? (
            <p className="text-center text-slate-500 py-6">
              Nenhum processo aberto no Tribunal. Descubra pistas na Delegacia e
              denuncie quem estiver trapaceando!
            </p>
          ) : (
            openCases.map((c) => {
              const isDefendant = me?.id === c.defendant_player_id;
              const canJudge =
                Boolean(me) &&
                !isDefendant &&
                (c.judge_player_id === null || c.judge_player_id === me?.id);

              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-amber-500/30 bg-slate-950/75 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-extrabold text-white flex items-center gap-1">
                        <Gavel className="h-3.5 w-3.5 text-amber-400" />
                        Réu: {playerName(c.defendant_player_id)}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Juiz: {playerName(c.judge_player_id)}
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      Em julgamento
                    </span>
                  </div>

                  {canJudge ? (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleJudge(c.id, "absolvido")}
                        disabled={busy !== null}
                        className="rounded-lg border border-white/10 bg-slate-900 hover:bg-slate-800 py-1.5 font-bold text-slate-200 cursor-pointer"
                      >
                        Absolver
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJudge(c.id, "multa")}
                        disabled={busy !== null}
                        className="rounded-lg bg-amber-500 hover:bg-amber-400 py-1.5 font-extrabold text-slate-950 cursor-pointer"
                      >
                        Multa (3k)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJudge(c.id, "confisco")}
                        disabled={busy !== null}
                        className="rounded-lg bg-orange-600 hover:bg-orange-500 py-1.5 font-bold text-white cursor-pointer"
                      >
                        Confisco
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJudge(c.id, "cadeia")}
                        disabled={busy !== null}
                        className="rounded-lg bg-red-600 hover:bg-red-500 py-1.5 font-extrabold text-white cursor-pointer"
                      >
                        ⛓️ Cadeia!
                      </button>
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-400">
                      {isDefendant
                        ? "Você é o réu — aguarde a sentença do Juiz."
                        : "Aguardando sentença do Juiz designado."}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
