import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import GameRoomClient from "@/components/GameRoomClient";
import type {
  Auction,
  ChatMessage,
  Contract,
  Game,
  GameEvent,
  Loan,
  Player,
  Property,
} from "@/lib/game/types";

interface GamePageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export default async function GamePage({ params }: GamePageProps) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [
    gameRes,
    playersRes,
    propsRes,
    eventsRes,
    messagesRes,
    auctionsRes,
    loansRes,
    contractsRes,
  ] = await Promise.all([
    supabase.from("games").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("players")
      .select("*")
      .eq("game_id", id)
      .order("turn_order", { ascending: true }),
    supabase.from("properties").select("*").eq("game_id", id),
    supabase
      .from("events")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("messages")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: true })
      .limit(80),
    supabase
      .from("auctions")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("loans")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("contracts")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  if (!gameRes.data) {
    redirect("/lobby");
  }

  return (
    <GameRoomClient
      initialGame={gameRes.data as Game}
      initialPlayers={(playersRes.data ?? []) as Player[]}
      initialProperties={(propsRes.data ?? []) as Property[]}
      initialEvents={(eventsRes.data ?? []) as GameEvent[]}
      initialMessages={(messagesRes.data ?? []) as ChatMessage[]}
      initialAuctions={(auctionsRes.data ?? []) as Auction[]}
      initialLoans={(loansRes.data ?? []) as Loan[]}
      initialContracts={(contractsRes.data ?? []) as Contract[]}
      currentUserId={user.id}
    />
  );
}
