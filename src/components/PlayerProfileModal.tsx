"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  ACHIEVEMENT_CATALOG,
  type PlayerProfileData,
} from "@/lib/game/achievements";
import { getErrorMessage } from "@/lib/game/errors";
import {
  Award,
  Check,
  Copy,
  Gamepad2,
  Loader2,
  Lock,
  Sparkles,
  Trophy,
  User,
  X,
} from "lucide-react";

interface PlayerProfileModalProps {
  userId: string | null; // null = fechado; "me" ou uuid = abre o perfil
  onClose: () => void;
}

const TIER_STYLES = {
  bronze: "border-amber-600/40 bg-amber-900/20 text-amber-200",
  silver: "border-slate-300/40 bg-slate-500/15 text-slate-100",
  gold: "border-amber-400/50 bg-amber-500/20 text-amber-200",
  legendary:
    "border-violet-400/60 bg-gradient-to-br from-violet-500/25 to-amber-500/20 text-amber-100",
};

export default function PlayerProfileModal({
  userId,
  onClose,
}: PlayerProfileModalProps) {
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const supabase = createClient();
    supabase
      .rpc("get_player_profile", {
        p_user_id: userId === "me" ? null : userId,
      })
      .then(({ data, error: rpcErr }) => {
        if (cancelled) return;
        if (rpcErr) {
          setError(getErrorMessage(rpcErr, "Não foi possível carregar o perfil."));
        } else {
          setProfile(data as PlayerProfileData);
        }
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId) return null;

  const unlockedMap = new Map<string, string>();
  if (profile?.achievements) {
    for (const a of profile.achievements) {
      unlockedMap.set(a.code, a.unlocked_at);
    }
  }

  const winRate =
    profile && profile.games_played > 0
      ? Math.round((profile.games_won / profile.games_played) * 100)
      : 0;

  function copyCode() {
    if (!profile?.friend_code) return;
    navigator.clipboard.writeText(profile.friend_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0a1122] p-5 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/25 to-amber-500/20 border border-amber-400/35 text-amber-300">
              <User className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black text-white truncate">
                {profile?.display_name ?? "Perfil do Cidadão"}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                {profile?.friend_code && (
                  <button
                    type="button"
                    onClick={copyCode}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    {profile.friend_code}
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                )}
                {profile?.created_at && (
                  <span className="text-[11px] text-slate-400">
                    Desde{" "}
                    {new Date(profile.created_at).toLocaleDateString("pt-BR")}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center text-slate-400 gap-2 text-xs">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando perfil...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
            {error}
          </div>
        ) : profile ? (
          <>
            {/* Estatísticas principais */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-center">
                <Trophy className="h-4 w-4 text-amber-300 mx-auto mb-1" />
                <p className="text-xl font-black text-amber-200">
                  {profile.games_won}
                </p>
                <p className="text-[10px] font-bold uppercase text-amber-300/80">
                  Vitórias
                </p>
              </div>
              <div className="rounded-2xl border border-sky-400/25 bg-sky-500/10 p-3 text-center">
                <Gamepad2 className="h-4 w-4 text-sky-300 mx-auto mb-1" />
                <p className="text-xl font-black text-sky-100">
                  {profile.games_played}
                </p>
                <p className="text-[10px] font-bold uppercase text-sky-300/80">
                  Partidas ({winRate}%)
                </p>
              </div>
              <div className="rounded-2xl border border-violet-400/25 bg-violet-500/10 p-3 text-center">
                <Sparkles className="h-4 w-4 text-violet-300 mx-auto mb-1" />
                <p className="text-xl font-black text-violet-100">
                  {profile.best_legacy}
                </p>
                <p className="text-[10px] font-bold uppercase text-violet-300/80">
                  Recorde Legado
                </p>
              </div>
            </div>

            {/* Conquistas */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Award className="h-3.5 w-3.5 text-amber-400" />
                  Conquistas ({unlockedMap.size}/{ACHIEVEMENT_CATALOG.length})
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ACHIEVEMENT_CATALOG.map((ach) => {
                  const unlockedAt = unlockedMap.get(ach.code);
                  const unlocked = Boolean(unlockedAt);
                  return (
                    <div
                      key={ach.code}
                      className={`rounded-2xl border p-3 flex items-start gap-2.5 transition ${
                        unlocked
                          ? TIER_STYLES[ach.tier]
                          : "border-white/5 bg-slate-950/60 opacity-50 grayscale"
                      }`}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/30 text-lg">
                        {unlocked ? (
                          ach.emoji
                        ) : (
                          <Lock className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-extrabold truncate">
                          {ach.title}
                        </p>
                        <p className="text-[10px] leading-snug opacity-85">
                          {ach.description}
                        </p>
                        {unlockedAt && (
                          <p className="text-[9px] font-mono opacity-70 pt-0.5">
                            Desbloqueada em{" "}
                            {new Date(unlockedAt).toLocaleDateString("pt-BR")}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
