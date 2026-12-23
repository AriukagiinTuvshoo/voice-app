"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import {
  languages,
  sttEngines,
  recordingModes,
  shortcuts,
  modes,
  themes,
  defaultSettings,
} from "@/lib/constants";
import type {
  Language,
  RecordingState,
  Settings,
  Shortcut,
} from "@/lib/types";
import { AudioRecorder, getAudioInputDevices } from "@/lib/audio-recorder";
import { BrowserSpeechRecognizer, isBrowserSpeechSupported } from "@/lib/speech-recognition";
import { processTranscriptText, getTextStats } from "@/lib/text-processor";
import { HistoryStore } from "@/lib/history-store";
import { SpellCheckClient } from "@/lib/spellcheck-client";
import { HomeDashboard, FileToTextView } from "./HomeDashboard";
import {
  MicIcon,
  PlusIcon,
  HistoryIcon,
  SettingsIcon,
  VolumeIcon,
  SparklesIcon,
  CopyIcon,
  CheckIcon,
  EditIcon,
  TrashIcon,
  FlowBarIcon,
  ShareIcon,
  MusicIcon,
  ZapIcon,
} from "@/components/Icons";

interface Ctx {
  settings: Settings;
  update: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  workspaceText: string;
  setWorkspaceText: (t: string) => void;
  flowbarStatus: {
    status: string;
    visible: boolean;
    last_text: string;
    last_timestamp: number;
  };
  toggleFlowBar: () => Promise<void>;
  triggerFlowBarRecording: () => Promise<void>;
  resetFlowBarPosition: () => Promise<void>;
  quitVoiceApp: () => Promise<void>;
}

const SettingsContext = createContext<Ctx | null>(null);

export function useSettings() {
  const c = useContext(SettingsContext);
  if (!c) throw new Error("useSettings must be used inside AppShell");
  return c;
}

