import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import LobbyClient from "@/components/LobbyClient";
import type { Game } from "@/lib/game/types";

export const dynamic = "force-dynamic";

export default async function LobbyPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, avatar_color, avatar_emoji")
    .eq("id", user.id)
    .maybeSingle();

  const { data: games } = await supabase
    .from("games")
    .select("*")
    .order("created_at", { ascending: false });

  return (
    <LobbyClient
      currentUserId={user.id}
      userEmail={user.email ?? ""}
      displayName={profile?.display_name ?? user.email?.split("@")[0] ?? "Cidadão"}
      avatarEmoji={profile?.avatar_emoji ?? "🎩"}
      initialGames={(games ?? []) as Game[]}
    />
  );
}
