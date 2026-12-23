"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { HistoryStore } from "@/lib/history-store";
import type { HudTheme, Language, TranscriptionRecord } from "@/lib/types";

interface DayPoint {
  date: string;
  label: string;
  seconds: number;
  words: number;
  count: number;
}

interface UsageStats {
  today: { seconds: number; words: number; count: number };
  last30: { seconds: number; words: number; count: number };
  total: { seconds: number; words: number; count: number };
  series: DayPoint[];
}

const AURORA_THEME_META: Record<
  HudTheme,
  { name: string; primary: string; secondary: string; glow: string; softBg: string }
> = {
  crimson: {
    name: "Улаан Рубин",
    primary: "#ff1744",
    secondary: "#ff6b8b",
    glow: "rgba(255, 23, 68, 0.42)",
    softBg: "rgba(255, 23, 68, 0.10)",
  },
  azure: {
    name: "Цэнхэр Неон",
    primary: "#00b4ff",
    secondary: "#38bdf8",
    glow: "rgba(0, 180, 255, 0.42)",
    softBg: "rgba(0, 180, 255, 0.10)",
  },
  emerald: {
    name: "Ногоон Маргад",
    primary: "#10b981",
    secondary: "#34d399",
    glow: "rgba(16, 185, 129, 0.40)",
    softBg: "rgba(16, 185, 129, 0.10)",
  },
  violet: {
    name: "Нил Ягаан",
    primary: "#9333ea",
    secondary: "#e879f9",
    glow: "rgba(147, 51, 234, 0.42)",
    softBg: "rgba(147, 51, 234, 0.10)",
  },
  obsidian: {
    name: "Хар Мөнгөлөг",
    primary: "#94a3b8",
    secondary: "#e2e8f0",
    glow: "rgba(148, 163, 184, 0.35)",
    softBg: "rgba(148, 163, 184, 0.12)",
  },
};

function formatDurationMn(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  if (s < 60) return `${s} сек`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem > 0 ? `${m} мин ${rem}с` : `${m} мин`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${h} цаг ${rm}м` : `${h} цаг`;
}

function getGreetingMn(): string {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "Өглөөний мэнд";
  if (h >= 12 && h < 18) return "Өдрийн мэнд";
  return "Оройн мэнд";
}

function formatHotkeyShort(hk: string): string {
  switch (hk) {
    case "right_ctrl":
      return "Баруун Ctrl";
    case "ctrl_alt":
      return "Ctrl + Alt";
    case "ctrl_shift":
      return "Ctrl + Shift";
    case "alt_shift":
      return "Alt + Shift";
    case "ctrl_space":
      return "Ctrl + Space";
    case "f9":
      return "F9";
    case "f10":
      return "F10";
    case "f2":
      return "F2";
    case "f4":
      return "F4";
    default:
      return "F8";
  }
}

function buildFallbackSeries(): DayPoint[] {
  const arr: DayPoint[] = [];
  const today = new Date();
  for (let offset = 89; offset >= 0; offset--) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const iso = d.toISOString().slice(0, 10);
    const label = `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
    arr.push({ date: iso, label, seconds: 0, words: 0, count: 0 });
  }
  return arr;
}

