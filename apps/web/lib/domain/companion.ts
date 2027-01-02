export const surfaces = ["island", "mascot", "studio", "widget", "lock", "block", "notification"] as const;
export interface CompanionPrefs {
  sync: boolean;
  cloud: boolean;
  learning: boolean;
  quietStart: number;
  quietEnd: number;
  disabled: string[];
  showTask: boolean;
}
export interface CompanionThread { id: string; title: string; pinned: boolean; updatedAt: number }
export interface CompanionMessage { id: string; role: "assistant" | "user"; text: string; at: number }
export interface CompanionReminder { id: string; text: string; prompt: string }
export interface CompanionMemory { id: string; text: string; threadId: string | null }
export interface CompanionState {
  epoch: number;
  prefs: CompanionPrefs;
  threads: CompanionThread[];
  memories: CompanionMemory[];
}

export function reminderFor(slot: string, vi: boolean): Omit<CompanionReminder, "id"> {
  if (slot === "morning") return vi
    ? {text: "Cùng chọn ba việc quan trọng nhất hôm nay nhé?", prompt: "Lập kế hoạch hôm nay"}
    : {text: "Pick your three priorities for today?", prompt: "Plan my day"};
  if (slot === "evening") return vi
    ? {text: "Bạn muốn nhìn lại ngày hôm nay cùng mình không?", prompt: "Tổng kết hôm nay"}
    : {text: "Ready to look back on your day?", prompt: "Review today"};
  return vi
    ? {text: "Bạn muốn cùng mình chọn bước tiếp theo không?", prompt: "Việc tiếp theo"}
    : {text: "Want a hand picking your next step?", prompt: "What's next?"};
}
