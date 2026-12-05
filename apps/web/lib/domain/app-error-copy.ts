export interface AppErrorCopy {
  eyebrow: string;
  title: string;
  description: string;
  retryLabel: string;
  dashboardLabel: string;
  referenceLabel: string;
  digest: string | null;
}

/**
 * Localized, safe copy for the `(app)` error boundary.
 *
 * Never renders raw `error.message` or stack traces to the client so internal
 * database messages, schema details, or English framework boilerplate cannot
 * leak into the user interface.
 */
export function getAppErrorCopy(locale: "en" | "vi", digest?: string | null): AppErrorCopy {
  const normalizedDigest =
    typeof digest === "string" && digest.trim().length > 0 ? digest.trim() : null;

  if (locale === "vi") {
    return {
      eyebrow: "Đã xảy ra sự cố",
      title: "Không thể tải màn hình này.",
      description:
        "Máy chủ gặp sự cố khi tải dữ liệu cho màn hình này. Vui lòng thử lại hoặc quay về Tổng quan.",
      retryLabel: "Thử lại",
      dashboardLabel: "Về Tổng quan",
      referenceLabel: "Mã tham chiếu:",
      digest: normalizedDigest,
    };
  }

  return {
    eyebrow: "Something broke",
    title: "This screen could not load.",
    description:
      "The server ran into an unexpected error while loading this screen. Please try again or return to the dashboard.",
    retryLabel: "Try again",
    dashboardLabel: "Back to dashboard",
    referenceLabel: "Reference:",
    digest: normalizedDigest,
  };
}
