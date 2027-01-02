import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import LobbyClient from "@/components/LobbyClient";
import type { FriendItem, Game, GameInvite, PublicGame } from "@/lib/game/types";

export const dynamic = "force-dynamic";

export default async function LobbyPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [profileRes, gamesRes, publicRes, friendsRes, invitesRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("display_name, avatar_color, avatar_emoji, friend_code")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("games")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.rpc("list_public_games"),
      supabase.rpc("list_friends"),
      supabase.rpc("list_game_invites"),
    ]);

  const profile = profileRes.data;

  return (
    <LobbyClient
      currentUserId={user.id}
      userEmail={user.email ?? ""}
      displayName={
        profile?.display_name ?? user.email?.split("@")[0] ?? "Cidadão"
      }
      avatarEmoji={profile?.avatar_emoji ?? "🎩"}
      friendCode={profile?.friend_code ?? ""}
      initialGames={(gamesRes.data ?? []) as Game[]}
      initialPublicGames={(publicRes.data ?? []) as PublicGame[]}
      initialFriends={(friendsRes.data ?? []) as FriendItem[]}
      initialInvites={(invitesRes.data ?? []) as GameInvite[]}
    />
  );
}
