export type Locale = "vi" | "en";

export const REASON_CODE_TRANSLATIONS: Record<string, { vi: string; en: string }> = {
  HIGH_ENERGY_DEEP_WORK: {
    vi: "Năng lượng cao: phù hợp phiên Deep Work dài.",
    en: "High energy: suited for a deep work block.",
  },
  MEDIUM_ENERGY_STANDARD_BLOCK: {
    vi: "Năng lượng vừa: nhịp Pomodoro 25 phút là phù hợp.",
    en: "Steady energy: a 25-minute Pomodoro block fits well.",
  },
  LOW_ENERGY_SHORT_START: {
    vi: "Năng lượng hôm nay đang thấp. Bắt đầu bằng một phiên ngắn để dễ lấy lại nhịp.",
    en: "Your energy is low today. Start with a shorter block to rebuild momentum.",
  },
  ENERGY_UNKNOWN: {
    vi: "Chưa có thông tin năng lượng hôm nay. Dùng thời lượng mặc định.",
    en: "No energy check-in today. Using the default duration.",
  },
  HISTORICALLY_RELIABLE_DURATION: {
    vi: "Thời lượng này phù hợp với những phiên tập trung hợp lệ gần đây của bạn.",
    en: "This duration is based on your recent valid focus sessions.",
  },
  INSUFFICIENT_HISTORY: {
    vi: "Chưa đủ lịch sử phiên tập trung cá nhân. Dùng quy tắc mặc định.",
    en: "Not enough personal focus history yet. Using default rules.",
  },
  ACTIVE_SESSION_PRESENT: {
    vi: "Đang có phiên tập trung. Kết thúc phiên hiện tại trước khi bắt đầu phiên mới.",
    en: "A focus session is already active. Finish it before starting a new one.",
  },
  NO_TASK_CANDIDATE: {
    vi: "Không có nhiệm vụ khả dụng. Bạn có thể tập trung tự do.",
    en: "No actionable tasks. You can run a free-focus block.",
  },
  TASK_OVERDUE: {
    vi: "Nhiệm vụ đã quá hạn.",
    en: "Task is overdue.",
  },
  TASK_DUE_SOON: {
    vi: "Nhiệm vụ sắp đến hạn.",
    en: "Task is due soon.",
  },
  TASK_HIGH_PRIORITY: {
    vi: "Nhiệm vụ có độ ưu tiên cao.",
    en: "Task has high priority.",
  },
  TASK_IN_TODAY_PLAN: {
    vi: "Nhiệm vụ thuộc kế hoạch hôm nay.",
    en: "Task is in today's plan.",
  },
  TASK_DURATION_FIT: {
    vi: "Thời lượng gợi ý khớp với yêu cầu của nhiệm vụ.",
    en: "Suggested duration fits the task requirement.",
  },
  NO_VALID_DURATION: {
    vi: "Ngưỡng thời gian tối thiểu vượt quá giới hạn tối đa. Không có gợi ý hợp lệ.",
    en: "Minimum valid duration exceeds the maximum. No valid recommendation.",
  },
  ADAPTED_FOR_COMPLETION_RATE: {
    vi: "Điều chỉnh theo tỉ lệ hoàn thành phiên gần đây.",
    en: "Adjusted for recent session completion rate.",
  },
  ADAPTED_FOR_INTERRUPTIONS: {
    vi: "Điều chỉnh vì có nhiều gián đoạn gần đây.",
    en: "Adjusted for recent interruptions.",
  },
};

export function translateReasonCode(code: string, locale: Locale): string {
  const entry = REASON_CODE_TRANSLATIONS[code];
  if (!entry) return code;
  return locale === "vi" ? entry.vi : entry.en;
}