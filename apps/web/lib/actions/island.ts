"use server";
import { getTodayPlan } from "@/lib/data/planner";
import { getActiveSession } from "@/lib/data/focus";
import { minutesLeft } from "@/lib/domain/island";

export async function canPrompt(id: string) {
  const [plan, session] = await Promise.all([
    getTodayPlan(),
    getActiveSession(),
  ]);
  if (session) return "busy";
  return !!plan?.tasks.some(
    (t) =>
      t.id === id &&
      !t.completedAt &&
      t.status !== "cancelled" &&
      t.status !== "completed" &&
      !minutesLeft(t),
  );
}
