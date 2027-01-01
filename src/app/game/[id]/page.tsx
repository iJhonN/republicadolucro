import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import GameRoomClient from "@/components/GameRoomClient";
import type {
  Auction,
  ChatMessage,
  Company,
  Contract,
  CourtCase,
  Election,
  Evidence,
  Game,
  GameEvent,
  Loan,
  Player,
  Property,
  Proposal,
  Shareholding,
  TaxLaws,
  Tender,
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
    electionsRes,
    lawsRes,
    tendersRes,
    evidenceRes,
    casesRes,
    companiesRes,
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
    supabase
      .from("elections")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("laws").select("*").eq("game_id", id).maybeSingle(),
    supabase
      .from("tenders")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("evidence")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("cases")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("companies")
      .select("*")
      .eq("game_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  if (!gameRes.data) {
    redirect("/lobby");
  }

  const tenderIds = ((tendersRes.data ?? []) as Tender[]).map((t) => t.id);
  const companyIds = ((companiesRes.data ?? []) as Company[]).map((c) => c.id);

  const [proposalsRes, shareholdingsRes] = await Promise.all([
    tenderIds.length > 0
      ? supabase.from("proposals").select("*").in("tender_id", tenderIds)
      : Promise.resolve({ data: [] }),
    companyIds.length > 0
      ? supabase.from("shareholdings").select("*").in("company_id", companyIds)
      : Promise.resolve({ data: [] }),
  ]);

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
      initialElections={(electionsRes.data ?? []) as Election[]}
      initialLaws={(lawsRes.data as TaxLaws | null) ?? null}
      initialTenders={(tendersRes.data ?? []) as Tender[]}
      initialProposals={(proposalsRes.data ?? []) as Proposal[]}
      initialEvidence={(evidenceRes.data ?? []) as Evidence[]}
      initialCases={(casesRes.data ?? []) as CourtCase[]}
      initialCompanies={(companiesRes.data ?? []) as Company[]}
      initialShareholdings={(shareholdingsRes.data ?? []) as Shareholding[]}
      currentUserId={user.id}
    />
  );
}
