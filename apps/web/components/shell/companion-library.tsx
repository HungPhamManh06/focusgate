"use client";

import { useEffect, useState } from "react";
import { Check, Pencil, Pin, PinOff, Plus, Search, Trash2, X } from "lucide-react";
import type { CompanionPrefs, CompanionState } from "@/lib/domain/companion";
import { companionRequest, type Companion } from "./use-companion";
import styles from "./companion.module.css";

export type Panel = "chat" | "history" | "settings" | "memory";
type Props = {
  vi: boolean;
  companion: Companion;
  panel: Panel;
  navigate: (panel: Panel) => void;
  thread?: string;
  onOpen: (id?: string) => void;
  onClear: () => void;
};

function Toggle({
  label,
  checked,
  onChange,
  detail,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  detail?: string;
}) {
  return (
    <label className={styles.row}>
      <span className="flex-1 font-medium">
        {label}
        {detail && <small className="mt-0.5 block font-normal leading-relaxed text-muted">{detail}</small>}
      </span>
      <input
        className={styles.toggle}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function Settings({ vi, companion, onClear, navigate }: Props) {
  const t = (a: string, b: string) => (vi ? a : b);
  const prefs = companion.state!.prefs;
  const [confirm, ask] = useState<"sync" | "learning" | "history" | "memories">();
  const [include, includeMemories] = useState(false);
  const save = (prefs: Partial<CompanionPrefs>) => companion.update({ op: "prefs", prefs });
  async function disable(remove: boolean) {
    const history = confirm === "sync" || confirm === "history";
    const ok = await companion.update({
      op: "prefs",
      prefs: confirm === "sync" ? { sync: false } : confirm === "learning" ? { learning: false } : {},
      deleteHistory: history && remove,
      deleteMemories: remove && (!history || include),
    });
    if (ok) {
      if (history) onClear();
      includeMemories(false);
      ask(undefined);
    }
  }
  const surfaces = [
    ["mascot", t("Bạn đồng hành nổi & lời nhắc", "Floating buddy & reminders")],
    ["island", "Dynamic Island"],
    ["studio", "Focus Studio"],
    ["widget", "Widget"],
    ["lock", t("Màn hình khóa", "Lock screen")],
    ["block", t("Màn hình chặn", "Block screen")],
    ["notification", t("Thông báo hệ thống", "System notifications")],
  ] as const;
  if (confirm) {
    const history = confirm === "sync" || confirm === "history";
    const canKeep = confirm === "sync" || confirm === "learning";
    return (
      <div className={styles.box}>
        <h3>
          {history ? t("Lịch sử trò chuyện", "Chat history") : t("Trí nhớ GateBot", "GateBot memory")}
        </h3>
        <p>
          {canKeep &&
            t("Bạn có thể giữ dữ liệu đã lưu khi tắt. ", "You can keep existing data when switching off. ")}
          {t(
            "Nếu xóa, dữ liệu trên tài khoản sẽ mất trên mọi thiết bị và không thể khôi phục.",
            "Deletion is permanent across all devices on this account.",
          )}
        </p>
        {history && (
          <Toggle
            label={t("Xóa cả trí nhớ", "Also clear memories")}
            checked={include}
            onChange={includeMemories}
          />
        )}
        {canKeep && (
          <button className={styles.primary} onClick={() => void disable(false)}>
            {t("Tắt và giữ dữ liệu", "Turn off and keep data")}
          </button>
        )}
        <button className="text-danger" onClick={() => void disable(true)}>
          {canKeep ? t("Tắt và xóa", "Turn off and delete") : t("Xóa tất cả", "Delete all")}
        </button>
        <button
          onClick={() => {
            ask(undefined);
            includeMemories(false);
          }}
        >
          {t("Hủy", "Cancel")}
        </button>
      </div>
    );
  }
  return (
    <>
      <div className={styles.box}>
        <h3>{t("Dữ liệu và quyền riêng tư", "Data & privacy")}</h3>
        <Toggle
          label={t("Đồng bộ toàn bộ tin nhắn", "Sync full conversations")}
          detail={t(
            "Lưu nội dung trò chuyện mới trên tài khoản để đọc tiếp trên thiết bị khác. Luôn bỏ qua chat riêng tư.",
            "Save new messages to your account and continue across devices. Private chats are always excluded.",
          )}
          checked={prefs.sync}
          onChange={(value) => (value ? void save({ sync: true }) : ask("sync"))}
        />
        <Toggle
          label={t("AI đám mây", "Cloud AI")}
          detail={t(
            "Cho phép gửi câu hỏi và ngữ cảnh cần thiết tới nhà cung cấp AI. Chat riêng tư vẫn cần đồng ý từng lần.",
            "Allow prompts and relevant context to go to an AI provider. Private chats still need permission each time.",
          )}
          checked={prefs.cloud}
          onChange={(cloud) => void save({ cloud })}
        />
        <Toggle
          label={t("Cá nhân hóa bằng trí nhớ", "Personalize with memory")}
          detail={t(
            "Dùng những điều bạn cho phép ghi nhớ cho các cuộc trò chuyện sau.",
            "Use saved preferences in future conversations.",
          )}
          checked={prefs.learning}
          onChange={(value) => (value ? void save({ learning: true }) : ask("learning"))}
        />
        <button className="text-accent" onClick={() => navigate("memory")}>
          {t("Quản lý trí nhớ", "Manage memories")} →
        </button>
        <button className="text-danger" onClick={() => ask("history")}>
          {t("Xóa toàn bộ lịch sử", "Clear history")}
        </button>
        <button className="text-danger" onClick={() => ask("memories")}>
          {t("Xóa toàn bộ trí nhớ", "Clear memories")}
        </button>
      </div>
      <div className={styles.box}>
        <h3>{t("Giờ yên tĩnh", "Quiet hours")}</h3>
        <p className="text-muted">
          {t("GateBot cũng sẽ im lặng khi bạn tập trung.", "GateBot also stays quiet during focus.")}
        </p>
        <div className="flex gap-3">
          {(["quietStart", "quietEnd"] as const).map((key) => (
            <label key={key} className="flex-1">
              {key === "quietStart" ? t("Từ", "From") : t("Đến", "Until")}
              <select value={prefs[key]} onChange={(e) => void save({ [key]: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {String(hour).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <div className={styles.box}>
        <h3>{t("Vị trí hiển thị", "Where GateBot appears")}</h3>
        <p className="text-muted">
          {t(
            "Áp dụng trên thiết bị có hỗ trợ. Tùy chọn riêng của Studio và Island vẫn có hiệu lực.",
            "On supported devices. Local Studio and Island settings still apply.",
          )}
        </p>
        {surfaces.map(([key, label]) => (
          <Toggle
            key={key}
            label={label}
            checked={!prefs.disabled.includes(key)}
            onChange={(enabled) =>
              void save({
                disabled: enabled ? prefs.disabled.filter((k) => k !== key) : [...prefs.disabled, key],
              })
            }
          />
        ))}
        <Toggle
          label={t("Hiển thị tên việc khi nhắc", "Show task names in reminders")}
          checked={prefs.showTask}
          onChange={(showTask) => void save({ showTask })}
        />
      </div>
    </>
  );
}

function Library({ vi, companion, panel, navigate, thread, onOpen, onClear }: Props) {
  const t = (a: string, b: string) => (vi ? a : b);
  const history = panel === "history";
  const state = companion.state!;
  const [query, search] = useState("");
  const [results, found] = useState<CompanionState["threads"]>();
  const [failed, fail] = useState(false);
  const [edit, select] = useState<{ id?: string; value: string; remove?: boolean }>();
  const [include, includeMemories] = useState(false);
  useEffect(() => {
    found(undefined);
    fail(false);
    if (!history || !query.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void companionRequest<Pick<CompanionState, "threads">>(
        {
          op: "search",
          query: query.trim(),
          epoch: state.epoch,
        },
        controller.signal,
      )
        .then((data) => found(data.threads))
        .catch(() => {
          if (!controller.signal.aborted) fail(true);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, history, state]);
  const chats = query.trim() ? (results ?? []) : state.threads;
  const op = history ? "thread" : "memory";
  function reset() {
    select(undefined);
    includeMemories(false);
  }
  async function submit() {
    if (!edit || (!edit.remove && !edit.value.trim())) return;
    const ok = await companion.update({
      op,
      id: edit.id,
      ...(edit.remove
        ? { remove: true, deleteMemories: history && include }
        : history
          ? { title: edit.value.trim() }
          : { text: edit.value.trim(), threadId: edit.id ? undefined : thread }),
    });
    if (ok) {
      if (history && edit.remove && edit.id === thread) onClear();
      reset();
    }
  }
  if (edit)
    return (
      <form
        className={styles.box}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h3>
          {edit.remove
            ? t("Xóa vĩnh viễn?", "Permanently delete?")
            : history
              ? t("Đổi tên", "Rename")
              : t("Điều cần ghi nhớ", "What to remember")}
        </h3>
        {edit.remove ? (
          <>
            <p>{edit.value}</p>
            {history && (
              <Toggle
                label={t("Xóa cả trí nhớ từ cuộc trò chuyện này", "Also delete memories from this chat")}
                checked={include}
                onChange={includeMemories}
              />
            )}
          </>
        ) : (
          <input
            autoFocus
            aria-label={history ? t("Tiêu đề", "Title") : t("Trí nhớ", "Memory")}
            required
            maxLength={history ? 80 : 200}
            value={edit.value}
            onChange={(e) => select({ ...edit, value: e.target.value })}
          />
        )}
        <button className={edit.remove ? "text-danger" : styles.primary} type="submit">
          {edit.remove ? <Trash2 size={15} /> : <Check size={15} />}
          {edit.remove ? t("Xóa", "Delete") : t("Lưu", "Save")}
        </button>
        <button type="button" onClick={reset}>
          <X size={15} />
          {t("Hủy", "Cancel")}
        </button>
      </form>
    );
  const off = history ? !state.prefs.sync : !state.prefs.learning;
  return (
    <div className={styles.box}>
      <div className="flex flex-wrap items-center justify-between">
        <h3>{history ? t("Lịch sử", "History") : t("Trí nhớ", "Memory")}</h3>
        <button
          className={styles.primary}
          disabled={!history && off}
          onClick={() => (history ? onOpen() : select({ value: "" }))}
        >
          <Plus size={16} />
          {history ? t("Chat mới", "New chat") : t("Ghi nhớ", "Remember")}
        </button>
      </div>
      {off && (
        <p>
          {history ? t("Đồng bộ đang tắt.", "Sync is off.") : t("Trí nhớ đang tắt.", "Memory is off.")}
          <button className="text-accent" onClick={() => navigate("settings")}>
            {t("Cài đặt", "Settings")} →
          </button>
        </p>
      )}
      {history && (
        <label className={styles.row}>
          <Search size={18} />
          <input
            type="search"
            aria-label={t("Tìm trò chuyện", "Search chats")}
            value={query}
            maxLength={100}
            onChange={(e) => search(e.target.value)}
            placeholder={t("Tìm theo tiêu đề hoặc tin nhắn", "Search titles or messages")}
          />
        </label>
      )}
      {!history && thread && (
        <p className="text-muted">
          {t(
            "Trí nhớ mới sẽ liên kết với cuộc trò chuyện hiện tại.",
            "New memories will be linked to this chat.",
          )}
        </p>
      )}
      {history &&
        chats.map((chat) => (
          <div className={styles.row} key={chat.id}>
            <button
              className="min-w-0 flex-1 flex-col !items-start text-left"
              onClick={() => onOpen(chat.id)}
            >
              <span className="line-clamp-2">{chat.title}</span>
              <small className="text-muted">
                {new Date(chat.updatedAt).toLocaleDateString(vi ? "vi-VN" : "en-US")}
              </small>
            </button>
            <button
              aria-label={chat.pinned ? t("Bỏ ghim", "Unpin") : t("Ghim", "Pin")}
              aria-pressed={chat.pinned}
              onClick={() => void companion.update({ op, id: chat.id, pinned: !chat.pinned })}
            >
              {chat.pinned ? <PinOff className="text-accent" size={16} /> : <Pin size={16} />}
            </button>
            <button
              aria-label={t("Đổi tên", "Rename")}
              onClick={() => select({ id: chat.id, value: chat.title })}
            >
              <Pencil size={16} />
            </button>
            <button
              aria-label={t("Xóa", "Delete")}
              onClick={() => select({ id: chat.id, value: chat.title, remove: true })}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      {!history &&
        state.memories.map((memory) => (
          <div key={memory.id} className={styles.row}>
            <p className="flex-1">{memory.text}</p>
            <button
              aria-label={t("Sửa", "Edit")}
              onClick={() => select({ id: memory.id, value: memory.text })}
            >
              <Pencil size={16} />
            </button>
            <button
              aria-label={t("Quên", "Forget")}
              onClick={() => select({ id: memory.id, value: memory.text, remove: true })}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      {!(history ? chats : state.memories).length && (
        <p role="status" className="py-4 text-center text-muted">
          {failed
            ? t("Không tìm kiếm được.", "Search failed.")
            : query && !results
              ? t("Đang tìm…", "Searching…")
              : t("Chưa có mục nào.", "Nothing here yet.")}
        </p>
      )}
    </div>
  );
}

export function CompanionLibrary(props: Props) {
  if (!props.companion.state) return <p role="status">{props.vi ? "Đang tải…" : "Loading…"}</p>;
  return (
    <fieldset
      className="min-w-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3"
      disabled={props.companion.changing}
    >
      {props.panel === "settings" ? <Settings {...props} /> : <Library key={props.panel} {...props} />}
    </fieldset>
  );
}
