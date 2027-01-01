import { listTasks } from "@/lib/data/tasks";
import { getTodayPlan } from "@/lib/data/planner";
import { getTaskPriority } from "@/lib/data/task-priority";
import { Roadmap } from "./board";
export default async function Page() {
  const [tasks, plan, priority] = await Promise.all([
    listTasks(),
    getTodayPlan(),
    getTaskPriority(),
  ]);
  return <Roadmap tasks={tasks} plan={plan} priority={priority} />;
}