function Provider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [workspaceText, setWorkspaceText] = useState<string>("");
  const [flowbarStatus, setFlowbarStatus] = useState({
    status: "idle",
    visible: true,
    last_text: "",
    last_timestamp: 0,
  });
  const lastSeenTimestampRef = useRef<number>(0);
  const isHydratedRef = useRef<boolean>(false);
  const hasUserModifiedRef = useRef<boolean>(false);

  // Safe initial hydration: fetch GET /api/settings first to prevent overwriting server state
  useEffect(() => {
    let isMounted = true;
    async function loadSettings() {
      let merged: Settings = { ...defaultSettings };

      // 1. Read local cache / migration
      try {
        const localRaw = localStorage.getItem("voice-settings");
        if (localRaw) {
          const parsed = JSON.parse(localRaw);
          if (parsed && typeof parsed === "object") {
            merged = { ...merged, ...parsed };
          }
        }
      } catch {}

      // 2. Fetch server settings from GET /api/settings
      try {
        const res = await fetch("/api/settings");
        if (res.ok) {
          const srv = await res.json();
          if (srv && typeof srv === "object") {
            if (srv.hotkey) merged.desktopHotkey = srv.hotkey;
            if (srv.hud_theme) merged.hudTheme = srv.hud_theme;
            if (srv.stt_engine) merged.sttEngine = srv.stt_engine === "google" ? "auto" : srv.stt_engine;
            if (srv.whisper_model) merged.whisperModel = srv.whisper_model;
            if (srv.chimege_token !== undefined) merged.chimegeToken = srv.chimege_token;
            if (srv.language) merged.language = srv.language;
            if (srv.sound_cues !== undefined) merged.soundCues = Boolean(srv.sound_cues);
            if (srv.number_normalization !== undefined) merged.numberNormalization = Boolean(srv.number_normalization);
            if (srv.voice_actions !== undefined) merged.voiceActions = Boolean(srv.voice_actions);
            if (srv.filler_word_cleaner !== undefined) merged.fillerWordCleaner = Boolean(srv.filler_word_cleaner);
            if (srv.noise_gate !== undefined) merged.noiseGate = Boolean(srv.noise_gate);
            if (srv.auto_insert_text !== undefined) merged.autoInsertText = Boolean(srv.auto_insert_text);
            if (srv.start_with_windows !== undefined) merged.startWithWindows = Boolean(srv.start_with_windows);
            if (srv.custom_snippets !== undefined) merged.customSnippets = Boolean(srv.custom_snippets);
            if (srv.tech_terms_normalization !== undefined) merged.techTermsNormalization = Boolean(srv.tech_terms_normalization);
            if (srv.use_gpu !== undefined) merged.useGpu = Boolean(srv.use_gpu);
            if (srv.cpu_threads !== undefined) merged.cpuThreads = Number(srv.cpu_threads);
            if (srv.snippets && typeof srv.snippets === "object") {
              merged.snippets = { ...(merged.snippets || {}), ...srv.snippets };
            }
            if (Array.isArray(srv.custom_vocabulary)) {
              merged.customVocabulary = srv.custom_vocabulary;
            }
            if (srv.mongolian_grammar !== undefined) {
              merged.mongolianGrammar = Boolean(srv.mongolian_grammar);
            }
            if (srv.offline_only !== undefined) {
              merged.offlineOnly = Boolean(srv.offline_only);
            }
            if (srv.opt_in_google_stt !== undefined) {
              merged.allowCloudStt = Boolean(srv.opt_in_google_stt);
            } else if (srv.allow_cloud_stt !== undefined) {
              merged.allowCloudStt = Boolean(srv.allow_cloud_stt);
            }
          }
        }
      } catch {
        // Backend offline or unreachable — keep cached settings without failing
      }

      if (isMounted) {
        setSettings(merged);
        try {
          localStorage.setItem("voice-settings", JSON.stringify(merged));
        } catch {}
        if (isMounted) isHydratedRef.current = true;
      }
    }

    loadSettings();
    return () => {
      isMounted = false;
    };
  }, []);

  // Sync language selection with Native Windows FlowBar
  useEffect(() => {
    fetch("/api/flowbar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_language", language: settings.language }),
    }).catch(() => {});
  }, [settings.language]);

  // Poll Native Windows FlowBar status (so Ctrl+Alt dictations in Word/Facebook also sync into Workspace & History)
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/flowbar");
        if (!res.ok) return;
        const data = await res.json();
        if (data && typeof data.status === "string") {
          setFlowbarStatus({
            status: data.status,
            visible: Boolean(data.visible),
            last_text: data.last_text || "",
            last_timestamp: data.last_timestamp || 0,
          });

          if (
            data.last_timestamp &&
            data.last_timestamp > lastSeenTimestampRef.current &&
            data.last_text
          ) {
            lastSeenTimestampRef.current = data.last_timestamp;
            setWorkspaceText(data.last_text);
            const stats = getTextStats(data.last_text);
            HistoryStore.add({
              text: data.last_text,
              rawText: data.last_text,
              durationSeconds: data.seconds || 3,
              language: settings.language,
              engine: "Duudlaga Flow (Ctrl+Alt)",
              wordCount: stats.wordCount,
              charCount: stats.charCount,
            });
          }
        }
      } catch {}
    }, 1200);
    return () => clearInterval(timer);
  }, [settings.language]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.dataset.theme =
        settings.theme === "system"
          ? matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : settings.theme;
    };
    apply();
    if (settings.theme !== "system") return;
    const m = matchMedia("(prefers-color-scheme: dark)");
    m.addEventListener("change", apply);
    return () => m.removeEventListener("change", apply);
  }, [settings.theme]);

  const toggleFlowBar = useCallback(async () => {
    try {
      const res = await fetch("/api/flowbar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_visibility" }),
      });
      if (res.ok) {
        const data = await res.json();
        setFlowbarStatus((prev) => ({
          ...prev,
          visible: Boolean(data.visible),
          status: data.status || prev.status,
        }));
      }
    } catch {}
  }, []);

  const triggerFlowBarRecording = useCallback(async () => {
    try {
      const nextAct = flowbarStatus.status === "recording" ? "stop" : "start";
      const res = await fetch("/api/flowbar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: nextAct }),
      });
      if (res.ok) {
        const data = await res.json();
        setFlowbarStatus((prev) => ({
          ...prev,
          visible: true,
          status: data.status || prev.status,
        }));
      }
    } catch {}
  }, [flowbarStatus.status]);

  const resetFlowBarPosition = useCallback(async () => {
    try {
      const res = await fetch("/api/flowbar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_position" }),
      });
      if (res.ok) {
        const data = await res.json();
        setFlowbarStatus((prev) => ({
          ...prev,
          visible: true,
          status: data.status || prev.status,
        }));
      }
    } catch {}
  }, []);

  const quitVoiceApp = useCallback(async () => {
    if (confirm("VOICE системийг бүрэн хаах уу?")) {
      try {
        await fetch("/api/quit", { method: "POST" });
        window.close();
      } catch {}
    }
  }, []);

  // Sync settings with Python server (guarded by isHydratedRef & hasUserModifiedRef to prevent overwriting server state)
  useEffect(() => {
    if (!isHydratedRef.current || !hasUserModifiedRef.current) return;

    try {
      localStorage.setItem("voice-settings", JSON.stringify(settings));
    } catch {}

    fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hotkey: settings.desktopHotkey || "f8",
        hud_theme: settings.hudTheme || "crimson",
        stt_engine: settings.sttEngine === "auto" ? "google" : settings.sttEngine,
        whisper_model: settings.whisperModel || "small",
        chimege_token: settings.chimegeToken || "",
        language: settings.language || "auto",
        sound_cues: Boolean(settings.soundCues),
        number_normalization: Boolean(settings.numberNormalization),
        voice_actions: Boolean(settings.voiceActions),
        filler_word_cleaner: Boolean(settings.fillerWordCleaner),
        noise_gate: Boolean(settings.noiseGate),
        auto_insert_text: Boolean(settings.autoInsertText),
        start_with_windows: Boolean(settings.startWithWindows),
        custom_snippets: Boolean(settings.customSnippets),
        tech_terms_normalization: Boolean(settings.techTermsNormalization),
        use_gpu: settings.useGpu !== undefined ? Boolean(settings.useGpu) : true,
        cpu_threads: settings.cpuThreads || 6,
        snippets: settings.snippets || {},
        custom_vocabulary: settings.customVocabulary || [],
        mongolian_grammar: settings.mongolianGrammar !== undefined ? Boolean(settings.mongolianGrammar) : true,
        offline_only: Boolean(settings.offlineOnly),
        opt_in_google_stt: Boolean(settings.allowCloudStt),
        allow_cloud_stt: Boolean(settings.allowCloudStt),
      }),
    }).catch(() => {});
  }, [settings]);

  const value = useMemo(
    () => ({
      settings,
      update: <K extends keyof Settings>(k: K, v: Settings[K]) => {
        hasUserModifiedRef.current = true;
        setSettings((s) => ({ ...s, [k]: v }));
      },
      workspaceText,
      setWorkspaceText,
      flowbarStatus,
      toggleFlowBar,
      triggerFlowBarRecording,
      resetFlowBarPosition,
      quitVoiceApp,
    }),
    [settings, workspaceText, flowbarStatus, toggleFlowBar, triggerFlowBarRecording, resetFlowBarPosition, quitVoiceApp]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

const navItems = [
  { href: "/dashboard", label: "Нүүр", icon: PlusIcon },
  { href: "/tts", label: "VoiceStudio", icon: VolumeIcon },
  { href: "/lyrics", label: "Auto Lyrics & Хадмал", icon: MusicIcon },
  { href: "/history", label: "Түүх", icon: HistoryIcon },
  { href: "/settings", label: "Тохиргоо", icon: SettingsIcon },
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <Provider>
      <Shell>{children}</Shell>
    </Provider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { settings, update, flowbarStatus, toggleFlowBar, resetFlowBarPosition } = useSettings();

  // Standalone floating pill route — render WITHOUT sidebar or topbar
  if (path === "/flowbar") {
    return <>{children}</>;
  }

  const isFlowRecording = flowbarStatus.status === "recording";
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    if (typeof window !== "undefined") {
      setIsOnline(navigator.onLine);
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      }
    };
  }, []);

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand-wrapper">
          <div className="brand-logo">
            <MicIcon width={18} height={18} />
          </div>
          <span className="brand-title">VOICE</span>
        </Link>

        <nav>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = path === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={isActive ? "nav active" : "nav"}
              >
                <span className="nav-icon">
                  <Icon width={18} height={18} />
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div style={{ marginTop: "auto" }}>
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={() => update("theme", settings.theme === "light" ? "dark" : "light")}
            title="Цайвар болон харанхуй горим солих"
          >
            <span>{settings.theme === "light" ? "☀️ Цайвар горим" : "🌙 Харанхуй горим"}</span>
            <span style={{ opacity: 0.65, fontSize: "11px" }}>Солих</span>
          </button>

          <div className="side-note" style={{ flexDirection: "column", alignItems: "flex-start", gap: "6px", marginTop: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span className="status-dot" />
                <b style={{ color: "var(--text)", fontSize: "12px" }}>Бэлэн</b>
              </div>
              <span style={{ fontSize: "11px", opacity: 0.65 }}>VOICE 1.4.3</span>
            </div>
            <span style={{ fontSize: "11px", lineHeight: 1.4 }}>
              Дурын цонхонд <kbd>{settings.desktopHotkey === "right_ctrl" ? "Баруун Ctrl" : settings.desktopHotkey === "f8" ? "F8" : "Ctrl+Alt"}</kbd> дарж ярьж бичнэ.
            </span>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <b className="mobile-brand">
            <span className="brand-logo" style={{ width: "24px", height: "24px" }}>
              <MicIcon width={14} height={14} />
            </span>
            VOICE
          </b>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              fontSize: "12px",
              color: "var(--muted)",
              minWidth: 0,
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                flexShrink: 0,
                background: isFlowRecording
                  ? "#ef4444"
                  : flowbarStatus.visible
                  ? "#10b981"
                  : "#64748b",
                boxShadow: isFlowRecording
                  ? "0 0 10px #ef4444"
                  : flowbarStatus.visible
                  ? "0 0 8px #10b981"
                  : "none",
              }}
            />
            <span style={{ whiteSpace: "nowrap" }}>
              {isFlowRecording
                ? "Систем дээр яриа бичиж байна..."
                : "Шууд бичих:"}
            </span>
            <kbd style={{ whiteSpace: "nowrap" }}>
              {
                settings.desktopHotkey === "right_ctrl" ? "Баруун Ctrl" :
                settings.desktopHotkey === "f8" ? "F8" :
                settings.desktopHotkey === "ctrl_shift" ? "Ctrl + Shift" :
                settings.desktopHotkey === "alt_shift" ? "Alt + Shift" :
                settings.desktopHotkey === "ctrl_space" ? "Ctrl + Space" :
                settings.desktopHotkey === "f9" ? "F9" :
                settings.desktopHotkey === "f10" ? "F10" :
                settings.desktopHotkey === "f2" ? "F2" :
                settings.desktopHotkey === "f4" ? "F4" :
                "Ctrl + Alt (F8)"
              }
            </kbd>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                fontSize: "11px",
                padding: "3px 9px",
                borderRadius: "12px",
                whiteSpace: "nowrap",
                background: isOnline ? "rgba(16, 185, 129, 0.12)" : "rgba(245, 158, 11, 0.15)",
                color: isOnline ? "#10b981" : "#f59e0b",
                border: isOnline ? "1px solid rgba(16, 185, 129, 0.25)" : "1px solid rgba(245, 158, 11, 0.3)",
                fontWeight: 500,
              }}
              title={isOnline ? "Google Cloud STT холбогдсон" : "Интернетгүй үед Whisper Local автоматаар ажиллана"}
            >
              <span
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  background: isOnline ? "#10b981" : "#f59e0b",
                }}
              />
              {isOnline ? "Онлайн STT" : "Офлайн (Whisper)"}
            </span>
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={toggleFlowBar}
              className="btn-secondary"
              style={{
                fontSize: "12px",
                padding: "6px 12px",
                whiteSpace: "nowrap",
                borderColor: flowbarStatus.visible ? "rgba(16, 185, 129, 0.4)" : undefined,
                background: flowbarStatus.visible ? "rgba(16, 185, 129, 0.08)" : undefined,
              }}
              title="Дэлгэцийн баруун доод буланд хөвөх жижиг VOICE Капсул цонхыг харуулах / нуух"
            >
              <FlowBarIcon width={15} height={15} />
              <span>{flowbarStatus.visible ? "Капсул: Идэвхтэй" : "Капсул: Нуусан"}</span>
            </button>

            <button
              type="button"
              onClick={resetFlowBarPosition}
              className="btn-secondary"
              style={{ fontSize: "12px", padding: "6px 10px", whiteSpace: "nowrap" }}
              title="VOICE Капсул байрлалыг дэлгэцийн баруун доод буланд шилжүүлж сэргээх"
            >
              <span>📍 Байрлал</span>
            </button>

            <Link
              href="/lyrics"
              className="btn-secondary"
              style={{
                fontSize: "12px",
                padding: "7px 12px",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
              title="Дуу оруулаад синхрон lyrics, хадмал бичвэр (LRC / SRT) үүсгэх"
            >
              <MusicIcon width={15} height={15} style={{ color: "#a855f7" }} />
              <span>Auto Lyrics</span>
            </Link>

            <LanguageSelect
              value={settings.language}
              onChange={(v) => update("language", v)}
            />
          </div>
        </header>

        {children}
      </main>

      <nav className="mobile-nav">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = path === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={isActive ? "mnav active" : "mnav"}
            >
              <Icon width={18} height={18} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function LanguageSelect({
  value,
  onChange,
}: {
  value: Language;
  onChange: (v: Language) => void;
}) {
  return (
    <label className="language">
      <span className="sr">Language</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Language)}
      >
        {languages.map((x) => (
          <option key={x.value} value={x.value}>
            {x.icon} {x.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Workspace() {
  const { settings, update, workspaceText, setWorkspaceText } = useSettings();
  const [state, setState] = useState<RecordingState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [rawText, setRawText] = useState("");
  const [workspaceMode, setWorkspaceMode] = useState<"home" | "mic" | "file">("home");
  const [livePreview, setLivePreview] = useState("");
  const [editing, setEditing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [audioLevels, setAudioLevels] = useState<number[]>([12, 18, 26, 18, 12]);
  const [copied, setCopied] = useState(false);
  const [showSnippetsBar, setShowSnippetsBar] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryData, setSummaryData] = useState<{
    summary: string;
    key_points: string[];
    action_items: string[];
    decisions: string[];
  } | null>(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [rewriting, setRewriting] = useState(false);
  const [showStyleMenu, setShowStyleMenu] = useState(false);
  const [formattingNumbers, setFormattingNumbers] = useState(false);
  const [formattedSuccess, setFormattedSuccess] = useState(false);
  const [insertSuccess, setInsertSuccess] = useState(false);
  const [rewrittenResult, setRewrittenResult] = useState<{
    style: string;
    rewritten: string;
  } | null>(null);

  // Spellcheck state
  const [spellChecking, setSpellChecking] = useState(false);
  const [spellCheckResults, setSpellCheckResults] = useState<{
    misspelled: string[];
    suggestions: Record<string, string[]>;
  }>({ misspelled: [], suggestions: {} });
  const [showSpellPanel, setShowSpellPanel] = useState(false);

  // TTS audio state
  const [ttsLoading, setTtsLoading] = useState(false);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRecorderRef = useRef<AudioRecorder | null>(null);
  const browserRecognizerRef = useRef<BrowserSpeechRecognizer | null>(null);
  const pttActiveRef = useRef(false);

  useEffect(() => {
    if (workspaceText && workspaceText !== rawText && state !== "recording") {
      setRawText(workspaceText);
    }
  }, [workspaceText, rawText, state]);

  useEffect(() => {
    if (state === "recording") {
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [state]);

  const stopAndTranscribe = useCallback(
    async (currentDuration: number) => {
      setState("processing");
      setErrorMessage("");
      setLivePreview("");

      try {
        let browserTranscript = "";
        let serverTranscript = "";
        let usedEngine = "Google Neural STT (mn-MN)";

        if (browserRecognizerRef.current) {
          browserTranscript = await browserRecognizerRef.current.stop();
          browserRecognizerRef.current = null;
        }

        if (audioRecorderRef.current) {
          const wavBlob = await audioRecorderRef.current.stop();
          audioRecorderRef.current = null;

          // Always send WAV to enhanced Python STT server for high-accuracy recognition
          try {
            const formData = new FormData();
            formData.append("audio", wavBlob, "speech.wav");
            formData.append("language", settings.language);
            formData.append("punctuate", String(settings.autoPunctuation));

            const res = await fetch("/api/chimege/transcribe", {
              method: "POST",
              body: formData,
            });

            if (res.ok) {
              const data = await res.json();
              if (data.text && data.text.trim()) {
                serverTranscript = data.text.trim();
                if (data.engine) usedEngine = data.engine;
              }
            }
          } catch (e) {
            console.warn("Server STT fallback to browser STT:", e);
          }
        }

        // Always prefer serverTranscript (Multilingual Code-Switching mn-MN + en-US + ja-JP engine)
        const transcript = serverTranscript || browserTranscript;

        if (!transcript || !transcript.trim()) {
          setState("idle");
          setErrorMessage("Яриа сонсогдсонгүй. Микрофондоо ойрхон, тод ярина уу.");
          return;
        }

        const processed = processTranscriptText(transcript, {
          mode: settings.processingMode,
          autoPunctuation: settings.autoPunctuation,
          removeFillers: settings.removeFillers,
          language: settings.language,
          customSnippets: settings.customSnippets,
          snippets: settings.snippets,
        });

        setRawText(processed);
        setWorkspaceText(processed);
        setState("success");
        navigator.clipboard?.writeText(processed).catch(() => {});

        if (settings.saveTranscripts) {
          const stats = getTextStats(processed);
          HistoryStore.add({
            text: processed,
            rawText: transcript,
            durationSeconds: currentDuration,
            language: settings.language,
            engine: usedEngine,
            wordCount: stats.wordCount,
            charCount: stats.charCount,
          });
        }

        if (settings.autoCorrection) {
          setSpellChecking(true);
          SpellCheckClient.check(processed).then((res) => {
            setSpellCheckResults({
              misspelled: res.misspelled,
              suggestions: res.suggestions,
            });
            if (res.misspelled.length > 0) {
              setShowSpellPanel(true);
            }
            setSpellChecking(false);
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Яриа танихад алдаа гарлаа.";
        setErrorMessage(msg);
        setState("error");
      }
    },
    [settings, setWorkspaceText]
  );

  const startRecording = useCallback(async () => {
    setErrorMessage("");
    setSeconds(0);
    setLivePreview("");

    try {
      if (isBrowserSpeechSupported() && settings.sttEngine !== "chimege") {
        try {
          const recognizer = new BrowserSpeechRecognizer({
            language: settings.language,
            onInterim: (previewText) => {
              setLivePreview(previewText);
            },
            onError: (err) => {
              console.warn("Browser Speech warning:", err);
            },
          });
          browserRecognizerRef.current = recognizer;
          recognizer.start();
        } catch (recErr) {
          console.warn("Browser speech recognizer init error:", recErr);
          browserRecognizerRef.current = null;
        }
      }

      const recorder = new AudioRecorder({
        deviceId: settings.selectedAudioDevice,
        autoStop: settings.autoStop,
        onAudioLevel: (lvl) => {
          setAudioLevels((prev) => [
            ...prev.slice(1),
            Math.max(6, Math.round(lvl * 36)),
          ]);
        },
        onSilenceDetected: () => {
          stopAndTranscribe(seconds);
        },
      });
      audioRecorderRef.current = recorder;
      await recorder.start();

      setState("recording");
    } catch (err: unknown) {
      if (browserRecognizerRef.current) {
        browserRecognizerRef.current.abort();
        browserRecognizerRef.current = null;
      }
      if (audioRecorderRef.current) {
        audioRecorderRef.current.cancel();
        audioRecorderRef.current = null;
      }
      const msg =
        err instanceof Error
          ? err.message
          : "Микрофон ажиллуулахад алдаа гарлаа. Зөвшөөрөл шалгана уу.";
      setErrorMessage(msg);
      setState("error");
    }
  }, [settings, seconds, stopAndTranscribe]);

  const toggleRecording = useCallback(() => {
    if (state === "idle" || state === "error" || state === "success") {
      startRecording();
    } else if (state === "recording") {
      stopAndTranscribe(seconds);
    }
  }, [state, seconds, startRecording, stopAndTranscribe]);

  // Keyboard shortcut inside web app
  useEffect(() => {
    const isPushToTalk = settings.recordingMode === "push_to_talk";

    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.matches("input,textarea,[contenteditable=true]") || e.repeat) return;

      const s = settings.shortcut;
      const ok =
        s === "Space"
          ? e.code === "Space"
          : s.startsWith("Ctrl+")
          ? e.ctrlKey && e.code === s.slice(5)
          : s.startsWith("Alt+")
          ? e.altKey && e.code === s.slice(4)
          : e.key === s;

      if (!ok) return;
      e.preventDefault();

      if (isPushToTalk) {
        if (!pttActiveRef.current && state !== "recording" && state !== "processing") {
          pttActiveRef.current = true;
          startRecording();
        }
      } else {
        toggleRecording();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!isPushToTalk || !pttActiveRef.current) return;
      const s = settings.shortcut;
      const ok =
        s === "Space"
          ? e.code === "Space"
          : s.startsWith("Ctrl+")
          ? e.ctrlKey || e.code === s.slice(5)
          : s.startsWith("Alt+")
          ? e.altKey || e.code === s.slice(4)
          : e.key === s;

      if (ok) {
        pttActiveRef.current = false;
        if (state === "recording") {
          stopAndTranscribe(seconds);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [settings.shortcut, settings.recordingMode, state, seconds, startRecording, stopAndTranscribe, toggleRecording]);

  const handleRunSpellCheck = async () => {
    if (!rawText.trim()) return;
    setSpellChecking(true);
    try {
      const res = await SpellCheckClient.check(rawText);
      setSpellCheckResults({
        misspelled: res.misspelled,
        suggestions: res.suggestions,
      });
      setShowSpellPanel(true);
    } catch {
      setErrorMessage("Зөв бичгийн дүрэм шалгахад алдаа гарлаа.");
    } finally {
      setSpellChecking(false);
    }
  };

  const applySuggestion = (misspelledWord: string, candidate: string) => {
    const regex = new RegExp(`(?<=[^\\p{L}]|^)${misspelledWord}(?=[^\\p{L}]|$)`, "gu");
    const updated = rawText.replace(regex, candidate);
    setRawText(updated);
    setWorkspaceText(updated);

    setSpellCheckResults((prev) => ({
      misspelled: prev.misspelled.filter((w) => w !== misspelledWord),
      suggestions: prev.suggestions,
    }));
  };

  const applyAllCorrections = () => {
    let updated = rawText;
    for (const word of spellCheckResults.misspelled) {
      const candidate = spellCheckResults.suggestions[word]?.[0];
      if (candidate) {
        const regex = new RegExp(`(?<=[^\\p{L}]|^)${word}(?=[^\\p{L}]|$)`, "gu");
        updated = updated.replace(regex, candidate);
      }
    }
    setRawText(updated);
    setWorkspaceText(updated);
    setSpellCheckResults({ misspelled: [], suggestions: {} });
  };

  const playTextToSpeech = async (textToSpeak: string) => {
    if (!textToSpeak.trim()) return;
    setTtsLoading(true);

    try {
      let preferredVoice = "mn-MN-YesuiNeural";
      try {
        const savedClones = localStorage.getItem("voice_clones");
        if (savedClones) {
          const parsed = JSON.parse(savedClones);
          if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id) {
            preferredVoice = parsed[0].id;
          }
        }
      } catch {}

      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: textToSpeak.trim(),
          voice: preferredVoice,
          preset: "broadcast",
        }),
      });

      if (!res.ok) {
        throw new Error("TTS дуу үүсгэхэд алдаа гарлаа.");
      }

      const blob = await res.blob();
      const audioUrl = URL.createObjectURL(blob);

      if (!ttsAudioRef.current) {
        ttsAudioRef.current = new Audio();
      }
      ttsAudioRef.current.src = audioUrl;
      await ttsAudioRef.current.play();
    } catch (err: unknown) {
      console.warn("TTS Play error:", err);
    } finally {
      setTtsLoading(false);
    }
  };

  const copyToClipboard = () => {
    if (!rawText) return;
    navigator.clipboard?.writeText(rawText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFormatNumbers = async () => {
    if (!rawText.trim() || formattingNumbers) return;
    setFormattingNumbers(true);
    try {
      const res = await fetch("/api/format-numbers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: rawText.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.formatted_text) {
          setRawText(data.formatted_text);
          setWorkspaceText(data.formatted_text);
          setFormattedSuccess(true);
          setTimeout(() => setFormattedSuccess(false), 2500);
        }
      }
    } catch (e) {
      console.warn("Format numbers error", e);
    } finally {
      setFormattingNumbers(false);
    }
  };

  const handleRewriteStyle = async (chosenStyle: string) => {
    if (!rawText.trim()) return;
    setRewriting(true);
    setShowStyleMenu(false);
    try {
      const res = await fetch("/api/rewrite-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: rawText.trim(), style: chosenStyle }),
      });
      if (res.ok) {
        const data = await res.json();
        setRewrittenResult({ style: chosenStyle, rewritten: data.rewritten });
      }
    } catch (e) {
      console.warn("Rewrite error", e);
    } finally {
      setRewriting(false);
    }
  };

  const handleSummarize = async () => {
    if (!rawText.trim()) return;
    setSummarizing(true);
    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: rawText.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setSummaryData(data);
        setShowSummaryModal(true);
      }
    } catch (e) {
      console.warn("Summarize error", e);
    } finally {
      setSummarizing(false);
    }
  };

  const label =
    state === "idle"
      ? "ЯРЬЖ ЭХЛЭХ"
      : state === "recording"
      ? "ЯРЬЖ БАЙНА..."
      : state === "processing"
      ? "БОЛОВСРУУЛЖ БАЙНА..."
      : state === "error"
      ? "ДАХИН ОРОЛДОХ"
      : "БИЧЛЭГ БЭЛЭН";

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  const displayedText = state === "recording" && livePreview ? livePreview : rawText;
  const stats = getTextStats(displayedText);

  return (
    <section className="workspace">
      <div className="mode-switcher" role="tablist" aria-label="Ажлын горим">
        <button
          type="button"
          role="tab"
          aria-selected={workspaceMode === "home"}
          className={workspaceMode === "home" ? "mode-tab active" : "mode-tab"}
          onClick={() => setWorkspaceMode("home")}
        >
          <span>🏠</span>
          <span>Нүүр</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={workspaceMode === "mic"}
          className={workspaceMode === "mic" ? "mode-tab active" : "mode-tab"}
          onClick={() => setWorkspaceMode("mic")}
        >
          <span>🎙️</span>
          <span>Микрофоноос текст</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={workspaceMode === "file"}
          className={workspaceMode === "file" ? "mode-tab active" : "mode-tab"}
          onClick={() => setWorkspaceMode("file")}
        >
          <span>🎵</span>
          <span>Файлаас текст</span>
        </button>
      </div>

      {workspaceMode === "home" && (
        <HomeDashboard
          hotkey={settings.desktopHotkey || "f8"}
          hudTheme={settings.hudTheme || "crimson"}
          onChangeHudTheme={(th) => update("hudTheme", th)}
          onOpenFileMode={() => setWorkspaceMode("file")}
          onOpenMicMode={() => setWorkspaceMode("mic")}
          onLoadTranscript={(txt) => {
            setRawText(txt);
            setWorkspaceText(txt);
            setWorkspaceMode("mic");
          }}
        />
      )}

      {workspaceMode === "file" && (
        <FileToTextView
          defaultLanguage={settings.language}
          onUseInWorkspace={(txt) => {
            setRawText(txt);
            setWorkspaceText(txt);
            setWorkspaceMode("mic");
          }}
        />
      )}

      {workspaceMode === "mic" && (
      <>
      <div className="heading" style={{ marginBottom: "22px" }}>
        <div>
          <small>VOICE INTELLIGENCE STUDIO — Ухаалаг Дуу Хоолойн Орчин</small>
          <h1 style={{ fontSize: "clamp(28px, 3.6vw, 40px)", margin: "6px 0 8px" }}>Ярихыг урлаг болго.</h1>
          <p style={{ fontSize: "14px", maxWidth: "740px" }}>
            Монгол, Англи, Япон яриа таних, зөв бичих дүрэм, дуу хоолой хувилах (VoiceStudio) болон Word / Chrome / Telegram дээр <kbd>F8</kbd> эсвэл <kbd>Ctrl+Alt</kbd> дарж шууд бичих систем.
          </p>
        </div>
      </div>

      <div className={`stage ${state === "recording" ? "active-stage" : ""}`}>
        <div className={`stage-pill ${state === "recording" ? "recording" : state === "processing" ? "processing" : ""}`}>
          <span className="stage-pill-dot" />
          <span>
            {state === "recording"
              ? `Сонсож байна • ${mm}:${ss}`
              : state === "processing"
              ? "AI боловсруулж байна..."
              : "Студи бэлэн • Микрофон идэвхтэй"}
          </span>
        </div>

        <div className={state === "recording" ? "halo pulse" : "halo"}>
          <button
            className={state === "recording" ? "mic recording" : "mic"}
            onClick={toggleRecording}
            disabled={state === "processing"}
            aria-label={label}
            aria-pressed={state === "recording"}
          >
            <MicIcon width={36} height={36} />
          </button>
        </div>

        <strong>{label}</strong>

        {/* 16-Bar Symmetric Studio Equalizer */}
        <div className="waveform-bars" aria-hidden="true">
          {Array.from({ length: 16 }, (_, idx) => {
            const mirrorIdx = Math.min(idx, 15 - idx);
            const srcLevel = audioLevels[mirrorIdx % audioLevels.length] || 10;
            const idleH = 5 + ((mirrorIdx * 3) % 10);
            const liveH = Math.max(6, Math.min(34, srcLevel * 0.95 + (idx % 2 === 0 ? 5 : -2)));
            return (
              <div
                key={idx}
                className={`waveform-bar ${state === "recording" ? "live" : ""}`}
                style={{
                  height: `${state === "recording" ? liveH : idleH}px`,
                  opacity: state === "recording" ? 0.85 : 0.32,
                }}
              />
            );
          })}
        </div>

        <p style={{ fontSize: "12.5px", color: "var(--muted)", margin: 0, textAlign: "center", maxWidth: "560px" }}>
          {state === "recording"
            ? livePreview
              ? `Сонсож байна: "${livePreview}"`
              : "Дуу хоолойг бодит цагт бичиж байна..."
            : "✨ Микрофон дээр дарж ярих эсвэл дурын програм дээр F8 / Ctrl+Alt дарж шууд бичээрэй"}
        </p>
      </div>

      {state === "error" && errorMessage && (
        <div className="error" role="alert">
          <b>Мэдээлэл:</b> {errorMessage}
        </div>
      )}

      {/* Transcript Section */}
      <section className="transcript">
        <header>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <SparklesIcon width={16} height={16} style={{ color: "var(--accent)" }} />
            <b>Таны текст</b>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowSnippetsBar(!showSnippetsBar)}
              style={{
                fontSize: "11px",
                padding: "3px 8px",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                borderRadius: "6px",
              }}
              title="Бэлэн үгс / Voice Snippets шууд оруулах"
            >
              <ZapIcon width={12} height={12} />
              <span>Бэлэн үгс ({Object.keys(settings.snippets || {}).length})</span>
            </button>
            <span>
              {stats.wordCount} үг • {stats.charCount} тэмдэгт
            </span>
          </div>
        </header>

        {showSnippetsBar && settings.snippets && Object.keys(settings.snippets).length > 0 && (
          <div
            style={{
              display: "flex",
              gap: "6px",
              flexWrap: "wrap",
              padding: "10px 14px",
              background: "rgba(255, 255, 255, 0.03)",
              borderBottom: "1px solid var(--border-color, rgba(255,255,255,0.08))",
              alignItems: "center",
            }}
          >
            <span style={{ fontSize: "11px", color: "var(--muted)", marginRight: "4px" }}>
              Нэмэх:
            </span>
            {Object.entries(settings.snippets).map(([trigger, expansion]) => (
              <button
                key={trigger}
                type="button"
                className="btn-secondary"
                onClick={() => {
                  const sep = rawText && !rawText.endsWith(" ") && !rawText.endsWith("\n") ? " " : "";
                  const updated = (rawText || "") + sep + expansion;
                  setRawText(updated);
                  setWorkspaceText(updated);
                }}
                style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "6px" }}
                title={`Текстэнд оруулах: "${expansion}"`}
              >
                <span style={{ color: "var(--accent)" }}>{trigger}</span>
              </button>
            ))}
          </div>
        )}

        <div className="transcript-body">
          {state === "processing" ? (
            <div className="empty">
              <b>Хиймэл оюун яриаг боловсруулж байна...</b>
              <small>Түр хүлээнэ үү</small>
            </div>
          ) : editing ? (
            <textarea
              autoFocus
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setWorkspaceText(e.target.value);
              }}
              placeholder="Бичвэр энд харагдана..."
            />
          ) : displayedText ? (
            <div
              className="utterance-bubble"
              onClick={() => setEditing(true)}
              title="Дарж шууд засах боломжтой"
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", fontSize: "11px", color: "var(--muted)" }}>
                <span style={{ fontWeight: 600, color: "var(--accent)" }}>🎤 Таны бичвэр • Дарж засах</span>
                <span>~{Math.max(1, Math.ceil(stats.charCount / 14))} сек уншилт</span>
              </div>
              <p className="transcript-text" style={{ margin: 0 }}>{displayedText}</p>
            </div>
          ) : (
            <div className="empty">
              <b>Таны яриа ба бичвэр энд шууд бууна</b>
              <small>
                Дээрх микрофон дээр дарж ярих, эсвэл доорх жишээнээс сонгож AI найруулга болон VoiceStudio хоолойг шууд туршаарай.
              </small>
              <div className="starter-grid">
                {[
                  "Сайн байна уу? Маргааш 14:30 цагт уулзалтаа товлоё.",
                  "2026 оны 12-р сарын 8-нд 50,000₮-ийн QPay төлбөр 95.8% амжилттай.",
                  "Өнөөдөр Улаанбаатар хотод цаг агаар цэлмэг, сайхан өдөр байна!",
                ].map((sample, sIdx) => (
                  <button
                    key={sIdx}
                    type="button"
                    className="starter-chip"
                    onClick={() => {
                      setRawText(sample);
                      setWorkspaceText(sample);
                    }}
                  >
                    ✨ {sample}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Spellcheck Suggestions Panel */}
        {showSpellPanel && spellCheckResults.misspelled.length > 0 && (
          <div className="spellcheck-panel">
            <div className="spellcheck-header">
              <div className="spellcheck-title">
                <SparklesIcon width={16} height={16} style={{ color: "#ef4444" }} />
                <span>Зөв бичгийн алдаа</span>
                <span className="spellcheck-badge">
                  {spellCheckResults.misspelled.length}
                </span>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button className="btn-secondary" onClick={applyAllCorrections}>
                  Бүгдийг засах
                </button>
                <button
                  className="btn-secondary"
                  onClick={() => setShowSpellPanel(false)}
                >
                  Хаах
                </button>
              </div>
            </div>

            <div className="spellcheck-words">
              {spellCheckResults.misspelled.map((word) => {
                const candidates = spellCheckResults.suggestions[word] || [];
                return (
                  <div key={word} className="spellcheck-item">
                    <span className="misspelled-tag">{word}</span>
                    <span>→</span>
                    {candidates.length > 0 ? (
                      candidates.slice(0, 5).map((cand) => (
                        <button
                          key={cand}
                          className="suggestion-pill"
                          onClick={() => applySuggestion(word, cand)}
                          title="Дарж энэ хувилбараар солих"
                        >
                          {cand}
                        </button>
                      ))
                    ) : (
                      <small style={{ color: "var(--muted)" }}>Санал олдсонгүй</small>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {showSpellPanel && spellCheckResults.misspelled.length === 0 && !spellChecking && (
          <div className="spellcheck-panel">
            <div className="spellcheck-header">
              <div className="spellcheck-title">
                <span className="spellcheck-badge clean">
                  <CheckIcon width={12} height={12} />
                </span>
                <span>Зөв бичгийн алдаа илэрсэнгүй! (Зөв)</span>
              </div>
              <button
                className="btn-secondary"
                onClick={() => setShowSpellPanel(false)}
              >
                Хаах
              </button>
            </div>
          </div>
        )}

        {rewrittenResult && (
          <div
            style={{
              margin: "12px 18px",
              padding: "14px 16px",
              background: "rgba(16, 185, 129, 0.08)",
              border: "1px solid rgba(16, 185, 129, 0.3)",
              borderRadius: "10px",
              fontSize: "0.92rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
              <div style={{ fontWeight: 600, color: "#10b981", display: "flex", alignItems: "center", gap: "6px" }}>
                <SparklesIcon width={16} height={16} />
                <span>
                  {rewrittenResult.style === "formal" ? "💼 Албан бичиг найруулга" :
                   rewrittenResult.style === "email" ? "✉️ Ажлын имэйл найруулга" :
                   rewrittenResult.style === "social" ? "💬 Сошиал пост найруулга" : "🧹 Зассан найруулга"}
                </span>
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    setRawText(rewrittenResult.rewritten);
                    setWorkspaceText(rewrittenResult.rewritten);
                    setRewrittenResult(null);
                  }}
                  style={{ fontSize: "11px", padding: "4px 10px" }}
                  title="Одоогийн текстийг энэ хувилбараар солих"
                >
                  Зөвшөөрч солих
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(rewrittenResult.rewritten);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  style={{ fontSize: "11px", padding: "4px 8px" }}
                >
                  Хуулах
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setRewrittenResult(null)}
                  style={{ fontSize: "11px", padding: "4px 8px" }}
                >
                  Хаах
                </button>
              </div>
            </div>
            <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.5, color: "var(--text)" }}>
              {rewrittenResult.rewritten}
            </div>
          </div>
        )}

        <footer>
          <button
            className="btn-primary"
            onClick={async () => {
              if (!rawText) return;
              try {
                const r = await fetch("/api/flowbar", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ insertText: rawText }),
                });
                if (r.ok) {
                  setInsertSuccess(true);
                  setTimeout(() => setInsertSuccess(false), 2200);
                } else {
                  setErrorMessage("Цонх руу бичихэд алдаа гарлаа.");
                }
              } catch {
                setErrorMessage("Сервертэй холбогдож чадсангүй.");
              }
            }}
            disabled={!rawText}
            title="Сүүлд ажиллаж байсан Word, Facebook, Chrome, Antigravity цонх руу шууд бичих"
          >
            <FlowBarIcon width={15} height={15} />
            <span>{insertSuccess ? "✓ Цонх руу бичигдлээ!" : "Цонх руу шууд бичих"}</span>
          </button>
          <button
            className="btn-secondary"
            onClick={() => playTextToSpeech(rawText)}
            disabled={!rawText || ttsLoading}
          >
            <VolumeIcon width={15} height={15} />
            <span>{ttsLoading ? "Уншиж байна..." : "Сонсох (VoiceStudio)"}</span>
          </button>
          <div style={{ position: "relative", display: "inline-block" }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowStyleMenu(!showStyleMenu)}
              disabled={!rawText || rewriting}
              title="Яриаг албан бичиг, ажлын имэйл, сошиал пост болгон найруулах"
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <SparklesIcon width={15} height={15} />
              <span>{rewriting ? "Найруулж байна..." : "🎨 Найруулга"}</span>
            </button>

            {showStyleMenu && (
              <div
                style={{
                  position: "absolute",
                  bottom: "100%",
                  left: 0,
                  marginBottom: "8px",
                  background: "var(--bg-card, #1e1e24)",
                  border: "1px solid var(--border-color, rgba(255,255,255,0.15))",
                  borderRadius: "10px",
                  boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
                  padding: "6px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  zIndex: 50,
                  minWidth: "190px",
                }}
              >
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleRewriteStyle("formal")}
                  style={{ textAlign: "left", fontSize: "12px", padding: "8px 12px", border: "none", width: "100%", justifyContent: "flex-start" }}
                >
                  💼 Албан бичиг / Тайлан
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleRewriteStyle("email")}
                  style={{ textAlign: "left", fontSize: "12px", padding: "8px 12px", border: "none", width: "100%", justifyContent: "flex-start" }}
                >
                  ✉️ Ажлын имэйл хэлбэр
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleRewriteStyle("social")}
                  style={{ textAlign: "left", fontSize: "12px", padding: "8px 12px", border: "none", width: "100%", justifyContent: "flex-start" }}
                >
                  💬 Сошиал / Товч
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleRewriteStyle("proofread")}
                  style={{ textAlign: "left", fontSize: "12px", padding: "8px 12px", border: "none", width: "100%", justifyContent: "flex-start" }}
                >
                  🧹 Алдаа ба давталт засах
                </button>
              </div>
            )}
          </div>

          <button
            className="btn-secondary"
            onClick={handleFormatNumbers}
            disabled={!rawText || formattingNumbers}
            title="Тоо, мөнгөн дүн (₮, $), утасны дугаарыг ухаалгаар форматлах"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <span style={{ fontSize: "13px" }}>🔢</span>
            <span>{formattingNumbers ? "Цэгцэлж байна..." : formattedSuccess ? "Цэгцэллээ! ✓" : "Тоо & Валют"}</span>
          </button>
          <button
            className="btn-secondary"
            onClick={handleSummarize}
            disabled={!rawText || summarizing}
            title="Гол санаа, шийдвэр, хийх ажлуудыг ялгаж харах"
          >
            <SparklesIcon width={15} height={15} />
            <span>{summarizing ? "Товчилж байна..." : "AI Товчлол"}</span>
          </button>
          <button
            className="btn-secondary"
            onClick={handleRunSpellCheck}
            disabled={!rawText || spellChecking}
          >
            <SparklesIcon width={15} height={15} />
            <span>{spellChecking ? "Шалгаж байна..." : "Зөв бичиг шалгах"}</span>
          </button>
          <button className="btn-secondary" onClick={() => setEditing(!editing)} disabled={!rawText}>
            <EditIcon width={15} height={15} />
            <span>{editing ? "Хадгалах" : "Засах"}</span>
          </button>
          <button className="btn-secondary" onClick={copyToClipboard} disabled={!rawText}>
            {copied ? <CheckIcon width={15} height={15} /> : <CopyIcon width={15} height={15} />}
            <span>{copied ? "Хуулагдлаа!" : "Хуулах"}</span>
          </button>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              className="btn-secondary"
              onClick={() => {
                if (!rawText) return;
                navigator.share({
                  title: "VOICE Текст",
                  text: rawText,
                }).catch(() => {});
              }}
              disabled={!rawText}
              title="Утсаараа Facebook, Messenger, Telegram руу шууд хуваалцах"
            >
              <ShareIcon width={15} height={15} />
              <span>Хуваалцах</span>
            </button>
          )}
          <button
            className="btn-danger"
            onClick={() => {
              setRawText("");
              setLivePreview("");
              setWorkspaceText("");
              setEditing(false);
              setState("idle");
              setSeconds(0);
              setSpellCheckResults({ misspelled: [], suggestions: {} });
              setShowSpellPanel(false);
            }}
            disabled={!rawText}
          >
            <TrashIcon width={15} height={15} />
            <span>Арилгах</span>
          </button>
        </footer>
      </section>
{showSummaryModal && summaryData && (
          <div
            style={{
              margin: "16px 20px 20px 20px",
              padding: "16px 18px",
              background: "rgba(99, 102, 241, 0.08)",
              border: "1px solid rgba(99, 102, 241, 0.3)",
              borderRadius: "12px",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              fontSize: "0.9rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--primary, #6366f1)" }}>
                <SparklesIcon width={18} height={18} />
                <span>AI Smart Товчлол ба Хийх ажлууд</span>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowSummaryModal(false)}
                style={{ fontSize: "11px", padding: "4px 8px" }}
              >
                Хаах
              </button>
            </div>

            {summaryData.summary && (
              <div>
                <strong>Товч тойм:</strong> {summaryData.summary}
              </div>
            )}

            {summaryData.key_points && summaryData.key_points.length > 0 && (
              <div>
                <strong>📌 Гол санаанууд:</strong>
                <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                  {summaryData.key_points.map((pt, idx) => (
                    <li key={idx} style={{ marginTop: "2px" }}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}

            {summaryData.decisions && summaryData.decisions.length > 0 && (
              <div>
                <strong>🎯 Гарсан шийдвэрүүд:</strong>
                <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                  {summaryData.decisions.map((dec, idx) => (
                    <li key={idx} style={{ marginTop: "2px", color: "#10b981" }}>{dec}</li>
                  ))}
                </ul>
              </div>
            )}

            {summaryData.action_items && summaryData.action_items.length > 0 && (
              <div>
                <strong>✅ Хийх ажлууд (Action Items):</strong>
                <ul style={{ listStyleType: "none", margin: "4px 0 0 0", padding: 0 }}>
                  {summaryData.action_items.map((act, idx) => (
                    <li key={idx} style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
                      <input type="checkbox" defaultChecked={false} style={{ cursor: "pointer" }} />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

      <div className="meta">
        <span>
          Апп доторх товч <kbd>{settings.shortcut}</kbd>
        </span>
        <span>
          Word / Facebook дээр шууд бичих <kbd>Ctrl+Alt</kbd>
        </span>
        <span>
          Горим <b>{settings.recordingMode}</b>
        </span>
        <span>
          Студи <b>VoiceStudio AI</b>
        </span>
      </div>
      </>
      )}
    </section>
  );
}

export function SettingsPanel() {
  const { settings, update, flowbarStatus, toggleFlowBar, triggerFlowBarRecording, resetFlowBarPosition, quitVoiceApp } = useSettings();
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [hardwareInfo, setHardwareInfo] = useState<{
    has_gpu: boolean;
    gpu_name: string;
    vram_mb: number;
    driver_version: string;
    cuda_version: string;
    cuda_binary_available?: boolean;
    backend_status?: string;
    status_message?: string;
  } | null>(null);
  const [newTrigger, setNewTrigger] = useState("");
  const [newVocabWord, setNewVocabWord] = useState("");
  const [vocabError, setVocabError] = useState("");
  const [newReplacement, setNewReplacement] = useState("");
  const [isTestingMic, setIsTestingMic] = useState(false);
  const [micVolume, setMicVolume] = useState(0);
  const [micTestError, setMicTestError] = useState("");
  const [historyClearedMsg, setHistoryClearedMsg] = useState("");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState("");
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);

  useEffect(() => {
    getAudioInputDevices().then(setAudioDevices);
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        if (d?.hardware) setHardwareInfo(d.hardware);
      })
      .catch(() => {});
  }, []);

  const stopMicTest = useCallback(() => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsTestingMic(false);
    setMicVolume(0);
  }, []);

  const startMicTest = async () => {
    if (isTestingMic) {
      stopMicTest();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: settings.selectedAudioDevice ? { deviceId: { exact: settings.selectedAudioDevice } } : true,
      });
      micStreamRef.current = stream;
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      setIsTestingMic(true);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const checkVolume = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        const vol = Math.min(100, Math.round((avg / 60) * 100));
        setMicVolume(vol);
        animFrameRef.current = requestAnimationFrame(checkVolume);
      };
      checkVolume();
    } catch {
      setMicTestError("Микрофонд холбогдож чадсангүй. Төхөөрөмжийн зөвшөөрлийг шалгана уу.");
      stopMicTest();
    }
  };

  useEffect(() => {
    return () => {
      stopMicTest();
    };
  }, [stopMicTest]);

  const handleAddVocabWord = () => {
    setVocabError("");
    const trimmed = newVocabWord.trim();
    if (!trimmed) {
      setVocabError("Үгээ бичнэ үү.");
      return;
    }
    if (trimmed.length < 2) {
      setVocabError("Дор хаяж 2 тэмдэгт оруулна уу.");
      return;
    }
    if (trimmed.length > 64) {
      setVocabError("Хэт урт байна (дээд тал нь 64 тэмдэгт).");
      return;
    }
    const currentVocab = settings.customVocabulary || [];
    if (currentVocab.some((w) => w.toLowerCase() === trimmed.toLowerCase())) {
      setVocabError(`"${trimmed}" аль хэдийн толь бичигт байна.`);
      return;
    }
    update("customVocabulary", [...currentVocab, trimmed]);
    setNewVocabWord("");
  };

  const handleRemoveVocabWord = (wordToRemove: string) => {
    const currentVocab = settings.customVocabulary || [];
    update("customVocabulary", currentVocab.filter((w) => w !== wordToRemove));
  };

  const handleAddSnippet = () => {
    const trig = newTrigger.trim().toLowerCase();
    const rep = newReplacement.trim();
    if (!trig || !rep) return;
    const current = { ...(settings.snippets || {}) };
    current[trig] = rep;
    update("snippets", current);
    setNewTrigger("");
    setNewReplacement("");
  };

  const handleRemoveSnippet = (trigger: string) => {
    const current = { ...(settings.snippets || {}) };
    delete current[trigger];
    update("snippets", current);
  };

  const Toggle = ({
    k,
    label,
    description,
  }: {
    k: keyof Settings;
    label: string;
    description?: string;
  }) => (
    <label className="toggle">
      <div>
        <span style={{ fontWeight: 500 }}>{label}</span>
        {description && (
          <small style={{ display: "block", color: "var(--muted)", fontSize: "11px", marginTop: "2px" }}>
            {description}
          </small>
        )}
      </div>
      <input
        type="checkbox"
        checked={Boolean(settings[k])}
        onChange={(e) => update(k, e.target.checked as never)}
      />
    </label>
  );

  return (
    <div className="settings-grid">
      {/* Desktop Mode / VOICE Capsule */}
      <section className="settings">
        <h2>VOICE Капсул & Шууд бичих (Desktop Flow)</h2>
        <p>Word, Chrome, Facebook, Telegram гэх мэт дурын цонхон дээр шууд ярьж бичих тохиргоо.</p>

        <div style={{ background: "var(--subtle)", padding: "14px", borderRadius: "14px", fontSize: "12px", lineHeight: 1.65, marginBottom: "14px", border: "1px solid var(--border)" }}>
          <div><b>1. Курсороо байрлуулах:</b> Бичих гэж буй програмынхаа (Word, Chrome, Telegram) текст бичих нүдэн дээр дарна.</div>
          <div style={{ marginTop: "4px" }}>
            <b>2. Ярьж эхлэх:</b> Гар дээрээ <kbd>F8</kbd> эсвэл <kbd>Ctrl</kbd> + <kbd>Alt</kbd> дарна (эсвэл баруун доод хөвөх <b>VOICE Капсул</b> дээр дарна).
          </div>
          <div style={{ marginTop: "4px" }}>
            <b>3. Шууд бичигдэх:</b> Ярьж дуусмагц таны курсор байрласан цонхонд текст автоматаар шууд бичигдэнэ!
          </div>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "14px" }}>
          <button type="button" onClick={toggleFlowBar} className="btn-primary">
            <FlowBarIcon width={16} height={16} />
            <span>
              {flowbarStatus.visible ? "Хөвөгч Капсул нуух" : "Хөвөгч Капсул харуулах"}
            </span>
          </button>

          <button type="button" onClick={triggerFlowBarRecording} className="btn-secondary">
            <MicIcon width={15} height={15} />
            <span>
              {flowbarStatus.status === "recording" ? "Бичлэг зогсоох" : "Шууд ярьж шалгах"}
            </span>
          </button>

          <button
            type="button"
            onClick={resetFlowBarPosition}
            className="btn-secondary"
            style={{ fontSize: "12px", padding: "8px 14px" }}
          >
            <span>📍 Капсул байрлал сэргээх</span>
          </button>
        </div>

        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}>
            Шууд ярих үндсэн товчлуур (Shortcut):
          </label>
          <select
            value={settings.desktopHotkey || "f8"}
            onChange={(e) => update("desktopHotkey", e.target.value)}
            style={{
              width: "100%",
              padding: "8px 12px",
              borderRadius: "10px",
              background: "var(--card)",
              color: "var(--foreground)",
              border: "1px solid var(--border)",
              fontSize: "13px",
            }}
          >
            <option value="f8">F8 (Санал болгох — Chrome Omnibox, Word, Notepad-д 100% найдвартай)</option>
            <option value="right_ctrl">Баруун Ctrl (Right Ctrl — нэг гараар дарахад хамгийн эвтэйхэн)</option>
            <option value="ctrl_alt">Ctrl + Alt (Хосолсон товчлуур)</option>
            <option value="ctrl_shift">Ctrl + Shift</option>
            <option value="alt_shift">Alt + Shift</option>
            <option value="ctrl_space">Ctrl + Space</option>
            <option value="f9">F9</option>
            <option value="f10">F10</option>
            <option value="f2">F2</option>
            <option value="f4">F4</option>
          </select>
          <small style={{ display: "block", color: "var(--muted)", fontSize: "11px", marginTop: "4px" }}>
            Санамж: F8 болон Ctrl+Alt товчлуурууд аль аль нь байнга идэвхтэй ажиллана.
          </small>
        </div>

        <div style={{ marginTop: "16px" }}>
          <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>
            🎨 Phantom Wave HUD Өнгөний Загвар (5 төрөл):
          </label>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
              gap: "8px",
            }}
          >
            {(
              [
                {
                  id: "crimson",
                  label: "Улаан Рубин",
                  grad: "linear-gradient(135deg, #ff1744, #ff6b8b)",
                  glow: "rgba(255, 23, 68, 0.45)",
                },
                {
                  id: "azure",
                  label: "Цэнхэр Неон",
                  grad: "linear-gradient(135deg, #00b4ff, #00e5ff)",
                  glow: "rgba(0, 180, 255, 0.45)",
                },
                {
                  id: "emerald",
                  label: "Ногоон Маргад",
                  grad: "linear-gradient(135deg, #10b981, #34d399)",
                  glow: "rgba(16, 185, 129, 0.45)",
                },
                {
                  id: "violet",
                  label: "Нил Ягаан",
                  grad: "linear-gradient(135deg, #9333ea, #e879f9)",
                  glow: "rgba(147, 51, 234, 0.45)",
                },
                {
                  id: "obsidian",
                  label: "Хар Мөнгөлөг",
                  grad: "linear-gradient(135deg, #1e293b, #e2e8f0)",
                  glow: "rgba(203, 213, 225, 0.4)",
                },
              ] as const
            ).map((th) => {
              const active = (settings.hudTheme || "crimson") === th.id;
              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => update("hudTheme", th.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "9px 11px",
                    borderRadius: "12px",
                    border: active ? "1.5px solid #ffffff" : "1px solid var(--border)",
                    background: active ? "rgba(255,255,255,0.08)" : "var(--card)",
                    boxShadow: active ? `0 0 14px ${th.glow}` : "none",
                    color: "var(--foreground)",
                    fontSize: "12px",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    transition: "all 0.18s ease",
                  }}
                >
                  <span
                    style={{
                      width: "16px",
                      height: "16px",
                      borderRadius: "50%",
                      background: th.grad,
                      boxShadow: `0 0 8px ${th.glow}`,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {th.label}
                  </span>
                </button>
              );
            })}
          </div>
          <small style={{ display: "block", color: "var(--muted)", fontSize: "11px", marginTop: "6px" }}>
            Сонгомогц дэлгэцийн Aurora долгион болон хүрээний туяа шууд солигдоно (апп дахин асаах шаардлагагүй).
          </small>
        </div>

        <div style={{ marginTop: "14px" }}>
          <Toggle
            k="autoInsertText"
            label="Auto-insert text (Шууд бичих)"
            description="Яриаг таньмагц идэвхтэй цонхонд автоматаар буулгах."
          />
          <Toggle
            k="soundCues"
            label="Дуут дохио (Audio Feedback)"
            description="Бичлэг эхлэх болон дуусахад тааламжтай дуут дохио өгөх."
          />
          <Toggle
            k="startWithWindows"
            label="Windows асахад автоматаар эхлэх"
            description="Компьютер асмагц VOICE Капсул цаанаа бэлэн ажиллаж эхэлнэ."
          />
        </div>
      </section>

      {/* Smart Writing & Voice Actions */}
      <section className="settings">
        <h2>Ухаалаг Текст & Дуут Командууд</h2>
        <p>Яриаг цэгцтэй найруулга бүхий мэргэжлийн бичвэр болгох ухаалаг шүүлтүүрүүд.</p>

        <Toggle
          k="voiceActions"
          label="Дуут тушаалууд (Voice-to-Action)"
          description="'Шинэ мөр', 'Цэг', 'Таслал', 'Хашилт', 'Асуултын тэмдэг' гэж хэлэхэд автоматаар тэмдэгт болгон буулгах."
        />
        <Toggle
          k="fillerWordCleaner"
          label="Сул үг автоматаар цэвэрлэх"
          description="Яриан дахь 'нөгөө', 'аан', 'тиймээ', 'ер нь бол', 'юу л даа' гэх мэт илүүц сул үгсийг арилгах."
        />
        <Toggle
          k="numberNormalization"
          label="Монгол тоог автоматаар цифр болгох"
          description="'хоёр мянга хорин зургаа' -> '2026', 'ерэн таван хувь' -> '95%' гэж шууд хөрвүүлэх."
        />
        <Toggle
          k="autoPunctuation"
          label="Өгүүлбэр, цэг тэмдэг автоматаар янзлах"
          description="Эхний үсгийг томруулж, өгүүлбэрийн төгсгөлд цэг/асуултын тэмдэг тавих."
        />
        <Toggle
          k="noiseGate"
          label="Арын чимээ шүүгч (Noise Gate)"
          description="Амьсгаа болон өрөөний арын сул шуугианыг таслах шүүлтүүр."
        />
        <Toggle
          k="autoCorrection"
          label="Зөв бичгийн дүрэм (Spellcheck)"
          description="Бичвэр бэлэн болмогц зөв бичгийн алдааг шалгаж санал болгох."
        />
        <Toggle
          k="techTermsNormalization"
          label="Технологийн нэрсийг латинаар үлдээх"
          description="'фэйсбүүк' ➔ 'Facebook', 'зуум' ➔ 'Zoom', 'пидиэф' ➔ 'PDF', 'гитхаб' ➔ 'GitHub' гэх мэт түгээмэл нэрсийг зөв латинаар буулгах."
        />
      </section>

      {/* Custom Voice Snippets */}
      <section className="settings">
        <h2>Дуут Товчлолууд & Хурдан Текст (Voice Snippets)</h2>
        <p>
          Түлхүүр үг хэлэхэд автоматаар таны тохируулсан урт бичвэр, имэйл, дансны дугаар болгон хувиргах ухаалаг товчлол.
        </p>

        <Toggle
          k="customSnippets"
          label="Дуут товчлолууд ашиглах"
          description="Яриа дунд тохируулсан үг сонсогдвол шууд бүтэн бичвэрээр нь орлуулна."
        />

        <div style={{ marginTop: "14px" }}>
          <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>
            Бүртгэлтэй дуут товчлолууд ({Object.keys(settings.snippets || {}).length}):
          </label>

          {Object.keys(settings.snippets || {}).length === 0 ? (
            <div style={{ fontSize: "12px", color: "var(--muted)", padding: "10px", background: "var(--subtle)", borderRadius: "8px", border: "1px dashed var(--border)" }}>
              Одоогоор бүртгэлтэй товчлол алга байна. Доорх талбараар шинээр нэмнэ үү.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {Object.entries(settings.snippets || {}).map(([trigger, replacement]) => (
                <div
                  key={trigger}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    background: "var(--subtle)",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    fontSize: "12px",
                  }}
                >
                  <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginRight: "10px" }}>
                    <span style={{ color: "var(--accent)", fontWeight: 600 }}>&ldquo;{trigger}&rdquo;</span>
                    <span style={{ margin: "0 8px", color: "var(--muted)" }}>➔</span>
                    <span style={{ fontFamily: "monospace", color: "var(--foreground)" }}>{replacement}</span>
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setNewTrigger(trigger);
                        setNewReplacement(replacement);
                      }}
                      className="btn-secondary"
                      style={{ padding: "4px 8px", fontSize: "11px" }}
                      title="Засах"
                    >
                      <EditIcon width={12} height={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveSnippet(trigger)}
                      className="btn-danger"
                      style={{ padding: "4px 8px", fontSize: "11px" }}
                      title="Устгах"
                    >
                      <TrashIcon width={12} height={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {Object.keys(settings.snippets || {}).length === 0 && (
            <div style={{ marginTop: "8px" }}>
              <button
                type="button"
                onClick={() => {
                  update("snippets", {
                    "миний имэйл": "tuvshoo@gmail.com",
                    "миний утас": "+976 99112233",
                    "данс": "2815108795",
                  });
                }}
                className="btn-secondary"
                style={{ fontSize: "11px", padding: "4px 10px" }}
              >
                Үндсэн 3 товчлолыг сэргээх (Имэйл, Утас, Данс)
              </button>
            </div>
          )}

          <div style={{ display: "flex", gap: "8px", marginTop: "12px", flexWrap: "wrap" }}>
            <input
              type="text"
              placeholder="Дуудах үг (жнь: миний данс)"
              value={newTrigger}
              onChange={(e) => setNewTrigger(e.target.value)}
              style={{
                flex: "1 1 140px",
                padding: "8px 10px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                background: "var(--card)",
                fontSize: "12px",
                color: "var(--foreground)",
              }}
            />
            <input
              type="text"
              placeholder="Орлох бичвэр (жнь: Хаан банк: 5000xxxxxx)"
              value={newReplacement}
              onChange={(e) => setNewReplacement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddSnippet();
                }
              }}
              style={{
                flex: "2 1 200px",
                padding: "8px 10px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                background: "var(--card)",
                fontSize: "12px",
                color: "var(--foreground)",
              }}
            />
            <button
              type="button"
              onClick={handleAddSnippet}
              className="btn-primary"
              style={{ fontSize: "12px", padding: "8px 16px" }}
            >
              + Нэмэх
            </button>
          </div>
          <small style={{ display: "block", color: "var(--muted)", fontSize: "11px", marginTop: "6px" }}>
            Жишээ: &ldquo;миний имэйл&rdquo; гэж хэлэхэд автоматаар таны и-мэйл хаяг бичигдэнэ.
          </small>
        </div>
      </section>

      {/* Stage 3: Mongolian Grammar & Custom Vocabulary */}
      <section className="settings">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <div>
            <h2>Монгол хэлний ухаалаг дүрэм & Хувийн толь бичиг</h2>
            <p>Хүний нэр, байгууллага, нэр томьёог бүртгэж, тасарсан нөхцөлийг зөв холбох систем.</p>
          </div>
          <span style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "12px", background: "rgba(16, 185, 129, 0.15)", color: "#10b981", fontWeight: 600 }}>
            ҮЕ 3 • Идэвхтэй
          </span>
        </div>

        <Toggle
          k="mongolianGrammar"
          label="Монгол хэлний ухаалаг дүрэм ба залгавар засвар (Morphology & Vowel Harmony)"
          description="Тасарсан нөхцөлийг зөв залгах (Улаанбаатар т -> Улаанбаатарт), эгшиг зохицуулах, 'дээр', 'дагуу', 'тухай' үгсийг зөв салгах."
        />

        <div style={{ marginTop: "16px", padding: "14px", background: "var(--subtle)", borderRadius: "12px", border: "1px solid var(--border)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span style={{ fontSize: "13px", fontWeight: 600 }}>
              Хувийн толь бичиг (Custom Vocabulary / Biasing):
            </span>
            <span style={{ fontSize: "11px", color: "var(--muted)" }}>
              {(settings.customVocabulary || []).length} үг бүртгэгдсэн • Whisper Prompt-д дамжуулна
            </span>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", margin: "10px 0" }}>
            {(settings.customVocabulary || []).map((word) => (
              <span
                key={word}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "4px 10px",
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: "20px",
                  fontSize: "12px",
                  color: "var(--foreground)",
                }}
              >
                <span>{word}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveVocabWord(word)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--muted)",
                    cursor: "pointer",
                    padding: "0 2px",
                    fontSize: "13px",
                    lineHeight: 1,
                  }}
                  title="Устгах"
                >
                  ×
                </button>
              </span>
            ))}
            {(settings.customVocabulary || []).length === 0 && (
              <span style={{ fontSize: "12px", color: "var(--muted)", fontStyle: "italic" }}>
                Одоогоор хувийн үг бүртгэгдээгүй байна.
              </span>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
            <input
              type="text"
              placeholder="Шинэ үг, нэр томьёо (жнь: Оюутолгой, ШУТИС, VoiceApp)"
              value={newVocabWord}
              onChange={(e) => {
                setNewVocabWord(e.target.value);
                if (vocabError) setVocabError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddVocabWord();
                }
              }}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                background: "var(--card)",
                fontSize: "12px",
                color: "var(--foreground)",
              }}
            />
            <button
              type="button"
              onClick={handleAddVocabWord}
              className="btn-primary"
              style={{ fontSize: "12px", padding: "8px 16px" }}
            >
              + Нэмэх
            </button>
          </div>
          {vocabError && (
            <div style={{ color: "#ef4444", fontSize: "11px", marginTop: "6px" }}>
              ⚠️ {vocabError}
            </div>
          )}
          <small style={{ display: "block", color: "var(--muted)", fontSize: "11px", marginTop: "6px" }}>
            Энд бүртгэгдсэн үгсийг Whisper орон нутгийн загвар (offline initial prompt) хамгийн түрүүнд оновчтой танина.
          </small>
        </div>
      </section>

      {/* STT Engine & Microphone */}
      <section className="settings">
        <h2>Яриа таних хөдөлгүүр & Микрофон</h2>
        <p>Ашиглах микрофон төхөөрөмж болон яриа таних хиймэл оюуны загвар.</p>

        <div style={{ marginBottom: "14px" }}>
          <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>
            Микрофон төхөөрөмж:
          </label>
          <select
            value={settings.selectedAudioDevice}
            onChange={(e) => update("selectedAudioDevice", e.target.value)}
            style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)", fontSize: "13px" }}
          >
            <option value="">Default Microphone (Анхдагч систем)</option>
            {audioDevices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Microphone (${d.deviceId.slice(0, 6)}...)`}
              </option>
            ))}
          </select>

          {/* Live Mic Volume VU-Meter */}
          <div style={{ marginTop: "10px", padding: "10px 12px", background: "var(--subtle)", borderRadius: "10px", border: "1px solid var(--border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600 }}>Дууны түвшин (Live Mic Meter):</span>
              <button
                type="button"
                onClick={startMicTest}
                className={isTestingMic ? "btn-danger" : "btn-secondary"}
                style={{ fontSize: "11px", padding: "4px 10px" }}
              >
                {isTestingMic ? "⏹️ Шалгалтыг зогсоох" : "🎤 Микрофон шалгах"}
              </button>
            </div>
            <div style={{ width: "100%", height: "10px", background: "var(--card)", borderRadius: "5px", overflow: "hidden", border: "1px solid var(--border)" }}>
              <div
                style={{
                  width: `${micVolume}%`,
                  height: "100%",
                  background: micVolume > 75 ? "#ef4444" : micVolume > 35 ? "#10b981" : "#3b82f6",
                  transition: "width 60ms linear",
                  borderRadius: "5px",
                }}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "var(--muted)", marginTop: "4px" }}>
              <span>{isTestingMic ? (micVolume > 8 ? "🟢 Дуу мэдрэгдэж байна" : "⚪ Чимээгүй...") : "Шалгах товч дээр дарна уу"}</span>
              <span>{micVolume}%</span>
            </div>
            {micTestError && (
              <div style={{ marginTop: "6px", fontSize: "11px", color: "#f87171" }}>{micTestError}</div>
            )}
          </div>
        </div>

        {/* Hardware & GPU Acceleration Status */}
        {hardwareInfo?.has_gpu ? (
          hardwareInfo.cuda_binary_available ? (
            <div
              style={{
                padding: "10px 14px",
                background: "rgba(16, 185, 129, 0.08)",
                border: "1px solid rgba(16, 185, 129, 0.3)",
                borderRadius: "10px",
                margin: "12px 0",
                display: "flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <span style={{ fontSize: "18px" }}>⚡</span>
              <div>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#10b981" }}>
                  RTX GPU Хурдасгуур: {hardwareInfo.gpu_name} (CUDA Идэвхтэй)
                </div>
                <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>
                  VRAM: {(hardwareInfo.vram_mb / 1024).toFixed(1)} GB • Драйвер: {hardwareInfo.driver_version} • CUDA: {hardwareInfo.cuda_version || "12.5"}
                </div>
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: "10px 14px",
                background: "rgba(245, 158, 11, 0.08)",
                border: "1px solid rgba(245, 158, 11, 0.3)",
                borderRadius: "10px",
                margin: "12px 0",
                display: "flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <span style={{ fontSize: "18px" }}>⚠️</span>
              <div>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#f59e0b" }}>
                  {hardwareInfo.gpu_name} илэрсэн • Одоогоор CPU AVX2 горим идэвхтэй
                </div>
                <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "2px" }}>
                  whisper.cpp-ийн CUDA бинар (ggml-cuda.dll) суулгаагүй тул бодит тооцоолол 6-thread CPU AVX2-оор хийгдэж байна.
                </div>
              </div>
            </div>
          )
        ) : (
          <div
            style={{
              padding: "8px 12px",
              background: "var(--subtle)",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              margin: "12px 0",
              fontSize: "11px",
              color: "var(--muted)",
            }}
          >
            💻 CPU тооцооллын горим (AVX2 / Dynamic GGML Backend)
          </div>
        )}

        <Toggle
          k="useGpu"
          label={
            hardwareInfo?.cuda_binary_available
              ? "RTX GPU (CUDA / cuBLAS) хурдасгуур ашиглах"
              : "RTX GPU (CUDA) хурдасгуур (Бинар байхгүй тул CPU горимд шилжсэн)"
          }
          description={
            hardwareInfo?.cuda_binary_available
              ? "NVIDIA GPU ашиглан 0.1-0.2с latency, 0% CPU ачаалалтай тооцоолох."
              : "NVIDIA RTX 3050 Ti байгаа ч whisper.cpp-д ggml-cuda.dll байхгүй тул CPU ашиглана."
          }
        />

        <div style={{ marginTop: "10px", marginBottom: "14px" }}>
          <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>
            CPU тооцооллын утас (CPU Threads):
          </label>
          <select
            value={settings.cpuThreads || 6}
            onChange={(e) => update("cpuThreads", Number(e.target.value))}
            style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)", fontSize: "12px" }}
          >
            <option value={2}>2 Threads (Хэмнэлттэй)</option>
            <option value={4}>4 Threads (Стандарт)</option>
            <option value={6}>6 Threads (Санал болгох - Ryzen 7 5800H)</option>
            <option value={8}>8 Threads (Бүрэн хүч)</option>
            <option value={12}>12 Threads</option>
            <option value={16}>16 Threads</option>
          </select>
        </div>

        <div className="option-list">
          {sttEngines.map((x) => (
            <label className="radio" key={x.value}>
              <input
                type="radio"
                name="stt_engine"
                checked={settings.sttEngine === x.value}
                onChange={() => update("sttEngine", x.value)}
              />
              <span>
                <b>{x.label}</b>
                <small>{x.description}</small>
              </span>
            </label>
          ))}
        </div>

        {settings.sttEngine === "whisper" && (
          <div style={{ marginTop: "14px", padding: "12px", background: "var(--subtle)", borderRadius: "10px", border: "1px solid var(--border)" }}>
            <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>
              Faster-Whisper AI загварын хэмжээ:
            </label>
            <select
              value={settings.whisperModel || "small"}
              onChange={(e) => update("whisperModel", e.target.value)}
              style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)" }}
            >
              <option value="tiny">Tiny (39M • 75MB - Хамгийн хурдан, суусан)</option>
              <option value="base">Base (74M • 142MB - Хөнгөн оффлайн)</option>
              <option value="small-q5_0">Small Quantized (244M q5_0 • 175MB - Санал болгох RTX)</option>
              <option value="small">Small (244M • 466MB - Тэнцвэртэй)</option>
              <option value="medium">Medium (769M • 1.5GB - Өндөр чанар)</option>
              <option value="large-v3-turbo">Large-v3 Turbo (809M • 1.6GB - Дэвшилтэт)</option>
            </select>
            <small style={{ display: "block", color: "var(--muted)", fontSize: "11px", marginTop: "4px" }}>
              Интернетгүй үед оффлайн ажиллана.
            </small>
          </div>
        )}

        {settings.sttEngine === "chimege" && (
          <div style={{ marginTop: "14px", padding: "12px", background: "var(--subtle)", borderRadius: "10px", border: "1px solid var(--border)" }}>
            <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>
              Chimege API Token:
            </label>
            <input
              type="password"
              placeholder="Chimege API токен оруулна уу"
              value={settings.chimegeToken || ""}
              onChange={(e) => update("chimegeToken", e.target.value)}
              style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)" }}
            />
          </div>
        )}
      </section>

      {/* VoiceStudio AI & Voice Cloning */}
      <section className="settings">
        <h2>VoiceStudio AI & Дуу Хоолой Хувилах</h2>
        <p>
          Хүний дууны өнгө төрх, формант (F₁–F₄), тембрийг шинжлэн хувилах болон Broadcast DSP эффектүүдээр уншуулах студи.
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", margin: "14px 0 16px" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981", boxShadow: "0 0 8px #10b981", display: "inline-block" }} />
          <span style={{ fontSize: "13px", fontWeight: 600 }}>
            Voice Cloning + Broadcast DSP • 100% Үнэгүй, Хязгааргүй
          </span>
        </div>

        <Link href="/tts" className="btn-primary" style={{ fontSize: "13px", textDecoration: "none" }}>
          <VolumeIcon width={15} height={15} />
          <span>VoiceStudio руу орох →</span>
        </Link>
      </section>

      {/* Auto Lyrics & Subtitle Studio */}
      <section className="settings">
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
          <div
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "8px",
              background: "linear-gradient(135deg, #a855f7 0%, #ec4899 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 14px rgba(168, 85, 247, 0.4)",
            }}
          >
            <MusicIcon width={18} height={18} style={{ color: "#ffffff" }} />
          </div>
          <div>
            <h2 style={{ margin: 0 }}>Auto Lyrics & Хадмал Студи (LRC / SRT)</h2>
            <small style={{ color: "var(--muted)" }}>
              MP3 / WAV / M4A дуу, бичлэгнээс хугацаатай хадмал, дууны үг гаргах
            </small>
          </div>
        </div>
        <p style={{ marginTop: "10px" }}>
          Дууны файл эсвэл ярианы бичлэг оруулаад Whisper хиймэл оюунаар секундчилсэн цагийн тэмдэглэгээтэй (Timestamp) дууны үг, видеоны хадмал бичвэр автоматаар бэлтгэнэ.
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "14px 0 16px", flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", background: "var(--subtle)", padding: "4px 10px", borderRadius: "6px", border: "1px solid var(--border)" }}>
            🎵 MP3, WAV, M4A дэмжинэ
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", background: "var(--subtle)", padding: "4px 10px", borderRadius: "6px", border: "1px solid var(--border)" }}>
            ⏱ LRC & SRT шууд татах
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", background: "var(--subtle)", padding: "4px 10px", borderRadius: "6px", border: "1px solid var(--border)" }}>
            ✨ Аудиотой синхрон тодролт
          </span>
        </div>

        <Link
          href="/lyrics"
          className="btn-primary"
          style={{
            fontSize: "13px",
            textDecoration: "none",
            background: "linear-gradient(135deg, #9333ea 0%, #c026d3 100%)",
            borderColor: "rgba(168, 85, 247, 0.4)",
          }}
        >
          <MusicIcon width={15} height={15} />
          <span>Auto Lyrics Студи нээх (Дуу оруулах) →</span>
        </Link>
      </section>

      {/* Appearance & System */}
      <section className="settings">
        <h2>Харагдац & Систем</h2>
        <p>Өнгөний горим болон програмын хадгалалт, гарах үйлдлүүд.</p>
        <div className="themes" style={{ marginBottom: "14px" }}>
          {themes.map((x) => (
            <button
              key={x.value}
              className={settings.theme === x.value ? "selected" : ""}
              onClick={() => update("theme", x.value)}
            >
              {x.label}
            </button>
          ))}
        </div>

        <Toggle
          k="saveTranscripts"
          label="Ярианы түүхийг автоматаар хадгалах"
          description="Бүх хөрвүүлсэн текстийг Түүх (History) хэсэгт хадгалах."
        />
        <Toggle
          k="offlineOnly"
          label="🔒 100% Офлайн ба Нууцлалын горим (Offline-Only Mode)"
          description="Гадагш интернэт рүү дуу хоолой, текст илгээхгүйгээр зөвхөн компьютер дээрх Local Whisper ба Offline SAPI5+DSP хөдөлгүүр ашиглах."
        />
        <Toggle
          k="allowCloudStt"
          label="🌐 Үүлэн STT нөөц хөдөлгүүр зөвшөөрөх (Cloud STT Fallback Opt-in)"
          description="Орон нутгийн Whisper загвар таниагүй үед Google/Chimege үүлэн танилтыг нөөцөөр ашиглах зөвшөөрөл."
        />

        <div style={{ display: "flex", gap: "10px", marginTop: "16px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={checkingUpdate}
            onClick={async () => {
              setCheckingUpdate(true);
              setUpdateStatusMsg("");
              try {
                const res = await fetch("/api/update/check");
                const d = await res.json();
                if (d?.has_update) {
                  setUpdateStatusMsg(`✨ Шинэ хувилбар гарсан байна: v${d.latest_version} (Одоогийн: v${d.current_version})`);
                } else {
                  setUpdateStatusMsg(`✓ Хамгийн сүүлийн хувилбар ажиллаж байна (v${d?.current_version || "1.4.3"})`);
                }
              } catch {
                setUpdateStatusMsg("Шинэчлэл шалгахад интернет эсвэл серверийн алдаа гарлаа.");
              } finally {
                setCheckingUpdate(false);
              }
            }}
            style={{ fontSize: "12px", padding: "8px 14px" }}
          >
            <span>{checkingUpdate ? "Шалгаж байна..." : "🔄 Шинэ хувилбар шалгах"}</span>
          </button>

          <button
            className="btn-danger"
            onClick={() => {
              if (confirm("Бүх хадгалсан түүхийг устгахдаа итгэлтэй байна уу?")) {
                HistoryStore.clear();
                setHistoryClearedMsg("✓ Түүх амжилттай цэвэрлэгдлээ.");
                setTimeout(() => setHistoryClearedMsg(""), 3000);
              }
            }}
          >
            <TrashIcon width={15} height={15} />
            <span>Түүхийг бүрэн цэвэрлэх</span>
          </button>

          <button
            type="button"
            onClick={quitVoiceApp}
            className="btn-secondary"
            style={{ fontSize: "12px", padding: "8px 14px", color: "#ef4444", borderColor: "rgba(239, 68, 68, 0.4)" }}
          >
            <span>🛑 VOICE-оос бүрэн гарах</span>
          </button>
        </div>

        {(updateStatusMsg || historyClearedMsg) && (
          <div
            style={{
              marginTop: "10px",
              padding: "8px 12px",
              borderRadius: "8px",
              fontSize: "12px",
              background: "rgba(99, 102, 241, 0.12)",
              border: "1px solid rgba(99, 102, 241, 0.28)",
              color: "#c7d2fe",
            }}
          >
            {updateStatusMsg || historyClearedMsg}
          </div>
        )}


      </section>
    </div>
  );
}
