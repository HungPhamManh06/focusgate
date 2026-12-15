"use client";

import { Download, HardDriveDownload, Upload } from "lucide-react";
import { useRef } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

const BACKUP_PREFIXES = ["focusgate:", "focusgate-"];

export function PersonalBackupCard() {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  function handleExport() {
    try {
      const data: Record<string, string> = {};
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (BACKUP_PREFIXES.some((p) => key.startsWith(p))) {
          const val = window.localStorage.getItem(key);
          if (val !== null) data[key] = val;
        }
      }
      const payload = {
        app: "FocusGate Personal Life OS",
        exportedAt: new Date().toISOString(),
        keysCount: Object.keys(data).length,
        localStorage: data,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `focusgate-personal-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.push(
        "success",
        isVi
          ? `Đã xuất bản sao lưu cá nhân (${payload.keysCount} mục dữ liệu).`
          : `Exported personal backup (${payload.keysCount} entries).`,
      );
    } catch {
      toast.push(
        "error",
        isVi ? "Không thể xuất file sao lưu." : "Could not export backup file.",
      );
    }
  }

  async function handleImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { localStorage?: Record<string, unknown> };
      if (!parsed || typeof parsed.localStorage !== "object" || !parsed.localStorage) {
        toast.push(
          "error",
          isVi ? "File sao lưu không đúng định dạng FocusGate." : "Invalid FocusGate backup file.",
        );
        return;
      }
      let restored = 0;
      for (const [k, v] of Object.entries(parsed.localStorage)) {
        if (BACKUP_PREFIXES.some((p) => k.startsWith(p)) && typeof v === "string") {
          window.localStorage.setItem(k, v);
          restored += 1;
        }
      }
      toast.push(
        "success",
        isVi
          ? `Đã khôi phục ${restored} mục cài đặt & dữ liệu cá nhân. Tải lại trang để áp dụng.`
          : `Restored ${restored} personal entries. Reload to apply.`,
      );
    } catch {
      toast.push(
        "error",
        isVi ? "Không thể đọc file JSON sao lưu." : "Could not parse backup JSON.",
      );
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[14.5px]">
          <HardDriveDownload className="size-4 text-accent" />
          {isVi ? "Sao lưu & Khôi phục Cá nhân (1 chạm)" : "Personal Backup & Restore (1-click)"}
        </CardTitle>
        <p className="mt-0.5 text-[12px] text-muted">
          {isVi
            ? "Xuất toàn bộ châm ngôn, Cửa hàng Tự thưởng, nhật ký năng lượng, độ thân thiết GateBuddy và tùy chỉnh giao diện thành file JSON lưu riêng trên máy."
            : "Export your personal motto, reward shop, energy logs, GateBuddy bond & UI preferences to a local JSON file."}
        </p>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2.5 pt-2">
        <Button type="button" variant="accent" size="sm" onClick={handleExport}>
          <Download className="size-3.5" />
          {isVi ? "Xuất file Backup (.json)" : "Export Backup (.json)"}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          onChange={(e) => void handleImport(e)}
          className="hidden"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="size-3.5" />
          {isVi ? "Khôi phục từ file" : "Restore from file"}
        </Button>
      </CardContent>
    </Card>
  );
}
