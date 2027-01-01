"use client";

import { formatMoney } from "@/lib/game/board";
import type { WhileAwaySummary } from "@/lib/game/types";
import { Newspaper, TrendingDown, TrendingUp, X } from "lucide-react";

interface WhileAwayModalProps {
  summary: WhileAwaySummary | null;
  inflationRate: number;
  onClose: () => void;
}

export default function WhileAwayModal({
  summary,
  inflationRate,
  onClose,
}: WhileAwayModalProps) {
  if (!summary) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#0d1424] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-gradient-to-r from-sky-500/15 via-slate-900 to-emerald-500/15">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/30 text-sky-300">
              <Newspaper className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">
                Enquanto você estava fora...
              </h2>
              <p className="text-[11px] text-slate-400">
                {summary.event_count} novidade(s) na República • Inflação{" "}
                {Number(inflationRate).toFixed(2)}x
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-slate-800/80 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {/* Resumo financeiro */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3">
              <p className="text-[10px] font-bold uppercase text-emerald-300 flex items-center gap-1">
                <TrendingUp className="h-3.5 w-3.5" /> Aluguéis recebidos
              </p>
              <p className="text-base font-black text-white mt-1">
                +{formatMoney(summary.rent_earned)}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3">
              <p className="text-[10px] font-bold uppercase text-amber-300 flex items-center gap-1">
                <TrendingDown className="h-3.5 w-3.5" /> Aluguéis pagos
              </p>
              <p className="text-base font-black text-white mt-1">
                -{formatMoney(summary.rent_paid)}
              </p>
            </div>
          </div>

          {/* Manchetes recentes */}
          <div className="space-y-2">
            {summary.events.length === 0 ? (
              <p className="text-center text-slate-400 py-4">
                A cidade ficou tranquila enquanto você esteve ausente.
              </p>
            ) : (
              summary.events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-white/5 bg-slate-950/70 p-3 space-y-0.5"
                >
                  <p className="font-bold text-slate-100">{ev.title}</p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {ev.body}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-white/10 bg-slate-950/70">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-extrabold text-white cursor-pointer"
          >
            Continuar na República
          </button>
        </div>
      </div>
    </div>
  );
}
