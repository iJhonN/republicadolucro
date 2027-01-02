"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  BOARD_TILES,
  computeNetWorth,
  formatMoney,
} from "@/lib/game/board";
import type {
  Auction,
  Company,
  Contract,
  Game,
  Loan,
  Player,
  Property,
  Shareholding,
} from "@/lib/game/types";
import {
  AlertTriangle,
  Check,
  Clock,
  Gavel,
  Handshake,
  Landmark,
  Loader2,
  Lock,
  Plus,
  TrendingUp,
  X,
} from "lucide-react";

interface MarketPanelProps {
  game: Game;
  me: Player | undefined;
  players: Player[];
  properties: Property[];
  auctions: Auction[];
  loans: Loan[];
  contracts: Contract[];
  companies: Company[];
  shareholdings: Shareholding[];
  isHost: boolean;
  onToast: (type: "info" | "error" | "success", text: string) => void;
  onPropertyUpdated: (prop: Property) => void;
  onAuctionUpdated: (auction: Auction) => void;
  onLoanUpdated: (loan: Loan) => void;
  onContractUpdated: (contract: Contract) => void;
  onCompanyUpdated: (company: Company) => void;
}

type SubTab = "bank" | "auctions" | "contracts" | "exchange";

export default function MarketPanel({
  game,
  me,
  players,
  properties,
  auctions,
  loans,
  contracts,
  companies,
  shareholdings,
  isHost,
  onToast,
  onPropertyUpdated,
  onAuctionUpdated,
  onLoanUpdated,
  onContractUpdated,
  onCompanyUpdated,
}: MarketPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>("bank");
  const [busy, setBusy] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Bolsa
  const [compName, setCompName] = useState("");
  const [compTicker, setCompTicker] = useState("");
  const [tradeQty, setTradeQty] = useState<Record<string, number>>({});

  // Banco
  const [loanAmount, setLoanAmount] = useState(2000);

  // Leilão
  const [showNewAuction, setShowNewAuction] = useState(false);
  const [aucTile, setAucTile] = useState<number>(1);
  const [aucKind, setAucKind] = useState<"english" | "dutch" | "sealed">("english");
  const [aucPrice, setAucPrice] = useState<string>("");
  const [aucMinutes, setAucMinutes] = useState<number>(3);
  const [bidInputs, setBidInputs] = useState<Record<string, string>>({});
  const [counterInputs, setCounterInputs] = useState<Record<string, string>>({});

  // Contratos
  const [showNewContract, setShowNewContract] = useState(false);
  const [targetId, setTargetId] = useState<string>("");
  const [contractKind, setContractKind] = useState<
    "property_sale" | "rent_waiver" | "friend_loan"
  >("property_sale");
  const [isFormal, setIsFormal] = useState(true);
  const [contractTile, setContractTile] = useState<number>(1);
  const [contractMoney, setContractMoney] = useState<number>(1500);
  const [waiverDays, setWaiverDays] = useState<number>(3);

  // Atualiza relógio a cada 1s para cronômetros e preço holandês
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const myProperties = useMemo(
    () => (me ? properties.filter((p) => p.owner_id === me.id) : []),
    [me, properties]
  );

  const otherPlayers = useMemo(
    () => (me ? players.filter((p) => p.id !== me.id) : []),
    [me, players]
  );

  const myLoans = useMemo(
    () =>
      me
        ? loans.filter((l) => l.borrower_player_id === me.id && l.remaining > 0)
        : [],
    [me, loans]
  );

  const activeAuctions = useMemo(
    () => auctions.filter((a) => !a.settled),
    [auctions]
  );

  const pendingForMe = useMemo(
    () =>
      me
        ? contracts.filter(
            (c) => c.status === "pending" && c.party_b === me.id
          )
        : [],
    [me, contracts]
  );

  const activeContracts = useMemo(
    () =>
      me
        ? contracts.filter(
            (c) =>
              (c.status === "active" || c.status === "pending") &&
              (c.party_a === me.id || c.party_b === me.id)
          )
        : [],
    [me, contracts]
  );

  const auctionableTiles = useMemo(() => {
    return myProperties
      .filter((p) => !p.is_mortgaged)
      .map((p) => BOARD_TILES[p.tile_index]);
  }, [myProperties]);

  const netWorth = me ? computeNetWorth(me, properties) : 0;
  const creditLimit = Math.max(5000, Math.round(netWorth * 0.5));
  const currentBankDebt = myLoans
    .filter((l) => l.lender_player_id === null)
    .reduce((acc, l) => acc + l.remaining, 0);
  const availableCredit = Math.max(0, creditLimit - currentBankDebt);

  function playerName(id: string | null) {
    if (!id) return "Banco / Cidade";
    const pl = players.find((p) => p.id === id);
    return pl ? `${pl.avatar_emoji} ${pl.display_name}` : "Jogador";
  }

  async function handleTakeLoan() {
    setBusy("loan");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("take_bank_loan", {
        p_game_id: game.id,
        p_amount: loanAmount,
      });
      if (error) throw error;
      onLoanUpdated(data as Loan);
      onToast("success", `Empréstimo de ${formatMoney(loanAmount)} creditado!`);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro no empréstimo.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRepayLoan(loanId: string) {
    setBusy(`repay-${loanId}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("repay_loan", {
        p_loan_id: loanId,
      });
      if (error) throw error;
      onLoanUpdated(data as Loan);
      onToast("success", "Dívida quitada! (+2 Reputação)");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao quitar.");
    } finally {
      setBusy(null);
    }
  }

  async function handleToggleMortgage(tileIndex: number) {
    setBusy(`mort-${tileIndex}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("toggle_mortgage", {
        p_game_id: game.id,
        p_tile_index: tileIndex,
      });
      if (error) throw error;
      const updated = data as Property;
      onPropertyUpdated(updated);
      onToast(
        "success",
        updated.is_mortgaged
          ? "Imóvel hipotecado — dinheiro creditado!"
          : "Hipoteca resgatada!"
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro na hipoteca.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateAuction(e: React.FormEvent) {
    e.preventDefault();
    setBusy("create-auction");
    try {
      const supabase = createClient();
      const selected =
        auctionableTiles.find((t) => t.index === aucTile)?.index ??
        auctionableTiles[0]?.index;
      if (selected === undefined) {
        throw new Error("Nenhum imóvel disponível para leiloar.");
      }
      const { data, error } = await supabase.rpc("create_auction", {
        p_game_id: game.id,
        p_tile_index: selected,
        p_kind: aucKind,
        p_starting_price: aucPrice ? Number(aucPrice) : null,
        p_duration_seconds: Math.min(300, Math.max(60, aucMinutes * 60)),
      });
      if (error) throw error;
      onAuctionUpdated(data as Auction);
      setShowNewAuction(false);
      setAucPrice("");
      onToast("success", "Leilão aberto para toda a sala!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao criar leilão.");
    } finally {
      setBusy(null);
    }
  }

  function getEffectiveBidAmount(auction: Auction): number {
    const raw = bidInputs[auction.id];
    if (raw && Number(raw) > 0) return Number(raw);
    if (auction.kind === "sealed") {
      return Math.max(100, auction.starting_price || 100);
    }
    return Math.max(
      auction.starting_price || 100,
      auction.current_bid > 0 ? auction.current_bid + 200 : auction.starting_price || 200
    );
  }

  async function handleBid(auction: Auction) {
    setBusy(`bid-${auction.id}`);
    try {
      const supabase = createClient();
      const amount =
        auction.kind === "dutch" ? null : getEffectiveBidAmount(auction);

      const { error } = await supabase.rpc("place_bid", {
        p_auction: auction.id,
        p_amount: amount,
      });
      if (error) throw error;
      onToast(
        "success",
        auction.kind === "dutch"
          ? "Imóvel arrematado!"
          : auction.kind === "sealed"
          ? "Lance secreto registrado!"
          : `Lance de ${formatMoney(amount ?? 0)} enviado!`
      );
      setBidInputs((prev) => ({ ...prev, [auction.id]: "" }));
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro no lance.");
    } finally {
      setBusy(null);
    }
  }

  async function handleVoteCloseAuction(auction: Auction) {
    setBusy(`vote-close-${auction.id}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("vote_close_auction", {
        p_auction: auction.id,
      });
      if (error) throw error;
      const res = data as {
        settled?: boolean;
        winner?: string | null;
        votes?: number;
        needed?: number;
      };
      if (res.settled) {
        onAuctionUpdated({ ...auction, settled: true });
        onToast(
          "success",
          res.winner
            ? `Leilão encerrado! Arrematado por ${res.winner}.`
            : "Leilão encerrado sem lances — imóvel voltou para o jogo!"
        );
      } else {
        onToast(
          "info",
          `Voto registrado para encerrar (${res.votes}/${res.needed}).`
        );
      }
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao votar.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSettleAuction(auction: Auction, forceEarly: boolean) {
    setBusy(`settle-${auction.id}`);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("settle_auction", {
        p_auction: auction.id,
        p_force_early: forceEarly,
      });
      if (error) throw error;
      onAuctionUpdated({ ...auction, settled: true });
      onToast("success", "Leilão encerrado e liquidado!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao encerrar.");
    } finally {
      setBusy(null);
    }
  }

  async function handleProposeContract(e: React.FormEvent) {
    e.preventDefault();
    setBusy("propose");
    try {
      const target = targetId || otherPlayers[0]?.id;
      if (!target) throw new Error("Precisa de outro jogador na sala.");

      const terms: Record<string, unknown> =
        contractKind === "property_sale"
          ? {
              tile_index:
                myProperties.find((p) => p.tile_index === contractTile)
                  ?.tile_index ?? myProperties[0]?.tile_index,
              price: contractMoney,
            }
          : contractKind === "rent_waiver"
          ? { price: contractMoney, days: waiverDays }
          : { amount: contractMoney };

      if (contractKind === "property_sale" && terms.tile_index === undefined) {
        throw new Error("Você precisa ter pelo menos um imóvel para vender.");
      }

      const supabase = createClient();
      const { data, error } = await supabase.rpc("propose_contract", {
        p_game_id: game.id,
        p_target_player_id: target,
        p_kind: contractKind,
        p_is_formal: contractKind === "friend_loan" ? isFormal : true,
        p_terms: terms,
      });
      if (error) throw error;
      onContractUpdated(data as Contract);
      setShowNewContract(false);
      onToast("success", "Proposta enviada!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao propor.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRespondContract(contractId: string, accept: boolean) {
    setBusy(`resp-${contractId}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("respond_contract", {
        p_contract_id: contractId,
        p_accept: accept,
      });
      if (error) throw error;
      onContractUpdated(data as Contract);
      onToast("success", accept ? "Acordo fechado!" : "Proposta recusada.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao responder.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCounterContract(contractId: string, currentPrice: number) {
    const raw = Number(counterInputs[contractId]);
    const newPrice = raw > 0 ? raw : Math.round(currentPrice * 1.15);
    setBusy(`counter-${contractId}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("counter_contract", {
        p_contract_id: contractId,
        p_new_price: newPrice,
      });
      if (error) throw error;
      onContractUpdated(data as Contract);
      setCounterInputs((prev) => ({ ...prev, [contractId]: "" }));
      onToast("success", `Contra-proposta de ${formatMoney(newPrice)} enviada!`);
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Erro ao enviar contra-proposta."
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleResolveInformal(contractId: string, honor: boolean) {
    setBusy(`inf-${contractId}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("resolve_informal_contract", {
        p_contract_id: contractId,
        p_honor: honor,
      });
      if (error) throw error;
      onContractUpdated(data as Contract);
      onToast(
        honor ? "success" : "info",
        honor
          ? "Palavra honrada! (+3 Reputação)"
          : "Você deu calote! (-10 Reputação)"
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro no acordo.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateCompany(e: React.FormEvent) {
    e.preventDefault();
    setBusy("ipo");
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("create_company", {
        p_game_id: game.id,
        p_name: compName.trim(),
        p_ticker: compTicker.trim().toUpperCase(),
      });
      if (error) throw error;
      onCompanyUpdated(data as Company);
      setCompName("");
      setCompTicker("");
      onToast("success", "IPO lançado na Bolsa de Valores! (+4 Influência)");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro ao abrir empresa.");
    } finally {
      setBusy(null);
    }
  }

  async function handleTradeShares(companyId: string, side: "buy" | "sell") {
    const qty = Math.max(1, tradeQty[companyId] ?? 5);
    setBusy(`trade-${companyId}-${side}`);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trade_shares", {
        p_company_id: companyId,
        p_quantity: qty,
        p_side: side,
      });
      if (error) throw error;
      const res = data as { total?: number; new_price?: number };
      onToast(
        "success",
        `${side === "buy" ? "Comprou" : "Vendeu"} ${qty} ações (${formatMoney(res.total ?? 0)}) • Nova cotação: ${formatMoney(res.new_price ?? 100)}`
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Erro na operação.");
    } finally {
      setBusy(null);
    }
  }

  function formatCountdown(endsAt: string) {
    const diff = Math.max(0, Math.floor((new Date(endsAt).getTime() - nowMs) / 1000));
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    return {
      diff,
      label: `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`,
    };
  }

  function computeDutchPrice(a: Auction) {
    const elapsed = Math.max(0, (nowMs - new Date(a.created_at).getTime()) / 1000);
    const ratio = Math.min(1, elapsed / Math.max(1, a.duration_seconds || 300));
    return Math.max(
      a.min_price,
      Math.round(a.starting_price - (a.starting_price - a.min_price) * ratio)
    );
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-slate-900/75 backdrop-blur p-3.5 space-y-3 shadow-xl text-xs">
      {/* Sub-abas do Mercado */}
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-950/90 p-1 border border-white/5 text-[11px]">
        <button
          type="button"
          onClick={() => setSubTab("bank")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "bank"
              ? "bg-emerald-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Landmark className="h-3 w-3" />
          Banco
        </button>
        <button
          type="button"
          onClick={() => setSubTab("auctions")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "auctions"
              ? "bg-amber-500 text-slate-950"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Gavel className="h-3 w-3" />
          Leilões
          {activeAuctions.length > 0 && (
            <span className="rounded-full bg-black/25 px-1 text-[9px]">
              {activeAuctions.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab("contracts")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "contracts"
              ? "bg-sky-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <Handshake className="h-3 w-3" />
          Acordos
          {pendingForMe.length > 0 && (
            <span className="rounded-full bg-red-500 text-white px-1 text-[9px]">
              {pendingForMe.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab("exchange")}
          className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold transition cursor-pointer ${
            subTab === "exchange"
              ? "bg-violet-600 text-white"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <TrendingUp className="h-3 w-3" />
          Bolsa
        </button>
      </div>

      {/* ==================== 1. BANCO & HIPOTECA ==================== */}
      {subTab === "bank" && (
        <div className="space-y-3">
          {/* Empréstimo Bancário */}
          <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-white">
                Empréstimo Bancário (8%)
              </span>
              <span className="text-[11px] text-emerald-300 font-bold">
                Disp: {formatMoney(availableCredit)}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Limite de 50% do patrimônio (mín. R$ 5.000). Parcela descontada
              automaticamente ao passar no Início.
            </p>

            <div className="flex gap-1.5">
              {[1000, 2500, 5000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setLoanAmount(v)}
                  className={`flex-1 rounded-lg border py-1 text-[11px] font-bold cursor-pointer ${
                    loanAmount === v
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-slate-900 text-slate-300"
                  }`}
                >
                  {formatMoney(v)}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="number"
                min={500}
                step={500}
                value={loanAmount}
                onChange={(e) => setLoanAmount(Number(e.target.value))}
                className="w-28 rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
              />
              <button
                type="button"
                onClick={handleTakeLoan}
                disabled={busy !== null || availableCredit < 500}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 py-1.5 font-extrabold text-white cursor-pointer"
              >
                {busy === "loan" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Pegar Empréstimo
              </button>
            </div>
          </div>

          {/* Minhas Dívidas Ativas */}
          {myLoans.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Suas dívidas ativas ({myLoans.length})
              </p>
              {myLoans.map((l) => (
                <div
                  key={l.id}
                  className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-bold text-white">
                      Restante: {formatMoney(l.remaining)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Credor: {playerName(l.lender_player_id)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRepayLoan(l.id)}
                    disabled={busy !== null}
                    className="rounded-lg bg-amber-400 hover:bg-amber-300 px-2.5 py-1 font-extrabold text-slate-950 cursor-pointer"
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Hipoteca de Imóveis */}
          <div className="space-y-1.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Hipoteca de Imóveis (levanta 50%, resgata por 55%)
            </p>
            {myProperties.length === 0 ? (
              <p className="text-[11px] text-slate-500 py-2">
                Compre imóveis no tabuleiro para poder hipotecar quando precisar
                de caixa rápido.
              </p>
            ) : (
              <div className="space-y-1.5">
                {myProperties.map((p) => {
                  const tile = BOARD_TILES[p.tile_index];
                  const val = Math.round(tile.price * (p.is_mortgaged ? 0.55 : 0.5));
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-white/10 bg-slate-950/65 p-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">
                          {tile.emoji} {tile.name}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {p.is_mortgaged
                            ? "Hipotecado (sem aluguel)"
                            : "Ativo"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleMortgage(p.tile_index)}
                        disabled={busy !== null}
                        className={`shrink-0 rounded-lg px-2.5 py-1 font-bold cursor-pointer ${
                          p.is_mortgaged
                            ? "bg-sky-600 hover:bg-sky-500 text-white"
                            : "border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        {p.is_mortgaged
                          ? `Resgatar (${formatMoney(val)})`
                          : `Hipotecar (+${formatMoney(val)})`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 2. LEILÕES ==================== */}
      {subTab === "auctions" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              Duração máx. 5 min (pode encerrar antes)
            </span>
            <button
              type="button"
              onClick={() => setShowNewAuction((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 px-2.5 py-1 font-extrabold text-slate-950 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Abrir Leilão
            </button>
          </div>

          {showNewAuction && (
            <form
              onSubmit={handleCreateAuction}
              className="rounded-2xl border border-amber-500/30 bg-slate-950/85 p-3 space-y-2.5"
            >
              <p className="font-extrabold text-amber-300">Novo Leilão</p>

              <select
                value={aucTile}
                onChange={(e) => setAucTile(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
              >
                {auctionableTiles.map((t) => (
                  <option key={t.index} value={t.index}>
                    #{t.index} {t.name} ({formatMoney(t.price)})
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ["english", "Inglês"],
                    ["dutch", "Holandês"],
                    ["sealed", "Fechado"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setAucKind(k)}
                    className={`rounded-lg border py-1 font-bold cursor-pointer ${
                      aucKind === k
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-white/10 bg-slate-900 text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="Preço inicial (opcional)"
                  value={aucPrice}
                  onChange={(e) => setAucPrice(e.target.value)}
                  className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
                />
                <select
                  value={aucMinutes}
                  onChange={(e) => setAucMinutes(Number(e.target.value))}
                  className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
                >
                  {[1, 2, 3, 4, 5].map((m) => (
                    <option key={m} value={m}>
                      Até {m} min
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={busy !== null || auctionableTiles.length === 0}
                className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 py-2 font-extrabold text-slate-950 cursor-pointer"
              >
                Lançar no Pregão
              </button>
            </form>
          )}

          {activeAuctions.length === 0 ? (
            <p className="text-center text-slate-500 py-6">
              Nenhum leilão aberto agora. Você pode leiloar um imóvel seu (ou o
              anfitrião pode leiloar um terreno livre).
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeAuctions.map((a) => {
                const tile = BOARD_TILES[a.tile_index];
                const { diff, label } = formatCountdown(a.ends_at);
                const dutchPrice = a.kind === "dutch" ? computeDutchPrice(a) : 0;
                const isSeller = Boolean(me && a.seller_id === me.id);
                const votesList = a.close_votes ?? [];
                const alreadyVotedClose = Boolean(me && votesList.includes(me.id));
                const humanCount = Math.max(1, players.filter((p) => !p.is_bot).length);
                const neededVotes = Math.floor(humanCount / 2) + 1;

                return (
                  <div
                    key={a.id}
                    className="rounded-2xl border border-amber-500/25 bg-slate-950/75 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-extrabold text-white">
                          {tile.emoji} {tile.name}
                        </p>
                        <p className="text-[10px] text-amber-300 font-bold uppercase">
                          {a.kind === "english"
                            ? "Leilão Inglês (sobe)"
                            : a.kind === "dutch"
                            ? "Leilão Holandês (cai até alguém aceitar)"
                            : "Lance Fechado (secreto)"}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 border border-white/10 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                        <Clock className="h-3 w-3" />
                        {label}
                      </span>
                    </div>

                    {a.kind === "english" && (
                      <p className="text-[11px] text-slate-300">
                        {a.leader_id ? (
                          <>
                            Maior lance:{" "}
                            <strong className="text-emerald-300">
                              {formatMoney(a.current_bid)}
                            </strong>{" "}
                            ({playerName(a.leader_id)})
                          </>
                        ) : (
                          <>
                            Lance inicial:{" "}
                            <strong className="text-amber-300">
                              {formatMoney(a.starting_price)}
                            </strong>{" "}
                            (sem lances ainda)
                          </>
                        )}
                      </p>
                    )}

                    {a.kind === "dutch" && (
                      <p className="text-[11px] text-slate-300">
                        Preço caindo agora:{" "}
                        <strong className="text-amber-300 text-sm">
                          {formatMoney(dutchPrice)}
                        </strong>
                      </p>
                    )}

                    {a.kind === "sealed" && (
                      <p className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Lock className="h-3 w-3 text-sky-400" />
                        Lances secretos (mín. {formatMoney(a.starting_price)}).
                      </p>
                    )}

                    {diff > 0 && !isSeller && (
                      <div className="flex gap-1.5">
                        {a.kind !== "dutch" && (
                          <input
                            type="number"
                            placeholder={
                              a.kind === "sealed" || !a.leader_id
                                ? `>= ${a.starting_price}`
                                : `> ${a.current_bid}`
                            }
                            value={bidInputs[a.id] ?? ""}
                            onChange={(e) =>
                              setBidInputs((prev) => ({
                                ...prev,
                                [a.id]: e.target.value,
                              }))
                            }
                            className="w-28 rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleBid(a)}
                          disabled={busy !== null}
                          className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-1.5 px-2 font-extrabold text-white cursor-pointer"
                        >
                          {a.kind === "dutch"
                            ? `Arrematar (${formatMoney(dutchPrice)})`
                            : a.kind === "sealed"
                            ? `Enviar Lance Secreto (${formatMoney(getEffectiveBidAmount(a))})`
                            : `Dar Lance (${formatMoney(getEffectiveBidAmount(a))})`}
                        </button>
                      </div>
                    )}

                    {diff === 0 ? (
                      <button
                        type="button"
                        onClick={() => handleSettleAuction(a, false)}
                        disabled={busy !== null}
                        className="w-full rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 py-1.5 font-bold text-amber-200 cursor-pointer"
                      >
                        Finalizar Leilão
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleVoteCloseAuction(a)}
                        disabled={busy !== null || alreadyVotedClose}
                        className={`w-full rounded-xl border py-1.5 font-bold transition cursor-pointer ${
                          alreadyVotedClose
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 opacity-80"
                            : "border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200"
                        }`}
                      >
                        {alreadyVotedClose
                          ? `✓ Você votou p/ encerrar (${votesList.length}/${neededVotes})`
                          : `🗳️ Votar p/ encerrar (${votesList.length}/${neededVotes})`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. CONTRATOS & TROCAS ==================== */}
      {subTab === "contracts" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              Venda, isenção de aluguel e empréstimos
            </span>
            <button
              type="button"
              onClick={() => setShowNewContract((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-500 px-2.5 py-1 font-extrabold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Propor Acordo
            </button>
          </div>

          {showNewContract && (
            <form
              onSubmit={handleProposeContract}
              className="rounded-2xl border border-sky-500/30 bg-slate-950/85 p-3 space-y-2.5"
            >
              <p className="font-extrabold text-sky-300">Nova Proposta</p>

              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
              >
                <option value="">Escolha um jogador...</option>
                {otherPlayers.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.avatar_emoji} {pl.display_name}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ["property_sale", "Vender Imóvel"],
                    ["rent_waiver", "Isenção Aluguel"],
                    ["friend_loan", "Emprestar R$"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setContractKind(k)}
                    className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                      contractKind === k
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-white/10 bg-slate-900 text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {contractKind === "property_sale" && (
                <select
                  value={contractTile}
                  onChange={(e) => setContractTile(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
                >
                  {myProperties.map((p) => {
                    const t = BOARD_TILES[p.tile_index];
                    return (
                      <option key={p.id} value={p.tile_index}>
                        {t.emoji} {t.name}
                      </option>
                    );
                  })}
                </select>
              )}

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={contractMoney}
                  onChange={(e) => setContractMoney(Number(e.target.value))}
                  placeholder="Valor (R$)"
                  className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                />
                {contractKind === "rent_waiver" && (
                  <input
                    type="number"
                    min={1}
                    max={21}
                    value={waiverDays}
                    onChange={(e) => setWaiverDays(Number(e.target.value))}
                    placeholder="Dias"
                    className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono"
                  />
                )}
                {contractKind === "friend_loan" && (
                  <button
                    type="button"
                    onClick={() => setIsFormal((v) => !v)}
                    className={`rounded-xl border px-2 py-1.5 font-bold cursor-pointer ${
                      isFormal
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                        : "border-red-400/40 bg-red-500/15 text-red-200"
                    }`}
                  >
                    {isFormal ? "📜 Formal" : "🤫 De Boca"}
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={busy !== null || otherPlayers.length === 0}
                className="w-full rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 py-2 font-extrabold text-white cursor-pointer"
              >
                Enviar Proposta
              </button>
            </form>
          )}

          {/* Lista de contratos pendentes e ativos */}
          {activeContracts.length === 0 ? (
            <p className="text-center text-slate-500 py-6">
              Nenhum contrato ativo ou pendente. Negocie com seus amigos!
            </p>
          ) : (
            <div className="space-y-2">
              {activeContracts.map((c) => {
                const isRecipient = me && c.party_b === me.id;
                const title =
                  c.kind === "property_sale"
                    ? `Venda de ${BOARD_TILES[Number(c.terms.tile_index ?? 0)]?.name ?? "Imóvel"} por ${formatMoney(Number(c.terms.price ?? 0))}`
                    : c.kind === "property_offer"
                    ? `💰 Oferta por ${BOARD_TILES[Number(c.terms.tile_index ?? 0)]?.name ?? "Imóvel"}: ${formatMoney(Number(c.terms.price ?? 0))}`
                    : c.kind === "rent_waiver"
                    ? `Isenção de aluguel (${Number(c.terms.days ?? 3)}d) • ${formatMoney(Number(c.terms.price ?? 0))}`
                    : `${c.is_formal ? "Empréstimo Formal" : "Empréstimo de Boca"} de ${formatMoney(Number(c.terms.amount ?? 0))}`;

                return (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-white/10 bg-slate-950/75 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                          <span>{title}</span>
                          {Boolean(c.terms.is_counter) && (
                            <span className="rounded-full bg-sky-500/20 border border-sky-400/30 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-300">
                              💬 Contra-proposta
                            </span>
                          )}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          De {playerName(c.party_a)} → {playerName(c.party_b)}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          c.status === "pending"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {c.status === "pending" ? "Pendente" : "Ativo"}
                      </span>
                    </div>

                    {c.status === "pending" && isRecipient && (
                      <div className="space-y-1.5">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleRespondContract(c.id, true)}
                            disabled={busy !== null}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-1.5 font-extrabold text-white cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" /> Aceitar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondContract(c.id, false)}
                            disabled={busy !== null}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 py-1.5 font-bold text-red-200 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" /> Recusar
                          </button>
                        </div>

                        {(c.kind === "property_offer" ||
                          c.kind === "property_sale") && (
                          <div className="flex gap-1.5 pt-1 border-t border-white/10">
                            <input
                              type="number"
                              min={100}
                              step={100}
                              value={counterInputs[c.id] ?? ""}
                              onChange={(e) =>
                                setCounterInputs((prev) => ({
                                  ...prev,
                                  [c.id]: e.target.value,
                                }))
                              }
                              placeholder={`Novo valor (ex: ${Math.round(
                                Number(c.terms.price ?? 1000) *
                                  (c.kind === "property_offer" ? 1.2 : 0.85)
                              )})`}
                              className="flex-1 rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleCounterContract(
                                  c.id,
                                  Number(c.terms.price ?? 1000)
                                )
                              }
                              disabled={busy !== null}
                              className="shrink-0 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 text-[11px] font-extrabold text-sky-200 cursor-pointer"
                            >
                              💬 Contra-propor
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {c.status === "active" && !c.is_formal && isRecipient && (
                      <div className="flex gap-2 pt-1 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => handleResolveInformal(c.id, true)}
                          disabled={busy !== null}
                          className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-1.5 font-bold text-white cursor-pointer"
                        >
                          Honrar (+3 Rep)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveInformal(c.id, false)}
                          disabled={busy !== null}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 py-1.5 font-bold text-red-200 cursor-pointer"
                        >
                          <AlertTriangle className="h-3 w-3" /> Calote (-10 Rep)
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {/* ==================== 4. BOLSA DE VALORES ==================== */}
      {subTab === "exchange" && (
        <div className="space-y-3">
          <form
            onSubmit={handleCreateCompany}
            className="rounded-2xl border border-violet-500/30 bg-slate-950/80 p-3 space-y-2"
          >
            <p className="font-extrabold text-violet-300">
              📈 Abrir Empresa na Bolsa (IPO • R$ 4.000)
            </p>
            <div className="grid grid-cols-[1fr_92px] gap-1.5">
              <input
                type="text"
                required
                placeholder="Nome (ex: LucroTech)"
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
                className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-white"
              />
              <input
                type="text"
                required
                maxLength={6}
                placeholder="LUCR3"
                value={compTicker}
                onChange={(e) => setCompTicker(e.target.value.toUpperCase())}
                className="rounded-xl border border-white/10 bg-slate-900 px-2 py-1.5 text-center font-mono uppercase text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy !== null}
              className="w-full rounded-xl bg-violet-600 hover:bg-violet-500 py-1.5 font-extrabold text-white cursor-pointer"
            >
              Lançar IPO (você fica com 60 ações)
            </button>
          </form>

          {companies.length === 0 ? (
            <p className="text-center text-slate-500 py-5">
              Nenhuma empresa listada na Bolsa ainda. Seja o primeiro a abrir
              capital!
            </p>
          ) : (
            <div className="space-y-2">
              {companies.map((c) => {
                const myShares =
                  shareholdings.find(
                    (s) => s.company_id === c.id && s.player_id === me?.id
                  )?.shares ?? 0;
                const qty = tradeQty[c.id] ?? 5;

                return (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-white/10 bg-slate-950/75 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-extrabold text-white">
                          <span className="font-mono text-violet-300 mr-1.5">
                            {c.ticker}
                          </span>
                          {c.name}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Suas ações: <strong className="text-white">{myShares}</strong>{" "}
                          • Livres: {c.available_shares}/{c.total_shares}
                        </p>
                      </div>
                      <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2 py-1 font-mono font-extrabold text-emerald-300">
                        {formatMoney(c.share_price)}
                      </span>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={qty}
                        onChange={(e) =>
                          setTradeQty((prev) => ({
                            ...prev,
                            [c.id]: Number(e.target.value),
                          }))
                        }
                        className="w-16 rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-center font-mono text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleTradeShares(c.id, "buy")}
                        disabled={busy !== null || c.available_shares < 1}
                        className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 py-1 font-bold text-white cursor-pointer"
                      >
                        Comprar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTradeShares(c.id, "sell")}
                        disabled={busy !== null || myShares < 1}
                        className="flex-1 rounded-lg border border-red-500/35 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-40 py-1 font-bold text-red-200 cursor-pointer"
                      >
                        Vender
                      </button>
                    </div>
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
