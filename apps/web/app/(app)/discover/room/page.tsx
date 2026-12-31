import { GateBuddySanctuaryRoom } from "@/components/domain/gatebuddy-sanctuary-room";
import { getActiveSession } from "@/lib/data/focus";
import { todayIso } from "@/lib/data/format";
import { getTodayPlan } from "@/lib/data/planner";
import { getWorkspace } from "@/lib/data/workspace";

export default async function RoomPage() {
  const [workspace, plan, session] = await Promise.all([
    getWorkspace(),
    getTodayPlan(),
    getActiveSession().catch(() => undefined),
  ]);
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <GateBuddySanctuaryRoom
        todayIso={todayIso(workspace.profile.timezone)}
        completedToday={plan?.tasks.filter((t) => t.completedAt).length ?? 0}
        focusStatus={session === undefined ? "error" : session ? "loaded" : "empty"}
        focusSessionStatus={session?.status}
      />
    </main>
  );
}
