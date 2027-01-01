"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/game/board";
import type {
  Election,
  Game,
  Player,
  Proposal,
  TaxLaws,
  Tender,
} from "@/lib/game/types";
import {
  AlertTriangle,
  Check,
  Crown,
  FileText,
  Landmark,
  Loader2,
  Scale,
  Shield,
  Vote,
} from "lucide-react";

interface PoliticsPanelProps {
  game: Game;
  me: Player | undefined;
  players: Player[];
  elections: Election[];
  laws: TaxLaws | null;
  tenders: Tender[];
  proposals: Proposal[];
  isHost: boolean;
  onToast: (type: "info" | "error" | "success", text: string) => void;
  onElectionUpdated: (el: Election) => void;
  onLawsUpdated: (law: TaxLaws) => void;
  onTenderUpdated: (t: Tender) => void;
  onProposalUpdated: (p: Proposal) => void;
}

const WORK_LABELS: Record<Tender["work_type"], { label: string; effect: string; emoji: string }> = {
  asfalto: { label: "Asfalto", effect: "Valoriza aluguéis do bairro", emoji: "🛣️" },
  hospital: { label: "Hospital", effect: "Protege contra eventos de azar", emoji: "🏥" },
  escola: { label: "Escola", effect: "Mais renda diária para a cidade", emoji: "🏫" },
  porto: { label: "Porto", effect: "Comércios lucram mais", emoji: "⚓" },
  estadio: { label: "Estádio", effect: "Evento de aluguéis dobrados", emoji: "🏟️" },
};

