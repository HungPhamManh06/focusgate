"use client";

import { ImagePlus, Loader2, Plus, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { motivationUpsertAction } from "@/lib/actions/motivation";
import {
  MOTIVATION_ALLOWED_MIME,
  MOTIVATION_MAX_FILE_BYTES,
  formatBytes,
} from "@/lib/domain/motivation-media";
import {
  MotivationLinkError,
  defaultTitleFor,
  motivationErrorMessage,
  normalizeTags,
  parseMotivationLink,
  validateMotivationInput,
  type MotivationKind,
  type MotivationProvider,
  type MotivationSnapshot,
  type ParsedMotivationLink,
} from "@/lib/domain/motivation-station";

/**
 * Paste-a-link form (+ optional image upload).
 *
 * The link is parsed locally first, so the user sees "Video YouTube · dQw4w9WgXcQ"
 * and any rejection (http, javascript:, duplicate) before a round trip. Uploads go
 * straight to Storage with a signed URL, then save the card with `storagePath`.
 */
export function MotivationAddForm({
  isVi,
  onSaved,
  onCancel,
}: {
  isVi: boolean;
  onSaved: (snapshot: MotivationSnapshot) => void;
  onCancel?: () => void;
}) {
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [raw, setRaw] = useState("");
  const [parsed, setParsed] = useState<ParsedMotivationLink | null>(null);
  const [kind, setKind] = useState<MotivationKind>("video");
  const [provider, setProvider] = useState<MotivationProvider>("youtube");
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function readLink(value: string) {
    setRaw(value);
    setError(null);
    if (!value.trim()) {
      setParsed(null);
      return;
    }
    try {
      const next = parseMotivationLink(value);
      setParsed(next);
      setKind(next.kind);
      setProvider(next.provider);
      if (!titleTouched) setTitle(defaultTitleFor(next, isVi));
    } catch (linkError) {
      setParsed(null);
      if (linkError instanceof MotivationLinkError) {
        setError(
          linkError.code === "insecure_url"
            ? isVi
              ? "Chỉ nhận link https:// — hãy copy lại link đầy đủ."
              : "Only https:// links are accepted — copy the full link again."
            : linkError.message,
        );
      } else {
        setError(isVi ? "Link không hợp lệ." : "Invalid link.");
      }
    }
  }

  async function saveLink() {
    if (!parsed) {
      setError(isVi ? "Dán một link https:// trước đã." : "Paste an https:// link first.");
      return;
    }
    const tagList = normalizeTags(tags);
    const problem = validateMotivationInput({
      title,
      url: parsed.url,
      note,
      tags: tagList,
      kind,
      provider,
    });
    if (problem) {
      setError(motivationErrorMessage(problem, isVi));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await motivationUpsertAction({
        title: title.trim(),
        url: parsed.url,
        kind,
        provider,
        note: note.trim() || null,
        tags: tagList,
        pinned,
        isVi,
      });
      if (!result.ok) {
        const duplicate = result.code === "duplicate_url";
        setError(
          duplicate
            ? isVi
              ? "Link này đã có trong trạm rồi."
              : "This link is already in your station."
            : result.error,
        );
        return;
      }
      onSaved(result.snapshot);
      setRaw("");
      setParsed(null);
      setTitle("");
      setTitleTouched(false);
      setNote("");
      setTags("");
      setPinned(false);
      setNotice(isVi ? "Đã lưu thẻ mới." : "Card saved.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadImage(file: File) {
    setError(null);
    setNotice(null);
    if (!(MOTIVATION_ALLOWED_MIME as readonly string[]).includes(file.type)) {
      setError(
        isVi ? "Chỉ nhận ảnh JPG, PNG, WEBP, GIF hoặc AVIF." : "Only JPG, PNG, WEBP, GIF or AVIF images.",
      );
      return;
    }
    if (file.size > MOTIVATION_MAX_FILE_BYTES) {
      setError(
        isVi
          ? `Ảnh tối đa ${formatBytes(MOTIVATION_MAX_FILE_BYTES)} — ảnh này ${formatBytes(file.size)}.`
          : `Images are capped at ${formatBytes(MOTIVATION_MAX_FILE_BYTES)} — this one is ${formatBytes(file.size)}.`,
      );
      return;
    }

    setUploading(true);
    try {
      const ticketResponse = await fetch("/api/agent/motivation/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type, sizeBytes: file.size }),
      });
      const ticket = (await ticketResponse.json()) as {
        signedUrl?: string;
        path?: string;
        error?: string;
      };
      if (!ticketResponse.ok || !ticket.signedUrl || !ticket.path) {
        setError(
          ticket.error ??
            (isVi ? "Không upload được ảnh lúc này." : "Could not start the image upload."),
        );
        return;
      }

      const uploadResponse = await fetch(ticket.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadResponse.ok) {
        setError(isVi ? "Tải ảnh lên thất bại — thử lại." : "Upload failed — please retry.");
        return;
      }

      const fallbackTitle = file.name.replace(/\.[^.]+$/, "").slice(0, 120) || "Ảnh động lực";
      const result = await motivationUpsertAction({
        title: (title.trim() || fallbackTitle).slice(0, 120),
        storagePath: ticket.path,
        kind: "image",
        provider: "upload",
        note: note.trim() || null,
        tags: normalizeTags(tags),
        pinned,
        isVi,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onSaved(result.snapshot);
      setTitle("");
      setTitleTouched(false);
      setNote("");
      setTags("");
      setNotice(isVi ? "Đã tải ảnh lên và lưu thẻ." : "Image uploaded and saved.");
    } catch {
      setError(isVi ? "Lỗi mạng khi upload ảnh." : "Network error while uploading.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const previewThumb = parsed?.videoId ? `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg` : null;

  return (
    <section className="space-y-2.5 rounded-xl border border-line bg-surface-2/45 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
          <Sparkles className="size-3.5 text-accent" />
          {isVi ? "Dán link động lực" : "Paste a motivation link"}
        </p>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex size-6 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-ink"
            aria-label={isVi ? "Đóng form" : "Close form"}
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={raw}
          onChange={(event) => readLink(event.target.value)}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData("text");
            if (pasted) {
              event.preventDefault();
              readLink(pasted);
            }
          }}
          placeholder={
            isVi
              ? "https://youtube.com/watch?v=… hoặc link ảnh, TikTok, Facebook…"
              : "https://youtube.com/watch?v=… or an image, TikTok, Facebook link…"
          }
          inputMode="url"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink outline-none placeholder:text-muted/70 focus:border-accent/60"
        />
        <button
          type="button"
          onClick={() => void saveLink()}
          disabled={busy || !parsed}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-[11.5px] font-bold text-accent-ink transition-opacity hover:opacity-95 active:scale-95 disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
          {isVi ? "Lưu" : "Save"}
        </button>
      </div>

      {parsed ? (
        <div className="flex items-center gap-2 rounded-lg border border-line/70 bg-surface/60 p-2">
          {previewThumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewThumb}
              alt=""
              referrerPolicy="no-referrer"
              className="size-12 shrink-0 rounded-md object-cover"
            />
          ) : (
            <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-surface-2 text-[18px]">
              {parsed.kind === "video" ? "🎬" : parsed.kind === "image" ? "🖼️" : "🔗"}
            </span>
          )}
          <div className="min-w-0 text-[10.5px] leading-relaxed text-muted">
            <p className="truncate font-semibold text-ink-soft">{parsed.url}</p>
            <p>
              {parsed.provider} · {parsed.kind}
              {parsed.videoId ? ` · ${parsed.videoId}` : ""}
            </p>
          </div>
        </div>
      ) : null}

      {parsed ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[10.5px] font-medium text-muted">
            {isVi ? "Tiêu đề" : "Title"}
            <input
              value={title}
              onChange={(event) => {
                setTitleTouched(true);
                setTitle(event.target.value.slice(0, 120));
              }}
              className="rounded-lg border border-line bg-surface px-2 py-1.5 text-[12px] text-ink outline-none focus:border-accent/60"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10.5px] font-medium text-muted">
            {isVi ? "Tag (cách nhau bằng dấu phẩy)" : "Tags (comma separated)"}
            <input
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder={isVi ? "focus, startup" : "focus, startup"}
              className="rounded-lg border border-line bg-surface px-2 py-1.5 text-[12px] text-ink outline-none placeholder:text-muted/70 focus:border-accent/60"
            />
          </label>
          <label className="flex flex-col gap-1 text-[10.5px] font-medium text-muted sm:col-span-2">
            {isVi ? "Vì sao nó truyền cảm hứng cho tôi?" : "Why does it motivate me?"}
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 500))}
              rows={2}
              placeholder={
                isVi
                  ? "Nghe lại mỗi lần muốn bỏ cuộc…"
                  : "Replay it whenever I want to quit…"
              }
              className="resize-none rounded-lg border border-line bg-surface px-2 py-1.5 text-[12px] text-ink outline-none placeholder:text-muted/70 focus:border-accent/60"
            />
          </label>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold text-ink-soft transition-colors hover:border-accent/40 hover:text-accent disabled:opacity-50"
        >
          {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
          {isVi ? "Tải ảnh từ máy (≤ 5 MB)" : "Upload an image (≤ 5 MB)"}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept={MOTIVATION_ALLOWED_MIME.join(",")}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadImage(file);
          }}
        />
        <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-soft">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(event) => setPinned(event.target.checked)}
            className="size-3.5 accent-[var(--accent)]"
          />
          {isVi ? "Ghim lên đầu" : "Pin to top"}
        </label>
      </div>

      {error ? <p className="text-[11px] font-medium text-danger">{error}</p> : null}
      {notice ? <p className="text-[11px] font-medium text-success">{notice}</p> : null}
    </section>
  );
}
