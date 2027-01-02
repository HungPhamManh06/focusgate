"use client";
import { CompanionLibrary, type Panel } from "./companion-library";
import { chatContext } from "./companion-policy";
import { companionRequest, useCompanion } from "./use-companion";
import type { CompanionMessage } from "@/lib/domain/companion";
import { alarmClient } from "@/lib/client/focus-chime";
import glass from "./companion.module.css";
import { useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";
import { isDrag, placeBot } from "@/lib/domain/gatebot-position";
import { GateBotPlan } from "./gatebot-plan";
import type {Suggestion} from "@/lib/domain/island";

import {
  BarChart3,
  Check,
  Compass,
  Heart,
  Laptop,
  ListChecks,
  Lock,
  LockOpen,
  Maximize2,
  Mic,
  Minimize2,
  Play,
  Plus,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AiRobotAvatar, InteractiveGateBuddy, useBotGaze, type RobotMood } from "@/components/ui/ai-robot-avatar";
import { useLocale } from "@/components/i18n/language-provider";
import { useDialogA11y } from "@/components/ui/dialog-shell";
import { executeWebAiCommands } from "@/lib/client/ai-web-executor";
import {
  type AiChatResponse,
  type AiSummaryCard,
} from "@/lib/domain/ai-assistant";

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  viaVoice?: boolean;
  actionLabel?: string | null;
  actionExecuted?: boolean;
  confirm?: string;
  source?:string;
  at?: number;
  summaryCard?: AiSummaryCard | null;
}

interface FabPosition {
  x: number;
  y: number;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function getWebViewBridge(): { postMessage: (msg: string) => void } | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    chrome?: { webview?: { postMessage?: (msg: string) => void } };
  };
  const bridge = win.chrome?.webview;
  return bridge && typeof bridge.postMessage === "function"
    ? { postMessage: (msg: string) => bridge.postMessage!(msg) }
    : null;
}

const VOICE_TTS_STORAGE_KEY = "focusgate_ai_tts_enabled";
const VOICE_LANG_STORAGE_KEY = "focusgate_ai_voice_lang";
const FAB_POS_STORAGE_KEY = "focusgate_ai_fab_pos";
const SPOTLIGHT_MODE_STORAGE_KEY = "focusgate_ai_spotlight_mode";

function clampPosition(x: number, y: number, width = 176, height = 52, preview = false): FabPosition {
  if (typeof window === "undefined") return { x, y };
  const margin = 12;
  const effectiveW = window.innerWidth < 640 ? Math.max(width, 152) : Math.max(width, 184);
  const maxX = Math.max(margin, window.innerWidth - effectiveW - margin);
  const maxY = Math.max(margin, window.innerHeight - height - (window.innerWidth < 1024 ? 84 : margin));
  // Keep the floating companion outside the entire sidebar, including its footer.
  const left = window.innerWidth >= 1024 ? 262 : margin;
  const point = { x: Math.min(Math.max(left, x), maxX), y: Math.min(Math.max(margin, y), maxY) };
  if (preview || innerWidth < 1024) return point;
  const obstacles = Array.from(document.querySelectorAll(
    '[role=timer], [data-focus-island], [data-focus-presets], main button, main input, main [role=slider]'
  )).map(el => el.getBoundingClientRect()).filter(r =>
    r.width && r.height && r.top < innerHeight && r.bottom > 0 &&
    r.left < point.x + effectiveW + 4 && r.right > point.x - 4);
  return placeBot(point, { left, right: innerWidth - margin, top: margin, bottom: innerHeight - margin }, effectiveW, height, obstacles) ?? point;
}