export default function PoliticsPanel({
  game,
  me,
  players,
  elections,
  laws,
  tenders,
  proposals,
  isHost,
  onToast,
  onElectionUpdated,
  onLawsUpdated,
  onTenderUpdated,
  onProposalUpdated,
}: PoliticsPanelProps) {
  const [subTab, setSubTab] = useState<"urna" | "impostos" | "licitacoes">("urna");
  const [busy, setBusy] = useState<string | null>(null);

  // Impostos (em %)
  const [propTax, setPropTax] = useState(() => Math.round((laws?.property_tax_rate ?? 0.05) * 100));
  const [incTax, setIncTax] = useState(() => Math.round((laws?.income_tax_rate ?? 0.1) * 100));
  const [txTax, setTxTax] = useState(() => Math.round((laws?.transaction_tax_rate ?? 0.03) * 100));

  // Novo Edital
  const [workType, setWorkType] = useState<Tender["work_type"]>("asfalto");
  const [budgetCap, setBudgetCap] = useState(8000);
  const [deadlineDays, setDeadlineDays] = useState(3);

  // Proposta secreta
  const [propPrice, setPropPrice] = useState<Record<string, number>>({});
  const [propQuality, setPropQuality] = useState<Record<string, "baixa" | "media" | "alta">>({});
  const [propDays, setPropDays] = useState<Record<string, number>>({});

  const mayor = useMemo(() => players.find((p) => p.office === "prefeito"), [players]);
  const judge = useMemo(() => players.find((p) => p.office === "juiz"), [players]);
  const fiscal = useMemo(() => players.find((p) => p.office === "fiscal"), [players]);
  const isMayor = Boolean(me && me.office === "prefeito");
  const openElections = useMemo(() => elections.filter((e) => e.status === "open"), [elections]);
  const openTenders = useMemo(() => tenders.filter((t) => t.status === "open"), [tenders]);

  async function handleStartElection(office: "prefeito" | "juiz" | "impeachment") {
    setBusy(`el-${office}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("start_election", {
        p_game_id: game.id,
        p_office: office,
      });
      if (error) throw error;
      onElectionUpdated(data as Election);
      onToast("success", "Urna aberta para votação!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao abrir votação.");
    } finally {
      setBusy(null);
    }
  }

  async function handleVote(electionId: string, candidateId: string) {
    setBusy(`vote-${electionId}`);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("cast_vote", {
        p_election_id: electionId,
        p_candidate_player_id: candidateId,
      });
      if (error) throw error;
      onToast("success", "Voto secreto registrado na urna!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao votar.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCloseElection(electionId: string) {
    setBusy(`close-${electionId}`);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("close_election", {
        p_election_id: electionId,
      });
      if (error) throw error;
      onToast("success", "Urna apurada! Confira o resultado no Jornal.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao apurar urna.");
    } finally {
      setBusy(null);
    }
  }

  async function handleAppointFiscal(targetId: string) {
    if (!targetId) return;
    setBusy("fiscal");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("appoint_fiscal", {
        p_game_id: game.id,
        p_target_player_id: targetId,
      });
      if (error) throw error;
      onToast("success", "Fiscal-Delegado nomeado!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao nomear fiscal.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveTaxes(e: React.FormEvent) {
    e.preventDefault();
    setBusy("taxes");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("update_tax_laws", {
        p_game_id: game.id,
        p_property_tax: propTax / 100,
        p_income_tax: incTax / 100,
        p_transaction_tax: txTax / 100,
      });
      if (error) throw error;
      onLawsUpdated(data as TaxLaws);
      onToast("success", "Alíquotas de impostos atualizadas!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao atualizar impostos.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateTender(e: React.FormEvent) {
    e.preventDefault();
    setBusy("tender");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("create_tender", {
        p_game_id: game.id,
        p_work_type: workType,
        p_budget_cap: budgetCap,
        p_deadline_days: deadlineDays,
      });
      if (error) throw error;
      onTenderUpdated(data as Tender);
      onToast("success", "Edital publicado! Propostas secretas abertas.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao publicar edital.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSubmitProposal(tender: Tender) {
    setBusy(`prop-${tender.id}`);
    try {
      const price = propPrice[tender.id] ?? Math.round(tender.budget_cap * 0.85);
      const quality = propQuality[tender.id] ?? "media";
      const days = propDays[tender.id] ?? tender.deadline_days;

      const supabase = createClient();
      const { data, error } = await supabase.rpc("submit_proposal", {
        p_tender_id: tender.id,
        p_price: price,
        p_quality: quality,
        p_duration_days: days,
      });
      if (error) throw error;
      onProposalUpdated(data as Proposal);
      onToast("success", "Proposta secreta protocolada!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro na proposta.");
    } finally {
      setBusy(null);
    }
  }

  async function handleAwardTender(tenderId: string) {
    setBusy(`award-${tenderId}`);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("award_tender", {
        p_tender_id: tenderId,
      });
      if (error) throw error;
      onToast("success", "Licitação homologada e obra entregue!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao homologar.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-3.5 space-y-3 shadow-xl text-xs">
      {/* Sub-abas */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950/90 p-1 border border-white/5">
        <button
          type="button"
          onClick={() => setSubTab("urna")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "urna"
              ? "bg-violet-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Vote className="h-3.5 w-3.5" />
          Urna
          {openElections.length > 0 && (
            <span className="rounded-full bg-amber-400 px-1 text-[9px] font-black text-slate-950">
              {openElections.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab("impostos")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "impostos"
              ? "bg-emerald-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Landmark className="h-3.5 w-3.5" />
          Impostos
        </button>
        <button
          type="button"
          onClick={() => setSubTab("licitacoes")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "licitacoes"
              ? "bg-amber-500 text-slate-950"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Obras
          {openTenders.length > 0 && (
            <span className="rounded-full bg-black/25 px-1 text-[9px]">
              {openTenders.length}
            </span>
          )}
        </button>
      </div>

      {/* ==================== 1. URNA & CARGOS ==================== */}
      {subTab === "urna" && (
        <div className="space-y-3">
          {/* Cargos atuais */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-2 text-center">
              <Crown className="h-3.5 w-3.5 text-amber-300 mx-auto mb-0.5" />
              <p className="text-[10px] text-slate-400">Prefeito</p>
              <p className="font-bold text-white truncate">
                {mayor ? `${mayor.avatar_emoji} ${mayor.display_name}` : "Vago"}
              </p>
            </div>
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-2 text-center">
              <Scale className="h-3.5 w-3.5 text-sky-300 mx-auto mb-0.5" />
              <p className="text-[10px] text-slate-400">Juiz</p>
              <p className="font-bold text-white truncate">
                {judge
                  ? `${judge.avatar_emoji} ${judge.display_name}`
                  : players.length < 4
                  ? "🤖 NPC"
                  : "Vago"}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-2 text-center">
              <Shield className="h-3.5 w-3.5 text-emerald-300 mx-auto mb-0.5" />
              <p className="text-[10px] text-slate-400">Fiscal</p>
              <p className="font-bold text-white truncate">
                {fiscal
                  ? `${fiscal.avatar_emoji} ${fiscal.display_name}`
                  : players.length < 4
                  ? "🤖 NPC"
                  : "Vago"}
              </p>
            </div>
          </div>

          {/* Prefeito indica Fiscal (4+ jogadores) */}
          {isMayor && players.length >= 4 && (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/70 p-2">
              <span className="text-[11px] font-bold text-emerald-300 shrink-0">
                Indicar Fiscal:
              </span>
              <select
                defaultValue=""
                onChange={(e) => handleAppointFiscal(e.target.value)}
                disabled={busy !== null}
                className="flex-1 rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-white"
              >
                <option value="">Escolher jogador...</option>
                {players
                  .filter((p) => p.id !== me?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* Botões para abrir votações */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleStartElection("prefeito")}
              disabled={busy !== null}
              className="flex-1 rounded-xl bg-violet-600 hover:bg-violet-500 py-1.5 px-2.5 font-bold text-white cursor-pointer"
            >
              🗳️ Eleger Prefeito
            </button>
            {players.length >= 4 && (
              <button
                type="button"
                onClick={() => handleStartElection("juiz")}
                disabled={busy !== null}
                className="rounded-xl border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 py-1.5 px-2.5 font-bold text-sky-200 cursor-pointer"
              >
                ⚖️ Juiz
              </button>
            )}
            {mayor && me && me.office === "none" && (
              <button
                type="button"
                onClick={() => handleStartElection("impeachment")}
                disabled={busy !== null}
                className="rounded-xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 py-1.5 px-2.5 font-bold text-red-200 cursor-pointer inline-flex items-center gap-1"
              >
                <AlertTriangle className="h-3 w-3" /> Impeachment
              </button>
            )}
          </div>

          {/* Urnas abertas */}
          {openElections.length === 0 ? (
            <p className="text-center text-slate-500 py-4">
              Nenhuma votação aberta agora. Em caso de empate, o voto do povo
              (maior reputação) decide!
            </p>
          ) : (
            <div className="space-y-2.5">
              {openElections.map((el) => (
                <div
                  key={el.id}
                  className="rounded-2xl border border-violet-500/30 bg-slate-950/75 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-extrabold text-violet-300 uppercase">
                      {el.office === "impeachment"
                        ? "⚠️ Votação de Impeachment"
                        : `🗳️ Eleição para ${el.office}`}
                    </p>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => handleCloseElection(el.id)}
                        disabled={busy !== null}
                        className="rounded-lg bg-amber-400 hover:bg-amber-300 px-2.5 py-1 text-[10px] font-extrabold text-slate-950 cursor-pointer"
                      >
                        Apurar Urna
                      </button>
                    )}
                  </div>

                  {el.office === "impeachment" && mayor ? (
                    <button
                      type="button"
                      onClick={() => handleVote(el.id, mayor.id)}
                      disabled={busy !== null || me?.office === "prefeito"}
                      className="w-full rounded-xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 py-2 font-extrabold text-red-200 cursor-pointer"
                    >
                      Votar SIM pela cassação de {mayor.display_name}
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      {players.map((cand) => {
                        const blocked =
                          el.office === "prefeito" &&
                          game.last_mayor_player_id === cand.id;
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            disabled={busy !== null || blocked}
                            onClick={() => handleVote(el.id, cand.id)}
                            className="rounded-xl border border-white/10 bg-slate-900 hover:border-violet-400 disabled:opacity-40 p-2 text-left transition cursor-pointer"
                          >
                            <p className="font-bold text-white truncate">
                              {cand.avatar_emoji} {cand.display_name}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {blocked ? "Sem reeleição" : `Rep: ${cand.reputation}`}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 2. PREFEITURA & IMPOSTOS ==================== */}
      {subTab === "impostos" && (
        <form onSubmit={handleSaveTaxes} className="space-y-3">
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3 flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-bold text-emerald-300">
                Cofre Público
              </p>
              <p className="text-lg font-black text-white">
                {formatMoney(game.treasury)}
              </p>
            </div>
            <span className="text-[11px] text-slate-400 text-right">
              Financia obras e<br />licitações da cidade
            </span>
          </div>

          <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/70 p-3">
            <div className="flex justify-between">
              <span className="text-slate-300">Imposto de Propriedade (1-20%)</span>
              <strong className="text-emerald-300">{propTax}%</strong>
            </div>
            <input
              type="range"
              min={1}
              max={20}
              disabled={!isMayor}
              value={propTax}
              onChange={(e) => setPropTax(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />

            <div className="flex justify-between">
              <span className="text-slate-300">Imposto de Renda (1-25%)</span>
              <strong className="text-emerald-300">{incTax}%</strong>
            </div>
            <input
              type="range"
              min={1}
              max={25}
              disabled={!isMayor}
              value={incTax}
              onChange={(e) => setIncTax(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />

            <div className="flex justify-between">
              <span className="text-slate-300">Imposto de Transações (1-15%)</span>
              <strong className="text-emerald-300">{txTax}%</strong>
            </div>
            <input
              type="range"
              min={1}
              max={15}
              disabled={!isMayor}
              value={txTax}
              onChange={(e) => setTxTax(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />

            {isMayor ? (
              <button
                type="submit"
                disabled={busy !== null}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2 font-extrabold text-white cursor-pointer mt-2"
              >
                {busy === "taxes" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Sancionar Alíquotas
              </button>
            ) : (
              <p className="text-[11px] text-slate-500 text-center pt-1">
                Apenas o Prefeito eleito pode alterar as alíquotas de impostos.
              </p>
            )}
          </div>
        </form>
      )}

      {/* ==================== 3. LICITAÇÕES DE OBRAS ==================== */}
      {subTab === "licitacoes" && (
        <div className="space-y-3">
          {isMayor && (
            <form
              onSubmit={handleCreateTender}
              className="rounded-2xl border border-amber-500/30 bg-slate-950/80 p-3 space-y-2.5"
            >
              <p className="font-extrabold text-amber-300">
                Publicar Edital de Obra (Prefeito)
              </p>
              <select
                value={workType}
                onChange={(e) => setWorkType(e.target.value as Tender["work_type"])}
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
              >
                {Object.entries(WORK_LABELS).map(([k, info]) => (
                  <option key={k} value={k}>
                    {info.emoji} {info.label} — {info.effect}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={2000}
                  max={game.treasury}
                  step={500}
                  value={budgetCap}
                  onChange={(e) => setBudgetCap(Number(e.target.value))}
                  placeholder="Teto R$"
                  className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={deadlineDays}
                  onChange={(e) => setDeadlineDays(Number(e.target.value))}
                  placeholder="Prazo (dias)"
                  className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={busy !== null}
                className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 py-2 font-extrabold text-slate-950 cursor-pointer"
              >
                Publicar Edital ({formatMoney(budgetCap)})
              </button>
            </form>
          )}

          {openTenders.length === 0 ? (
            <p className="text-center text-slate-500 py-5">
              Nenhum edital aberto. O Prefeito pode lançar obras usando o Cofre
              Público ({formatMoney(game.treasury)}).
            </p>
          ) : (
            <div className="space-y-2.5">
              {openTenders.map((t) => {
                const info = WORK_LABELS[t.work_type];
                const myProposal = proposals.find(
                  (p) => p.tender_id === t.id && p.player_id === me?.id
                );
                const canBid = me && me.office !== "prefeito" && me.office !== "fiscal";

                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-amber-500/25 bg-slate-950/75 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-extrabold text-white">
                          {info.emoji} Obra: {info.label}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {info.effect} • Teto: {formatMoney(t.budget_cap)} •{" "}
                          {t.deadline_days}d
                        </p>
                      </div>
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        Aberto
                      </span>
                    </div>

                    <p className="text-[10px] text-slate-400">
                      Nota: <strong>50% preço • 30% qualidade • 20% prazo</strong>{" "}
                      (Construtora NPC também concorre!).
                    </p>

                    {myProposal && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                        Sua proposta secreta: {formatMoney(myProposal.price)} •{" "}
                        {myProposal.quality} • {myProposal.duration_days}d (nota{" "}
                        <strong>{myProposal.score}</strong>)
                      </div>
                    )}

                    {canBid && (
                      <div className="grid grid-cols-3 gap-1.5">
                        <input
                          type="number"
                          min={500}
                          max={t.budget_cap}
                          value={propPrice[t.id] ?? Math.round(t.budget_cap * 0.85)}
                          onChange={(e) =>
                            setPropPrice((prev) => ({
                              ...prev,
                              [t.id]: Number(e.target.value),
                            }))
                          }
                          className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-white font-mono"
                        />
                        <select
                          value={propQuality[t.id] ?? "media"}
                          onChange={(e) =>
                            setPropQuality((prev) => ({
                              ...prev,
                              [t.id]: e.target.value as "baixa" | "media" | "alta",
                            }))
                          }
                          className="rounded-lg border border-white/10 bg-slate-900 px-1.5 py-1 text-white"
                        >
                          <option value="baixa">Baixa</option>
                          <option value="media">Média</option>
                          <option value="alta">Alta</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={propDays[t.id] ?? t.deadline_days}
                          onChange={(e) =>
                            setPropDays((prev) => ({
                              ...prev,
                              [t.id]: Number(e.target.value),
                            }))
                          }
                          className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-white font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => handleSubmitProposal(t)}
                          disabled={busy !== null}
                          className="col-span-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-1.5 font-extrabold text-white cursor-pointer"
                        >
                          Enviar Proposta Secreta
                        </button>
                      </div>
                    )}

                    {(isMayor || isHost) && (
                      <button
                        type="button"
                        onClick={() => handleAwardTender(t.id)}
                        disabled={busy !== null}
                        className="w-full rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 py-1.5 font-bold text-amber-200 cursor-pointer"
                      >
                        Homologar Melhor Nota & Entregar Obra
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