export function HomeDashboard({
  hotkey,
  hudTheme = "crimson",
  onChangeHudTheme,
  onOpenFileMode,
  onOpenMicMode,
  onLoadTranscript,
}: {
  hotkey: string;
  hudTheme?: HudTheme;
  onChangeHudTheme: (theme: HudTheme) => void;
  onOpenFileMode: () => void;
  onOpenMicMode: () => void;
  onLoadTranscript: (text: string) => void;
}) {
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const [hoveredBar, setHoveredBar] = useState<DayPoint | null>(null);
  const [recentRecords, setRecentRecords] = useState<TranscriptionRecord[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [stats, setStats] = useState<UsageStats>(() => ({
    today: { seconds: 0, words: 0, count: 0 },
    last30: { seconds: 0, words: 0, count: 0 },
    total: { seconds: 0, words: 0, count: 0 },
    series: buildFallbackSeries(),
  }));

  useEffect(() => {
    let active = true;
    const refreshRecent = () => {
      if (!active) return;
      setRecentRecords(HistoryStore.getAll().slice(0, 4));
    };
    const loadStats = async () => {
      refreshRecent();
      try {
        const res = await fetch("/api/stats");
        if (res.ok && active) {
          const data: UsageStats = await res.json();
          if (data && Array.isArray(data.series)) {
            setStats(data);
            return;
          }
        }
      } catch {}
    };
    loadStats();
    const timer = setInterval(loadStats, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const pal = AURORA_THEME_META[hudTheme] || AURORA_THEME_META.crimson;
  const visibleSeries = stats.series.slice(-rangeDays);
  const maxSeconds = Math.max(1, ...visibleSeries.map((d) => d.seconds));
  const hkShort = formatHotkeyShort(hotkey);

  const heroStyle = {
    ["--aurora-p" as string]: pal.primary,
    ["--aurora-s" as string]: pal.secondary,
    ["--aurora-glow" as string]: pal.glow,
    ["--aurora-soft" as string]: pal.softBg,
  } as React.CSSProperties;

  return (
    <div className="v-home" style={heroStyle}>
      {/* SIGNATURE VOICE AURORA COMMAND HERO */}
      <section className="v-hero">
        <div className="v-hero-aurora" aria-hidden="true">
          <svg viewBox="0 0 900 220" preserveAspectRatio="none">
            <defs>
              <linearGradient id="vWaveGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={pal.primary} stopOpacity="0" />
                <stop offset="30%" stopColor={pal.primary} stopOpacity="0.65" />
                <stop offset="65%" stopColor={pal.secondary} stopOpacity="0.8" />
                <stop offset="100%" stopColor={pal.primary} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="vWaveGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={pal.secondary} stopOpacity="0" />
                <stop offset="50%" stopColor={pal.secondary} stopOpacity="0.55" />
                <stop offset="100%" stopColor={pal.primary} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0,165 C180,105 320,205 520,135 C690,78 780,160 900,125 L900,220 L0,220 Z"
              fill="url(#vWaveGrad1)"
              opacity="0.28"
            />
            <path
              d="M0,180 C210,130 390,195 590,125 C730,80 820,145 900,140"
              fill="none"
              stroke="url(#vWaveGrad1)"
              strokeWidth="2.5"
            />
            <path
              d="M0,192 C190,155 360,130 560,168 C720,198 815,120 900,155"
              fill="none"
              stroke="url(#vWaveGrad2)"
              strokeWidth="1.8"
            />
          </svg>
        </div>

        <div className="v-hero-top">
          <div className="v-hero-badge">
            <span className="v-pulse-dot" />
            <span>VOICE AURORA STUDIO • {pal.name.toUpperCase()}</span>
          </div>

          {/* Live 5-Color Phantom HUD Swatch Strip right on Home */}
          <div className="v-swatch-strip" title="Дэлгэцийн Phantom Wave HUD өнгө шууд солих">
            <span className="v-swatch-label">Туяаны өнгө:</span>
            {(Object.keys(AURORA_THEME_META) as HudTheme[]).map((id) => {
              const m = AURORA_THEME_META[id];
              const isAct = hudTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-label={m.name}
                  title={m.name}
                  className={isAct ? "v-swatch active" : "v-swatch"}
                  style={{
                    background: `linear-gradient(135deg, ${m.primary}, ${m.secondary})`,
                    boxShadow: isAct ? `0 0 12px ${m.glow}` : "none",
                  }}
                  onClick={() => onChangeHudTheme(id)}
                />
              );
            })}
          </div>
        </div>

        <div className="v-hero-body">
          <div className="v-hero-copy">
            <h1>{getGreetingMn()}.</h1>
            <p>
              {stats.today.count > 0
                ? `Өнөөдөр ${stats.today.count} удаа ярьж, ${stats.today.words} үг (${formatDurationMn(stats.today.seconds)}) бичсэн байна.`
                : `Дурын програм дээр ${hkShort} дарахад дэлгэцийн доод ирмэгээр Phantom Aurora долгион асч шууд бичнэ.`}
            </p>
            <div className="v-hero-actions">
              <button type="button" className="v-cta-primary" onClick={onOpenMicMode}>
                <span>🎙️</span>
                <span>Студид ярьж эхлэх</span>
              </button>
              <button type="button" className="v-cta-ghost" onClick={onOpenFileMode}>
                <span>🎵</span>
                <span>Файлаас текст болгох</span>
              </button>
              <Link href="/settings" className="v-hotkey-chip">
                <span>Товч:</span>
                <kbd>{hkShort}</kbd>
              </Link>
            </div>
          </div>

          {/* Inline Glass Metric Pills */}
          <div className="v-hero-metrics">
            <div className="v-metric-pill">
              <span>Өнөөдөр</span>
              <strong>{formatDurationMn(stats.today.seconds)}</strong>
              <small>{stats.today.words} үг · {stats.today.count} удаа</small>
            </div>
            <div className="v-metric-pill">
              <span>30 хоног</span>
              <strong>{formatDurationMn(stats.last30.seconds)}</strong>
              <small>{stats.last30.words} үг · {stats.last30.count} удаа</small>
            </div>
            <div className="v-metric-pill">
              <span>Нийт</span>
              <strong>{formatDurationMn(stats.total.seconds)}</strong>
              <small>{stats.total.words} үг · {stats.total.count} удаа</small>
            </div>
          </div>
        </div>
      </section>

      {/* ORIGINAL 3-PILLAR VOICE STUDIO DOCK */}
      <section className="v-pillars">
        <button type="button" className="v-pillar" onClick={onOpenFileMode}>
          <div className="v-pillar-icon" style={{ background: pal.softBg, color: pal.primary }}>
            🎵
          </div>
          <div className="v-pillar-text">
            <div className="v-pillar-title">
              <strong>Файлаас текст</strong>
              <span className="v-tag">200 MB</span>
            </div>
            <p>Хурал, лекц, подкаст MP3/MP4 бичлэгээ шууд монгол текст болгох</p>
          </div>
        </button>

        <Link href="/tts" className="v-pillar">
          <div className="v-pillar-icon" style={{ background: "rgba(139, 92, 246, 0.14)", color: "#a78bfa" }}>
            🔊
          </div>
          <div className="v-pillar-text">
            <div className="v-pillar-title">
              <strong>VoiceStudio AI</strong>
              <span className="v-tag">Халх TTS</span>
            </div>
            <p>Байгалийн монгол хоолойгоор уншуулах, өөрийн дуу хоолой хувилах</p>
          </div>
        </Link>

        <Link href="/lyrics" className="v-pillar">
          <div className="v-pillar-icon" style={{ background: "rgba(236, 72, 153, 0.14)", color: "#f472b6" }}>
            🎬
          </div>
          <div className="v-pillar-text">
            <div className="v-pillar-title">
              <strong>Auto Lyrics & Караоке</strong>
              <span className="v-tag">MP4 / SRT</span>
            </div>
            <p>Дуу, видеоноос автоматаар синхрон хадмал болон караоке клип гаргах</p>
          </div>
        </Link>
      </section>

      {/* ASYMMETRIC 2-COLUMN SPLIT: AURORA ACTIVITY CHART + LIVE RECENT TRANSCRIPTS */}
      <section className="v-split">
        <div className="activity-card v-chart-panel">
          <div className="activity-head">
            <div>
              <strong>Ярианы идэвх</strong>
              <span>
                {hoveredBar
                  ? `${hoveredBar.date}: ${formatDurationMn(hoveredBar.seconds)} · ${hoveredBar.words} үг`
                  : "Өдөр бүр текст болсон ярианы урт"}
              </span>
            </div>
            <div className="range-pills">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={rangeDays === d ? "range-pill active" : "range-pill"}
                  onClick={() => setRangeDays(d)}
                >
                  {d} хоног
                </button>
              ))}
            </div>
          </div>

          <div className="activity-bars" onMouseLeave={() => setHoveredBar(null)}>
            {visibleSeries.map((pt) => {
              const hasData = pt.seconds > 0;
              const pct = hasData ? Math.max(14, Math.round((pt.seconds / maxSeconds) * 100)) : 100;
              return (
                <div
                  key={pt.date}
                  className="activity-bar-col"
                  onMouseEnter={() => setHoveredBar(pt)}
                  title={`${pt.date}: ${formatDurationMn(pt.seconds)} (${pt.words} үг)`}
                >
                  <div
                    className={hasData ? "activity-bar filled" : "activity-bar empty"}
                    style={{
                      height: hasData ? `${pct}%` : "100%",
                      background: hasData
                        ? `linear-gradient(180deg, ${pal.secondary}, ${pal.primary})`
                        : undefined,
                    }}
                  />
                </div>
              );
            })}
          </div>

          <div className="activity-foot">
            <span>{visibleSeries[0]?.label || ""}</span>
            <span>Өнөөдөр</span>
          </div>
        </div>

        <div className="v-recent-card">
          <div className="v-recent-head">
            <strong>Сүүлийн бичвэрүүд</strong>
            <Link href="/history" className="v-link-all">Бүгд →</Link>
          </div>

          {recentRecords.length === 0 ? (
            <div className="v-recent-empty">
              <span>✨</span>
              <p>Таны хамгийн сүүлд ярьсан бичвэрүүд энд шууд харагдана.</p>
              <button type="button" className="btn-secondary" style={{ fontSize: "12px", padding: "6px 12px" }} onClick={onOpenMicMode}>
                Анхны яриагаа эхлүүлэх
              </button>
            </div>
          ) : (
            <div className="v-recent-list">
              {recentRecords.map((rec) => (
                <div key={rec.id} className="v-recent-item">
                  <button
                    type="button"
                    className="v-recent-text"
                    onClick={() => onLoadTranscript(rec.text)}
                    title="Студид нээж засах"
                  >
                    <span>{rec.text}</span>
                    <small>{rec.wordCount} үг • {rec.language.toUpperCase()}</small>
                  </button>
                  <button
                    type="button"
                    className="v-copy-mini"
                    onClick={() => {
                      navigator.clipboard?.writeText(rec.text);
                      setCopiedId(rec.id);
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                    title="Хуулах"
                  >
                    {copiedId === rec.id ? "✓" : "📋"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export function FileToTextView({
  defaultLanguage,
  onUseInWorkspace,
}: {
  defaultLanguage: Language;
  onUseInWorkspace: (text: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [lang, setLang] = useState<Language>(defaultLanguage || "auto");
  const [loading, setLoading] = useState(false);
  const [resultText, setResultText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFilePick = (picked: File | null) => {
    if (!picked) return;
    setFile(picked);
    setErrorMsg("");
  };

  const handleTranscribe = async () => {
    if (!file || loading) return;
    setLoading(true);
    setErrorMsg("");
    setResultText("");
    try {
      const fd = new FormData();
      fd.append("audio", file);
      fd.append("language", lang);
      const res = await fetch("/api/transcribe", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Файл хөрвүүлэхэд алдаа гарлаа.");
      }
      if (data.text) {
        setResultText(data.text);
        try {
          HistoryStore.add({
            text: data.text,
            language: lang,
            engine: data.engine || "file-stt",
            durationSeconds: Math.max(1, Math.round(file.size / 32000)),
            wordCount: data.text.trim().split(/\s+/).length,
            charCount: data.text.length,
          });
        } catch {}
      } else {
        setErrorMsg(data.error || "Аудио файлаас яриа танигдсангүй.");
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Сүлжээний алдаа гарлаа.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="file-stt-wrap">
      <div className="file-stt-head">
        <div>
          <h2>Файлаас текст болгох</h2>
          <p>MP3, WAV, M4A, MP4, OGG, WEBM бичлэгээ чирж оруулаад монгол/англи/япон текст болгоно (200 MB хүртэл).</p>
        </div>
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as Language)}
          className="file-lang-select"
        >
          <option value="auto">🌐 Автомат (MN • EN • JP)</option>
          <option value="mn">🇲🇳 Монгол</option>
          <option value="en">🇺🇸 Англи</option>
          <option value="ja">🇯🇵 Япон</option>
        </select>
      </div>

      <div
        className={`file-dropzone ${dragOver ? "drag-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handleFilePick(f);
        }}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,video/*,.mp3,.wav,.m4a,.mp4,.ogg,.webm,.flac"
          style={{ display: "none" }}
          onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
        />
        <div className="file-drop-icon">🎵</div>
        {file ? (
          <>
            <strong>{file.name}</strong>
            <span>{(file.size / (1024 * 1024)).toFixed(2)} MB • Өөр файл сонгох бол энд дарна уу</span>
          </>
        ) : (
          <>
            <strong>Аудио эсвэл видео файлаа энд чирж тавь</strong>
            <span>эсвэл дарж компьютерээсээ сонгоно уу (MP3, WAV, M4A, MP4)</span>
          </>
        )}
      </div>

      <div style={{ display: "flex", gap: "10px", marginTop: "14px", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn-primary"
          disabled={!file || loading}
          onClick={handleTranscribe}
        >
          {loading ? "⏳ Хөрвүүлж байна..." : "✨ Текст болгож хөрвүүлэх"}
        </button>
        {resultText && (
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                navigator.clipboard?.writeText(resultText);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? "✓ Хуулагдлаа" : "📋 Хуулах"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onUseInWorkspace(resultText)}
            >
              🎙️ Студид нээж AI-аар засах / товчлох
            </button>
          </>
        )}
      </div>

      {errorMsg && <div className="file-stt-error">{errorMsg}</div>}

      {resultText && (
        <div className="file-stt-result">
          <div className="file-stt-result-head">
            <span>✓ Хөрвүүлсэн текст</span>
            <small>{resultText.trim().split(/\s+/).length} үг • {resultText.length} тэмдэгт</small>
          </div>
          <textarea
            value={resultText}
            onChange={(e) => setResultText(e.target.value)}
            rows={8}
          />
        </div>
      )}
    </div>
  );
}