export function AiAssistantDrawer({tasks,pin}:{tasks:Suggestion[];pin:string|null}) {
  const router = useRouter();
  const pathname = usePathname();
  const isVi = useLocale() === "vi";
  const session = useFocusSessionSnapshot();
  const [planOpen, showPlan] = useState(false);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [voiceLang, setVoiceLang] = useState<"vi-VN" | "en-US">(isVi ? "vi-VN" : "en-US");
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceIsError, setVoiceIsError] = useState(false);
  const [fabPos, setFabPos] = useState<FabPosition | null>(null);
  const [dragging, setDragging] = useState(false);
  const [spotlightMode, setSpotlightMode] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [proactiveGreeting, setProactiveGreeting] = useState<string | null>(null);
  const [fabPetted, setFabPetted] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{id:string; message:string;history: {role:"user"|"assistant";text:string}[];proposal?:AiChatResponse["proposal"];selected?:string}>();
  const [shareContext,setShareContext]=useState(false);
  const [privateMode, privacy] = useState(false);
  const [selected, select] = useState("");
  const [panel, navigate] = useState<Panel>("chat");
  const [thread, setThread] = useState<string>();
  const [older, hasOlder] = useState(false);
  const companion = useCompanion(isVi,privateMode,!!session,open);
  const epoch = companion.state?.epoch;
  const generation = useRef(0);
  const sending = useRef(false);
  const hideBot = companion.prefs?.disabled.includes("mascot");
  const t = (vi:string,en:string) => isVi?vi:en;
  const [messages, setMessages] = useState<ChatEntry[]>(() => [
    {
      id: "welcome",
      role: "assistant",
      text: isVi
        ? "Mình là GateBot. Cùng chọn một việc để tập trung nhé. Mình sẽ giúp bạn xem phần còn lại và xác nhận khi đã làm xong."
        : "I’m GateBot. Let’s pick one task to focus on. I’ll help you review what’s left and confirm finished tasks.",
    },
  ]);

  const clearChat = useCallback(() => {
    generation.current++;
    setShareContext(false); setMessages([]); setThread(undefined); setPendingConfirm(undefined); hasOlder(false);
    setInput(""); select(""); window.speechSynthesis?.cancel();
  },[]);
  useEffect(()=>{
    if (!open && privateMode) {clearChat(); privacy(false); navigate("chat");}
  },[privateMode,open,clearChat]);
  useEffect(()=>{
    if(thread && companion.state && !companion.state.threads.some(row=>row.id===thread) && !busy) clearChat();
  },[companion.state,thread,clearChat,busy]);
  async function openChat(id?:string,before?:number) {
    if(!id) { clearChat(); navigate("chat"); return; }
    const ticket=++generation.current;
    setBusy(true);
    try {
      const page=await companionRequest<{messages:CompanionMessage[]}>({op:"messages",id,epoch,before});
      if(ticket!==generation.current) return;
      setShareContext(false); setPendingConfirm(undefined); setThread(id);
      setMessages(prev=>before?[...page.messages,...prev]:page.messages);
      hasOlder(page.messages.length===50); navigate("chat");
    } catch { void companion.reload(); setVoiceStatus(t("Không tải được hội thoại","Unable to load conversation")); }
    finally {setBusy(false);}
  }
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const voiceTypingModeRef = useRef(false);
  const wantListeningRef = useRef(false);
  const fatalVoiceErrorRef = useRef(false);
  const transcriptRef = useRef("");
  const silenceTimerRef = useRef<number | null>(null);
  const idleTimeoutRef = useRef<number | null>(null);
  const voiceGeneration = useRef(0);

  const fabRef = useRef<HTMLButtonElement | null>(null);
  const eyes = useBotGaze(fabRef);
  const planRef = useDialogA11y<HTMLElement>({
    open: planOpen && !open,
    onClose: () => showPlan(false),
  });
  useEffect(() => {
    if (open) showPlan(false);
  }, [open]);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const hasMediaRecorder =
      typeof window !== "undefined" &&
      typeof MediaRecorder !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia);
    setVoiceSupported(
      Boolean(getWebViewBridge()) || Boolean(getSpeechRecognitionCtor()) || hasMediaRecorder,
    );
    try {
      const savedTts = window.localStorage.getItem(VOICE_TTS_STORAGE_KEY);
      if (savedTts === "1") setTtsEnabled(true);
      const savedLang = window.localStorage.getItem(VOICE_LANG_STORAGE_KEY);
      if (savedLang === "vi-VN" || savedLang === "en-US") setVoiceLang(savedLang);
      if (window.localStorage.getItem(SPOTLIGHT_MODE_STORAGE_KEY) === "1") setSpotlightMode(true);
      const savedPos = window.localStorage.getItem(FAB_POS_STORAGE_KEY);
      if (savedPos) {
        const parsed = JSON.parse(savedPos) as Partial<FabPosition>;
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          setFabPos(clampPosition(parsed.x, parsed.y));
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    const onDeviceResult = (event: Event) => {
      const detail = (event as CustomEvent<{ ok?: boolean; message?: string }>).detail;
      if (!detail?.message) return;
      setVoiceIsError(!detail.ok);
      setVoiceStatus(`${detail.ok ? "PC:" : "PC warning:"} ${detail.message}`);
    };
    const onOpenAi = () => {
      setOpen(true);
      setProactiveGreeting(null);
      window.setTimeout(() => inputRef.current?.focus(), 80);
    };
    window.addEventListener("focusgate:device-result", onDeviceResult);
    const onPlan = () => { setOpen(false); showPlan(true); };
    window.addEventListener("focusgate:open-plan", onPlan);
    window.addEventListener("focusgate:open-ai", onOpenAi);
    return () => {
      window.removeEventListener("focusgate:device-result", onDeviceResult);
      window.removeEventListener("focusgate:open-plan", onPlan);
      window.removeEventListener("focusgate:open-ai", onOpenAi);
    };
  }, []);

  useEffect(() => {
    const clampCurrent = () => {
      setFabPos((prev) => {
        if (!prev) return prev;
        const rect = fabRef.current?.getBoundingClientRect();
        return clampPosition(prev.x, prev.y, rect?.width ?? 168, rect?.height ?? 48);
      });
    };
    // Clamp once right after mount so saved positions from wider screens never clip off the right edge
    const raf = window.requestAnimationFrame(clampCurrent);
    window.addEventListener("resize", clampCurrent);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", clampCurrent);
    };
  }, []);

  useEffect(() => {
    if (open && messages.length > 1) listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy, open]);

  const clearVoiceTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (idleTimeoutRef.current !== null) {
      window.clearTimeout(idleTimeoutRef.current);
      idleTimeoutRef.current = null;
    }
  }, []);

  const speakReply = useCallback(
    (text: string) => {
      if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = voiceLang;
        utterance.rate = 1.04;
        const voices = window.speechSynthesis.getVoices();
        const match = voices.find((v) => v.lang.toLowerCase().startsWith(voiceLang.slice(0, 2)));
        if (match) utterance.voice = match;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore TTS failure
      }
    },
    [ttsEnabled, voiceLang],
  );

  const sendMessage = useCallback(
    async (
      rawText: string,
      viaVoice = false,
      confirmOverride = false,
      cloudOnce = false,
    ) => {
      const text = rawText.trim();
      if (!text || busy || sending.current) return;
      const confirmation=confirmOverride?pendingConfirm:undefined;
      if (confirmOverride && !confirmation) return;
      const turn=generation.current;
      sending.current=true;
      const userEntry: ChatEntry = {
        id: `u-${Date.now()}`,
        role: "user",
        text,
        viaVoice,
      };
      setMessages((prev) => [...prev, userEntry]);
      setInput("");
      setVoiceStatus(null);
      setVoiceIsError(false);
      setPendingConfirm(undefined);
      setBusy(true);

      try {
        const history = messages.filter(m=>m.id!=="welcome").slice(-8)
          .map(({role,text})=>({role,text:text.slice(0,800)}));
        const response = await fetch("/api/agent/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: confirmation?.message??text, requestId:crypto.randomUUID(),clientId:alarmClient(),
            shareContext, confirmationId:confirmation?.id, proposal:confirmation?.proposal, history:confirmation?.history??history,
            ...chatContext(companion.prefs, privateMode, thread, confirmation?.selected ?? selected),
            epoch,locale:isVi?"vi":"en",cloudOnce:privateMode && cloudOnce && !confirmation,
            sourcePlatform: getWebViewBridge() ? "windows" : "web",
          }),
        });
        const data = (await response.json()) as AiChatResponse & {error?:string;confirmationId?:string;conversationId?:string;historySaved?:boolean};
        if(turn!==generation.current) return;

        if (!response.ok) {
          throw new Error(data.error || "AI request failed");
        }

        const aiEntry: ChatEntry = {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: data.reply,
          actionLabel: data.action?.label ?? null,
          actionExecuted: data.action?.executed ?? false,
          confirm:data.confirmationId,
          source:data.cloudIssue ? (isVi?"Nội bộ · Lỗi AI đám mây ":"Local · Cloud error ")+data.cloudIssue :
            data.provider==="gemini"?"Gemini":data.provider==="openai"?"OpenAI":(isVi?"GateBot nội bộ":"Local GateBot"),
          summaryCard: data.summaryCard ?? null,
        };
        setMessages((prev) => [...prev, aiEntry]);
        if (data.action?.executed) {
          setCelebrating(true);
          window.setTimeout(() => setCelebrating(false), 2800);
        }
        if (data.confirmationId) setPendingConfirm({id:data.confirmationId,history:confirmation?.history??history,proposal:data.proposal,message:confirmation?.message??text,selected});
        if(data.historySaved) {
          await companion.reload();
          if(turn!==generation.current) return;
          setThread(data.conversationId);
        } else if(!privateMode && companion.prefs?.sync) setVoiceStatus(isVi?"Chưa lưu lịch sử":"History not saved");
        if(data.clientCommands?.some(c=>c.type==="navigate")) setOpen(false);
        speakReply(data.reply);

        executeWebAiCommands({
          clientCommands: data.clientCommands,
          deviceCommand: data.deviceCommand,
          router,
          shouldRefresh: data.shouldRefresh,
        });
      } catch (err) {
        if(turn!==generation.current) return;
        const errorText =
          err instanceof Error
            ? err.message
            : isVi
              ? "Không thể kết nối FocusGate AI."
              : "Could not reach FocusGate AI.";
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            text: errorText,
          },
        ]);
      } finally {
        sending.current=false;
        setBusy(false);
      }
    },
    [busy,isVi,pendingConfirm,router,speakReply,selected,privateMode,epoch,thread,messages,shareContext,companion.reload,companion.prefs?.sync],
  );

  const stopListening = useCallback(
    (dispatchPending = false) => {
      if (!dispatchPending) {
        voiceGeneration.current++;
        const recorder = mediaRecorderRef.current;
        if (recorder) {
          recorder.onstop = null;
          recorder.ondataavailable = null;
          if (recorder.state !== "inactive") recorder.stop();
          mediaRecorderRef.current = null;
        }
        mediaStreamRef.current?.getTracks().forEach(track => track.stop());
        mediaStreamRef.current = null;
        audioChunksRef.current = [];
      }
      wantListeningRef.current = false;
      voiceTypingModeRef.current = false;
      clearVoiceTimers();
      const pendingText = transcriptRef.current.trim();
      transcriptRef.current = "";

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore recorder stop errors
        }
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors
        }
        recognitionRef.current = null;
      }
      setListening(false);
      if (!fatalVoiceErrorRef.current) {
        setVoiceStatus(null);
        setVoiceIsError(false);
      }
      if (dispatchPending && pendingText) {
        void sendMessage(pendingText, true);
      }
    },
    [clearVoiceTimers, sendMessage],
  );

  const dialogRef = useDialogA11y<HTMLElement>({
    open,
    onClose: () => {
      stopListening(false);
      setOpen(false);
    },
    initialFocusRef: inputRef,
  });

  const startMediaRecorderFallback = useCallback(async () => {
    if (
      typeof window === "undefined" ||
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setVoiceIsError(true);
      setVoiceStatus(
        isVi
          ? "Trình duyệt không hỗ trợ ghi âm. Trên Windows hãy bấm Win+H trong ô nhập để nói."
          : "Browser does not support audio recording. On Windows, press Win+H inside the input box.",
      );
      inputRef.current?.focus();
      return;
    }

    try {
      const generation = ++voiceGeneration.current;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== voiceGeneration.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        mediaRecorderRef.current = null;
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setListening(false);

        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        audioChunksRef.current = [];
        if (blob.size < 400) {
          setVoiceStatus(null);
          return;
        }

        setVoiceIsError(false);
        setVoiceStatus(isVi ? "Đang chuyển giọng nói thành chữ..." : "Transcribing voice...");

        try {
          const form = new FormData();
          form.append("cloudOnce","true");
          form.append("audio", blob, "voice.webm");
          form.append("lang", voiceLang);
          const res = await fetch("/api/agent/ai/transcribe", { method: "POST", body: form });
          const data = (await res.json()) as {
            transcript?: string;
            error?: string;
            needsKey?: boolean;
          };
          if (!res.ok) {
            setVoiceIsError(true);
            if (data.needsKey) {
              setVoiceStatus(
                isVi
                  ? "Trình duyệt này chặn Google Speech (lỗi network). Hãy bấm Win+H ngay trong ô nhập để nói miễn phí, hoặc thêm GEMINI_API_KEY / GROQ_API_KEY trên server."
                  : "Browser blocked Google Speech (network). Press Win+H in the input box for free Windows dictation, or configure GEMINI_API_KEY / GROQ_API_KEY.",
              );
              inputRef.current?.focus();
            } else {
              setVoiceStatus(data.error || (isVi ? "Không chuyển được giọng nói." : "Transcription failed."));
            }
            return;
          }
          if (generation !== voiceGeneration.current) return;
          const text = data.transcript?.trim() ?? "";
          if (text) {
            setVoiceStatus(null);
            setVoiceIsError(false);
            void sendMessage(text, true);
          } else {
            setVoiceStatus(isVi ? "Chưa nghe rõ lệnh. Bấm nút micro để nói lại." : "Could not hear clearly. Tap the mic button to retry.");
          }
        } catch {
          setVoiceIsError(true);
          setVoiceStatus(isVi ? "Lỗi kết nối khi chuyển giọng nói." : "Network error while transcribing.");
        }
      };

      recorder.start();
      setListening(true);
      setVoiceIsError(false);
      setVoiceStatus(
        isVi
          ? "Đang ghi âm (chế độ dự phòng)... Nói xong bấm nút micro để gửi!"
          : "Recording (fallback mode)... Tap the mic button again when finished!",
      );
    } catch {
      setVoiceIsError(true);
      setVoiceStatus(
        isVi
          ? "Chưa có quyền Micro. Hãy cho phép Micro trên trình duyệt."
          : "Microphone permission denied. Please allow mic access.",
      );
    }
  }, [isVi, sendMessage, voiceLang]);

  const launchRecognitionSession = useCallback(
    (Ctor: SpeechRecognitionCtor) => {
      try {
        const recognition = new Ctor();
        recognition.lang = voiceLang;
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
          setListening(true);
          setVoiceIsError(false);
          setVoiceStatus(
            isVi
              ? "Đang lắng nghe... Hãy nói lệnh (tự gửi sau 2s im lặng hoặc bấm nút micro để gửi ngay)"
              : "Listening... Speak your command (auto-sends after 2s pause or tap the mic)",
          );
          if (idleTimeoutRef.current !== null) window.clearTimeout(idleTimeoutRef.current);
          idleTimeoutRef.current = window.setTimeout(() => {
            if (wantListeningRef.current && !transcriptRef.current.trim()) {
              stopListening(false);
              setVoiceIsError(false);
              setVoiceStatus(
                isVi ? "Chưa nghe thấy giọng nói. Bấm nút micro để thử lại." : "No speech detected. Tap the mic button to retry.",
              );
            }
          }, 15_000);
        };

        recognition.onresult = (event) => {

          let fullTranscript = "";
          for (let i = 0; i < event.results.length; i += 1) {
            const item = event.results[i];
            const text = item?.[0]?.transcript ?? "";
            if (text) fullTranscript += `${text} `;
          }
          const combined = fullTranscript.trim();
          if (combined) {
            transcriptRef.current = combined;
            setInput(combined);
            setVoiceStatus(isVi ? `Đang nghe: "${combined}"` : `Hearing: "${combined}"`);
            setVoiceIsError(false);

            if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = window.setTimeout(() => {
              if (wantListeningRef.current && transcriptRef.current.trim()) {
                stopListening(true);
              }
            }, 2_000);
          }
        };

        recognition.onerror = (event) => {
          const code = event.error ?? "unknown";
          if (code === "no-speech") return;
          if (code === "aborted" && !wantListeningRef.current) {
            return;
          }

          fatalVoiceErrorRef.current = true;
          wantListeningRef.current = false;
          clearVoiceTimers();
          setListening(false);
          setVoiceIsError(true);

          if (code === "not-allowed" || code === "service-not-allowed") {
            setVoiceStatus(
              isVi
                ? "Trình duyệt chưa cấp quyền Micro. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép Micro."
                : "Microphone permission denied. Allow mic access in your browser settings.",
            );
          } else if (code === "audio-capture") {
            setVoiceStatus(
              isVi
                ? "Không tìm thấy thiết bị Micro. Hãy kiểm tra tai nghe/mic của máy."
                : "No microphone hardware detected. Check your audio input device.",
            );
          } else if (code === "network") {
            // Automatically switch to MediaRecorder fallback so Chromium/Brave/WebView2 users aren't stuck!
            setVoiceIsError(false);
            setVoiceStatus(
              isVi
                ? "Đang chuyển sang ghi âm trực tiếp..."
                : "Switching to direct audio recording...",
            );
            void startMediaRecorderFallback();
            return;
          } else {
            setVoiceStatus(isVi ? `Lỗi thu âm (${code}).` : `Voice error (${code}).`);
          }
        };

        recognition.onend = () => {
          recognitionRef.current = null;
          if (fatalVoiceErrorRef.current) {
            setListening(false);
            return;
          }
          stopListening(true);
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        fatalVoiceErrorRef.current = true;
        wantListeningRef.current = false;
        clearVoiceTimers();
        setListening(false);
        setVoiceIsError(true);
        setVoiceStatus(
          isVi ? "Không thể khởi động Micro lúc này." : "Could not start microphone.",
        );
      }
    },
    [clearVoiceTimers, isVi, sendMessage, startMediaRecorderFallback, stopListening, voiceLang],
  );

  const startListening = useCallback(async () => {
    if (listening || wantListeningRef.current || voiceTypingModeRef.current) {
      stopListening(true);
      return;
    }

    window.speechSynthesis?.cancel();
    if(!window.confirm(isVi?"Cho phép dịch vụ nhận dạng giọng nói xử lý âm thanh lần này?":"Allow speech services to process audio this time?")) return;
    // Tier 1: Inside FocusGate Windows PC app (WebView2) -> trigger native Windows Voice Typing (Win+H)
    const webViewBridge = getWebViewBridge();
    if (webViewBridge) {
      fatalVoiceErrorRef.current = false;
      voiceTypingModeRef.current = true;
      setListening(true);
      setVoiceIsError(false);
      setVoiceStatus(
        isVi
          ? "Đang bật Windows Voice Typing (Win+H)... Hãy nói lệnh (tự gửi sau 2s ngừng nói)!"
          : "Launching Windows Voice Typing (Win+H)... Speak your command (auto-sends after 2s pause)!",
      );
      inputRef.current?.focus();

      let ackReceived = false;
      const onAck = () => {
        ackReceived = true;
        window.removeEventListener("focusgate:voice-ack", onAck);
      };
      window.addEventListener("focusgate:voice-ack", onAck);
      webViewBridge.postMessage("focusgate_start_voice_typing");

      window.setTimeout(() => {
        window.removeEventListener("focusgate:voice-ack", onAck);
        if (!ackReceived && voiceTypingModeRef.current && !transcriptRef.current.trim()) {
          setVoiceStatus(
            isVi
              ? "Hãy bấm phím Win + H trên bàn phím để nói ngay (hoặc cập nhật bản FocusGate PC mới để tự bật 1 chạm)!"
              : "Press Win + H on your keyboard to speak now (or update FocusGate PC for 1-click auto-launch)!",
          );
          inputRef.current?.focus();
        }
      }, 600);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      await startMediaRecorderFallback();
      return;
    }

    fatalVoiceErrorRef.current = false;
    transcriptRef.current = "";

    setVoiceIsError(false);

    const generation = ++voiceGeneration.current;
    // Warm up microphone permission via MediaDevices first so Chrome/Edge prompts cleanly instead of aborting in 1s.
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        fatalVoiceErrorRef.current = true;
        setVoiceIsError(true);
        setVoiceStatus(
          isVi
            ? "Chưa có quyền Micro. Hãy cho phép Micro rồi bấm nút micro lại."
            : "Microphone permission is required. Please allow mic access and tap the mic button again.",
        );
        return;
      }
    }

    if (generation !== voiceGeneration.current) return;
    wantListeningRef.current = true;
    launchRecognitionSession(Ctor);
  }, [isVi, launchRecognitionSession, listening, startMediaRecorderFallback, stopListening]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        if (event.shiftKey) {
          setOpen(true);
          window.setTimeout(() => void startListening(), 120);
        } else {
          setOpen((prev) => !prev);
          window.setTimeout(() => inputRef.current?.focus(), 80);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [startListening]);

  const cancelVoice = useRef(stopListening);
  cancelVoice.current = stopListening;
  useEffect(() => {
    if (open) return () => cancelVoice.current(false);
  }, [open]);

  const handleFabPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
  };

  const handleFabPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved && isDrag(dx, dy)) {
      state.moved = true;
      setDragging(true);
    }
    if (state.moved) {
      setFabPos(clampPosition(state.originX + dx, state.originY + dy, state.width, state.height, true));
    }
  };

  const handleFabPointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore release errors
    }
    dragStateRef.current = null;
    setDragging(false);

    if (state.moved) {
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      const rawPos = clampPosition(state.originX + dx, state.originY + dy, state.width, state.height);
      // Magnetic Edge Snap: gently snap to nearest left or right viewport edge
      const snapToLeft = rawPos.x + state.width / 2 < window.innerWidth / 2;
      const snappedX = snapToLeft ? 12 : Math.max(12, window.innerWidth - state.width - 12);
      const finalPos = clampPosition(snappedX, rawPos.y, state.width, state.height);
      setFabPos(finalPos);
      try {
        window.localStorage.setItem(FAB_POS_STORAGE_KEY, JSON.stringify(finalPos));
      } catch {
        // Ignore storage errors
      }
    } else {
      if (open) setOpen(false);
      else showPlan(prev => !prev);
    }
  };

  const toggleTts = () => {
    setTtsEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(VOICE_TTS_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore
      }
      if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      return next;
    });
  };

  const toggleVoiceLang = () => {
    setVoiceLang((prev) => {
      const next = prev === "vi-VN" ? "en-US" : "vi-VN";
      try {
        window.localStorage.setItem(VOICE_LANG_STORAGE_KEY, next);
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const quickChips = (() => {
    if (pathname.startsWith("/planner")) {
      return isVi
        ? [
            { Icon: ListChecks, label: "Hôm nay còn gì?", prompt: "Hôm nay còn gì?" },
            { Icon: Compass, label: "Làm gì tiếp?", prompt: "Làm gì tiếp theo?" },
            { Icon: Timer, label: "Tập trung 25p", prompt: "Bắt đầu tập trung 25 phút" },
            { Icon: Plus, label: "Thêm việc mới", prompt: "Thêm nhiệm vụ Đọc tài liệu 25 phút" },
          ]
        : [
            { Icon: ListChecks, label: "Today's plan", prompt: "Today's status" },
            { Icon: Compass, label: "What's next?", prompt: "What's next?" },
            { Icon: Timer, label: "Focus 25m", prompt: "Start focus 25 minutes" },
            { Icon: Plus, label: "Add task", prompt: "Add task Review notes 25m" },
          ];
    }
    if (pathname.startsWith("/statistics")) {
      return isVi
        ? [
            { Icon: BarChart3, label: "Tổng kết hôm nay", prompt: "Hôm nay còn gì?" },
            { Icon: Timer, label: "Tập trung 25p", prompt: "Bắt đầu tập trung 25 phút" },
            { Icon: Compass, label: "Việc ưu tiên nhất", prompt: "Làm gì tiếp theo?" },
            { Icon: LockOpen, label: "Mở khóa 10p", prompt: "Mở khóa 10 phút giải trí" },
          ]
        : [
            { Icon: BarChart3, label: "Today's summary", prompt: "Today's status" },
            { Icon: Timer, label: "Focus 25m", prompt: "Start focus 25 minutes" },
            { Icon: Compass, label: "Top priority", prompt: "What's next?" },
            { Icon: LockOpen, label: "Unlock 10m", prompt: "Unlock 10 minutes pass" },
          ];
    }
    if (pathname.startsWith("/devices")) {
      return isVi
        ? [
            { Icon: Laptop, label: "Mở YouTube Học", prompt: "Mở chrome và mở youtube" },
            { Icon: LockOpen, label: "Mở khóa 10p", prompt: "Mở khóa 10 phút giải trí" },
            { Icon: Timer, label: "Tập trung 25p", prompt: "Bắt đầu tập trung 25 phút" },
            { Icon: Sparkles, label: "Hôm nay còn gì?", prompt: "Hôm nay còn gì?" },
          ]
        : [
            { Icon: Laptop, label: "Open Chrome", prompt: "Open chrome" },
            { Icon: LockOpen, label: "Unlock 10m", prompt: "Unlock 10 minutes pass" },
            { Icon: Timer, label: "Focus 25m", prompt: "Start focus 25 minutes" },
            { Icon: Sparkles, label: "Today's status", prompt: "Today's status" },
          ];
    }
    return isVi
      ? [
          { Icon: Sparkles, label: "Hôm nay còn gì?", prompt: "Hôm nay còn gì?" },
          { Icon: Timer, label: "Tập trung 25p", prompt: "Bắt đầu tập trung 25 phút" },
          { Icon: Compass, label: "Làm gì tiếp?", prompt: "Làm gì tiếp theo?" },
          { Icon: LockOpen, label: "Mở khóa 10p", prompt: "Mở khóa 10 phút giải trí" },
        ]
      : [
          { Icon: Sparkles, label: "Today's status", prompt: "Today's status" },
          { Icon: Timer, label: "Focus 25m", prompt: "Start focus 25 minutes" },
          { Icon: Compass, label: "What's next?", prompt: "What's next?" },
          { Icon: LockOpen, label: "Unlock 10m", prompt: "Unlock 10 minutes pass" },
        ];
  })();

  const robotMood: RobotMood = listening
    ? "listening"
    : busy
      ? "thinking"
      : voiceIsError
        ? "error"
        : celebrating
          ? "success"
          : session ? "focus" : "idle";

  const robotStatusText = listening
    ? isVi
      ? "Mình đang nghe đây..."
      : "Listening closely..."
    : busy
      ? isVi
        ? "Để mình xử lý nhé..."
        : "Working on it..."
      : celebrating
        ? isVi
          ? "Xong rồi đó!"
          : "All done!"
        : isVi
          ? "Sẵn sàng giúp bạn"
          : "Ready to help";

  const fabStyle = fabPos
    ? { left: `${fabPos.x}px`, top: `${fabPos.y}px`, right: "auto", bottom: "auto" }
    : undefined;

  return (
    <>
      {/* Unified Draggable Anchor for GateBot + Proactive Greeting Bubble */}
      <div
        hidden={hideBot}
        style={fabStyle}
        data-buddy-anchor={fabPos ? "custom" : "default"}
        className={`fixed z-40 max-lg:hidden ${fabPos ? "" : "bottom-[82px] right-3 lg:bottom-5 lg:right-[68px]"}`}
      >
        {/* GateBot Proactive Greeting Whisper — always anchored cleanly above/below GateBot */}
        {proactiveGreeting && !open && !dragging && (
          <div
            className={`fg-animate-in absolute z-40 flex w-[252px] max-w-[calc(100vw-2rem)] items-start gap-2 rounded-2xl border border-line bg-surface/96 px-3.5 py-2.5 text-[11.5px] leading-snug text-ink shadow-lift backdrop-blur-md ${
              fabPos && fabPos.y < 120 ? "top-full mt-2.5" : "bottom-full mb-2.5"
            } ${fabPos && fabPos.x < 220 ? "left-0 rounded-bl-sm" : "right-0 rounded-br-sm"}`}
            role="status"
          >
            <button
              type="button"
              onClick={() => {
                setProactiveGreeting(null);
                setOpen(true);
                window.setTimeout(() => inputRef.current?.focus(), 80);
              }}
              className="flex-1 text-left transition-colors hover:text-accent"
            >
              {proactiveGreeting}
            </button>
            <button
              type="button"
              onClick={() => setProactiveGreeting(null)}
              aria-label="Dismiss GateBot greeting"
              className="shrink-0 text-[11px] text-muted hover:text-ink"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Draggable Floating GateBot Companion Trigger + 1-Tap Pet Button */}
        <div className="flex items-center gap-1.5">
          <button
            ref={fabRef}
            type="button"
            onClick={e => {
              if (!e.detail) showPlan(prev => !prev);
            }}
            aria-expanded={planOpen}
            onPointerDown={handleFabPointerDown}
            onPointerMove={handleFabPointerMove}
            onPointerUp={handleFabPointerUp}
            onPointerCancel={() => {
              dragStateRef.current = null;
              setDragging(false);
            }}
            title={
              isVi
                ? "Kéo để di chuyển · Bấm để xem kế hoạch · Alt+A để trò chuyện"
                : "Drag to move · Click for your plan · Alt+A to chat"
            }
            aria-label={isVi ? "GateBot · Kế hoạch hôm nay" : "GateBot · Today’s plan"}
            className={`group flex touch-none select-none items-center gap-2 rounded-full border border-line bg-surface/96 py-1 pl-1.5 pr-3.5 text-ink shadow-lift backdrop-blur-md transition-all hover:border-accent/60 hover:shadow-xl ${
              listening ? "ring-4 ring-accent/30 border-accent" : ""
            } ${dragging ? "cursor-grabbing scale-105 border-accent shadow-2xl" : "cursor-grab"}`}
          >
            <AiRobotAvatar
              size={38}
              mood={robotMood}
              petted={fabPetted}
              eyeOffset={eyes}
              className="transition-transform duration-200 group-hover:scale-105"
            />
            <div className="flex flex-col items-start text-left">
              <span className="text-[12px] font-semibold leading-none tracking-tight text-ink">
                {listening ? (isVi ? "Đang nghe..." : "Listening...") : "GateBot"}
              </span>
              <span className="mt-0.5 hidden items-center gap-1 text-[11px] font-medium text-muted sm:flex">
                <span
                  className={`size-1.5 rounded-full ${
                    listening
                      ? "animate-pulse bg-accent"
                      : busy
                        ? "animate-pulse bg-amber-500"
                        : "bg-emerald-500"
                  }`}
                />
                {isVi ? "Kế hoạch" : "Today’s plan"}
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setFabPetted(true);
              const cheers = isVi
                ? ["Hihi nhột quá! Cố lên nhé!", "Xoa đầu nạp năng lượng nè!", "Đang cổ vũ bạn hết mình!"]
                : ["Hehe that tickles!", "Head-pat energy boost!", "Cheering you on!"];
              setProactiveGreeting(cheers[Math.floor(Math.random() * cheers.length)] ?? cheers[0]!);
              window.setTimeout(() => setFabPetted(false), 750);
              window.setTimeout(() => setProactiveGreeting(null), 3200);
            }}
            title={isVi ? "Xoa đầu GateBot" : "Pet GateBot"}
            aria-label={isVi ? "Xoa đầu GateBot" : "Pet GateBot"}
            className="flex size-8 items-center justify-center rounded-full border border-line bg-surface/94 text-[13px] text-rose-400 shadow-lift backdrop-blur-md transition-transform hover:scale-110 hover:border-rose-400/50 active:scale-95"
          >
            <Heart className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {companion.reminder && !open && !hideBot && !session &&
        <aside role="status" className={glass.nudge}>
          <AiRobotAvatar size={38} mood="idle"/>
          <div>{companion.reminder.text}
          <div className="flex flex-wrap gap-3 font-semibold text-accent">
            <button onClick={()=>{setOpen(true);navigate("chat");void sendMessage(companion.reminder!.prompt);companion.feedback("open");}}>{t("Xem","View")}</button>
            <button onClick={()=>companion.feedback("later")}>{t("Sau 15 phút","In 15 min")}</button>
            <button onClick={()=>companion.feedback("dismiss")}>{t("Bỏ qua","Dismiss")}</button>
          </div></div>
        </aside>}
      {planOpen && !open && (
        <section role="dialog" aria-label="GateBot" ref={planRef} tabIndex={-1}
          className="fixed bottom-24 right-4 z-50 max-h-[72dvh] w-[min(90vw,380px)] overflow-y-auto rounded-3xl border border-line bg-surface p-3 text-sm text-ink shadow-lift">
          <div className="mb-2 flex items-center justify-between">
            <AiRobotAvatar size={42} mood="success" />
            <button type="button" className="min-h-11 px-2 font-semibold text-accent" onClick={() => setOpen(true)}>
              {isVi ? "Trò chuyện với GateBot" : "Chat with GateBot"}
            </button>
            <button type="button" className="grid size-11 place-items-center" aria-label={isVi ? "Thu gọn" : "Collapse"} onClick={() => showPlan(false)}>
              <X size={18} />
            </button>
          </div>
          <GateBotPlan tasks={tasks} pin={pin} vi={isVi} close={() => showPlan(false)} />
        </section>
      )}

      {/* Interactive Drawer / Center Spotlight */}
      {open && spotlightMode && (
        <div
          aria-hidden="true"
          onClick={() => {
            stopListening(false);
            setOpen(false);
          }}
          className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px]"
        />
      )}
      {open && (
        <section
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="FocusGate GateBot AI Companion"
          tabIndex={-1}
          className={`outline-none ${
            spotlightMode
              ? "fixed left-1/2 top-1/2 z-50 flex h-[min(82vh,580px)] w-[min(92vw,520px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[24px] border border-line bg-surface/96 shadow-2xl backdrop-blur-xl"
              : "fixed bottom-24 right-4 z-50 flex h-[min(78dvh,660px,calc(100dvh-7rem))] w-[min(92vw,430px)] flex-col overflow-hidden rounded-[24px] border border-line bg-surface/96 shadow-2xl backdrop-blur-xl lg:bottom-20 lg:right-6"
          }`}
        >
          {/* Friendly Robot Header */}
          <div className="relative flex items-center justify-between border-b border-line bg-gradient-to-r from-surface-2/90 via-surface-2/70 to-accent-soft/30 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-10 items-center justify-center rounded-2xl border border-line bg-surface shadow-sm">
                <InteractiveGateBuddy size={36} baseMood={robotMood} isVi={isVi} />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-[13.5px] font-semibold leading-tight text-ink">GateBot</p>
                  <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                    AI
                  </span>
                </div>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <span
                    className={`size-1.5 rounded-full ${
                      listening
                        ? "animate-pulse bg-accent"
                        : busy
                          ? "animate-pulse bg-amber-500"
                          : celebrating
                            ? "bg-emerald-500"
                            : "bg-emerald-500"
                    }`}
                  />
                  <span>{robotStatusText}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSpotlightMode((prev) => {
                    const next = !prev;
                    try {
                      window.localStorage.setItem(SPOTLIGHT_MODE_STORAGE_KEY, next ? "1" : "0");
                    } catch {
                      // Ignore
                    }
                    return next;
                  });
                }}
                title={
                  spotlightMode
                    ? isVi
                      ? "Thu về góc màn hình"
                      : "Dock to corner"
                    : isVi
                      ? "Mở rộng giữa màn hình (Spotlight)"
                      : "Center Spotlight mode"
                }
                aria-label="Toggle Spotlight mode"
                className="rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold text-ink-soft hover:border-accent/50 hover:text-ink"
              >
                {spotlightMode ? <Minimize2 className="size-3.5" aria-hidden="true" /> : <Maximize2 className="size-3.5" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={toggleVoiceLang}
                title={isVi ? "Đổi ngôn ngữ giọng nói (VI/EN)" : "Switch voice language (VI/EN)"}
                className="rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-semibold text-ink-soft hover:border-accent/50 hover:text-ink"
              >
                {voiceLang === "vi-VN" ? "VI" : "EN"}
              </button>
              <button
                type="button"
                onClick={toggleTts}
                title={
                  ttsEnabled
                    ? isVi
                      ? "Đang bật đọc phản hồi AI"
                      : "AI voice reply ON"
                    : isVi
                      ? "Bật đọc phản hồi AI bằng giọng nói"
                      : "Enable AI voice reply"
                }
                aria-label="Toggle AI voice output"
                className={`rounded-lg border px-2 py-1 text-[11px] transition ${
                  ttsEnabled
                    ? "border-accent/60 bg-accent/15 text-accent"
                    : "border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                {ttsEnabled ? <Volume2 className="size-3.5" aria-hidden="true" /> : <VolumeX className="size-3.5" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopListening(false);
                  setOpen(false);
                }}
                aria-label="Close AI assistant"
                className="rounded-lg px-2 py-1 text-[13px] text-muted hover:bg-surface hover:text-ink"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <nav className={glass.tabs} aria-label="GateBot">
            {(!privateMode ? (["chat","history","memory","settings"] as const) : (["chat"] as const)).map(k=>
              <button key={k} disabled={busy||listening} aria-pressed={panel===k}
                onClick={()=>navigate(k)}>{({chat:"Chat",history:t("Lịch sử","History"),memory:t("Trí nhớ","Memory"),settings:t("Cài đặt","Settings")})[k]}</button>)}
            <button disabled={busy||listening} aria-pressed={privateMode}
              onClick={()=>{clearChat();privacy(!privateMode);navigate("chat");}}>{privateMode?t("Thoát riêng tư","Exit private"):t("Riêng tư","Private")}</button>
          </nav>
          {companion.error&&<button role="alert" onClick={()=>void companion.reload()} className="p-2 text-xs text-danger">{t("Chưa đồng bộ · Thử lại","Not synced · Retry")}</button>}
          {panel!=="chat" ? <CompanionLibrary vi={isVi} panel={panel} navigate={navigate} companion={companion}
            thread={thread} onOpen={openChat} onClear={clearChat}/> : <>
          {/* Messages */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5 text-sm">
            {privateMode?<p className="text-xs text-muted">{t("Xử lý nội bộ. Đóng để xóa tin tạm.","Internal by default. Close to clear messages.")}</p>:
              !messages.length||messages[0]?.id?.startsWith("greet")?<GateBotPlan tasks={tasks} pin={pin} vi={isVi} close={()=>setOpen(false)}/>:null}
            {older&&thread&&<button disabled={busy} className={glass.primary} onClick={()=>void openChat(thread,messages[0]?.at)}>{t("Tin cũ hơn","Older")}</button>}
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`flex max-w-[90%] items-end gap-2 ${
                    msg.role === "user" ? "flex-row-reverse" : "flex-row"
                  }`}
                >
                  {msg.role === "assistant" && (
                    <AiRobotAvatar
                      size={24}
                      mood={msg.actionExecuted ? "success" : "idle"}
                      className="mb-0.5 shrink-0"
                    />
                  )}
                  <div
                    className={`min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                      msg.role === "user"
                        ? "rounded-br-sm bg-accent text-accent-ink shadow-sm"
                        : "rounded-bl-sm border border-line bg-surface-2/90 text-ink"
                    }`}
                  >
                    {msg.viaVoice && (
                      <Mic className="mr-1 inline-block size-3 align-middle opacity-85" aria-hidden="true" />
                    )}
                    {msg.text}
                    {msg.source && <span className="mt-2 block text-xs text-muted">{msg.source}</span>}
                  </div>
                </div>
                {msg.actionLabel && (
                  <span
                    className={`mt-1 ml-8 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      msg.actionExecuted
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {msg.actionExecuted ? <Check className="size-3 shrink-0" aria-hidden="true" /> : <span aria-hidden="true">•</span>} {msg.actionLabel}
                  </span>
                )}
                {msg.summaryCard && (
                  <div className="mt-1.5 ml-8 w-[84%] rounded-2xl border border-line bg-surface p-3 shadow-sm">
                    <div className="flex items-center justify-between text-[11px] font-medium text-ink-soft">
                      <span className="inline-flex items-center gap-1.5">
                        {msg.summaryCard.unlocked ? (
                          <LockOpen className="size-3.5 text-success" aria-hidden="true" />
                        ) : (
                          <Lock className="size-3.5 text-muted" aria-hidden="true" />
                        )}
                        {msg.summaryCard.unlocked
                          ? isVi
                            ? "Cổng đã mở"
                            : "Gate unlocked"
                          : isVi
                            ? `Còn ${msg.summaryCard.mustRemaining} việc Bắt buộc`
                            : `${msg.summaryCard.mustRemaining} Must-do left`}
                      </span>
                      <span className="font-semibold text-accent tabular-nums">
                        {msg.summaryCard.walletMinutes}p
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{
                          width: `${
                            msg.summaryCard.total > 0
                              ? Math.round((msg.summaryCard.completed / msg.summaryCard.total) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-muted">
                        {msg.summaryCard.nextTaskTitle
                          ? `→ ${msg.summaryCard.nextTaskTitle}`
                          : `${msg.summaryCard.completed}/${msg.summaryCard.total} ${isVi ? "hoàn thành" : "done"}`}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void sendMessage(isVi ? "Mở phần tập trung và chạy 25 phút" : "Open focus and run 25m")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/15 px-2.5 py-1 text-[11px] font-semibold text-accent transition hover:bg-accent hover:text-accent-ink"
                      >
                        <Play className="size-2.5 fill-current" aria-hidden="true" /> {isVi ? "Focus 25p" : "Focus 25m"}
                      </button>
                    </div>
                  </div>
                )}
                {msg.confirm && pendingConfirm?.id===msg.confirm && (
                  <div className="ml-8 mt-2 flex gap-3"><button className={glass.primary} disabled={busy}
                    onClick={()=>void sendMessage(t("Xác nhận","Confirm"),false,true)}>{t("Xác nhận","Confirm")}</button>
                  <button disabled={busy} onClick={()=>setPendingConfirm(undefined)}>{t("Hủy","Cancel")}</button></div>
                )}
              </div>
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-[11.5px] text-muted">
                <AiRobotAvatar size={24} mood="thinking" />
                <span className="rounded-2xl border border-line bg-surface-2 px-3 py-1.5">
                  {isVi ? "GateBot đang xử lý & đồng bộ..." : "GateBot is thinking & syncing..."}
                </span>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          <div className="mx-3 flex items-center gap-2">
            <select aria-label={t("Nhiệm vụ","Task")} value={selected} disabled={busy||!!pendingConfirm} onChange={e=>select(e.target.value)}
              className="min-w-0 flex-1 rounded-xl bg-surface-2 p-2 text-sm">
              <option value="">{t("Tự chọn theo Roadmap","Auto · Roadmap")}</option>
              {tasks.map(item=><option key={item.taskId} value={item.taskId}>{item.title}</option>)}
            </select>
            <button className="min-h-10 text-sm font-semibold text-accent" disabled={busy||listening} onClick={()=>openChat()}>+ {t("Mới","New")}</button>
          </div>
          <div className={glass.actions}>
            {!privateMode && companion.prefs?.cloud && <button type="button" aria-pressed={shareContext}
              disabled={busy} onClick={()=>{
                if(shareContext || window.confirm(t("Cho phép AI đám mây đọc 8 tin gần nhất, tối đa 40 việc, lịch, quỹ thưởng và thống kê tập trung trong cuộc trò chuyện này?", "Allow cloud AI to use the last 8 messages, up to 40 tasks, schedule, rewards and focus stats in this chat?"))) setShareContext(!shareContext);
              }}>{shareContext?t("✓ AI có ngữ cảnh","✓ AI context"):t("Bật ngữ cảnh AI","Enable AI context")}</button>}
            {privateMode && <button type="button" disabled={busy || listening || !input.trim()}
              onClick={() => {
                if(window.confirm(t("Cho phép gửi tin này và tổng số việc tới nhà cung cấp AI nếu cần?", "Allow this message and task totals to go to an AI provider if needed?")))
                  void sendMessage(input, false, false, true);
              }}>{t("AI đám mây một lần","Cloud once")}</button>}
            {[...(isVi?["Chào buổi sáng","Lập kế hoạch hôm nay","Tổng kết tối","Tổng kết tuần","Mở Mood","Chia nhỏ việc này"]:["Good morning","Plan my day","Evening review","Weekly review","Open Mood","Break this task down"]).map(prompt=>({prompt,label:prompt,Icon:Sparkles})),...quickChips].map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={busy}
                onClick={() => void sendMessage(chip.prompt)}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:border-accent/50 hover:bg-accent-soft/40 hover:text-ink disabled:opacity-50"
              >
                <chip.Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{chip.label}</span>
              </button>
            ))}
          </div>

          {/* Voice status hint + Live Voice Waveform */}
          {(voiceStatus || listening) && (
            <div
              className={`flex items-center gap-2.5 px-4 py-1.5 text-[11px] font-medium ${
                voiceIsError
                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  : "bg-accent/10 text-accent"
              }`}
            >
              {listening && !voiceIsError ? (
                <span className="flex h-3.5 items-end gap-0.5" aria-hidden="true">
                  <span className="w-0.5 animate-pulse rounded-full bg-accent" style={{ height: "45%", animationDelay: "0ms" }} />
                  <span className="w-0.5 animate-pulse rounded-full bg-accent" style={{ height: "100%", animationDelay: "120ms" }} />
                  <span className="w-0.5 animate-pulse rounded-full bg-accent" style={{ height: "65%", animationDelay: "240ms" }} />
                  <span className="w-0.5 animate-pulse rounded-full bg-accent" style={{ height: "90%", animationDelay: "360ms" }} />
                  <span className="w-0.5 animate-pulse rounded-full bg-accent" style={{ height: "50%", animationDelay: "480ms" }} />
                </span>
              ) : (
                <Mic className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">{voiceStatus}</span>
            </div>
          )}

          {/* Input + Voice Mic */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (listening) {
                stopListening(false);
              }
              void sendMessage(input, false);
            }}
            className="flex items-center gap-2 border-t border-line bg-surface px-3 py-2.5"
          >
            <button
              type="button"
              onClick={() => void startListening()}
              disabled={busy}
              title={
                voiceSupported
                  ? listening
                    ? isVi
                      ? "Đang nghe — bấm để dừng và gửi ngay"
                      : "Listening — tap to stop and send now"
                    : isVi
                      ? "Bấm để ra lệnh bằng giọng nói (Alt+Shift+A)"
                      : "Tap to speak a command (Alt+Shift+A)"
                  : isVi
                    ? "Trình duyệt chưa hỗ trợ thu âm giọng nói"
                    : "Voice input not supported in this browser"
              }
              aria-label={listening ? "Stop voice input" : "Start voice input"}
              className={`flex size-9 shrink-0 items-center justify-center rounded-xl border transition ${
                listening
                  ? "animate-pulse border-accent bg-accent text-accent-ink shadow-md"
                  : "border-line bg-surface-2 text-ink-soft hover:border-accent/50 hover:text-ink"
              }`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
            </button>

            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => {
                const nextVal = e.target.value;
                setInput(nextVal);
                if (voiceTypingModeRef.current && nextVal.trim()) {
                  transcriptRef.current = nextVal.trim();
                  if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
                  silenceTimerRef.current = window.setTimeout(() => {
                    if (voiceTypingModeRef.current && transcriptRef.current.trim()) {
                      stopListening(true);
                    }
                  }, 2_000);
                }
              }}
              placeholder={
                listening
                  ? isVi
                    ? "Hãy nói lệnh của bạn..."
                    : "Speak your command..."
                  : isVi
                    ? "Nhắn hoặc bấm nút micro để nói lệnh..."
                    : "Message or tap the mic to speak..."
              }
              disabled={busy}
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-[12.5px] text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />

            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded-xl bg-accent px-3 py-2 text-[12px] font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-40"
            >
              {isVi ? "Gửi" : "Send"}
            </button>
          </form>
          </>}
        </section>
      )}
    </>
  );
}
