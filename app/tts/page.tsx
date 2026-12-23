"use client";

import { useState, useRef, useEffect } from "react";
import {
  VolumeIcon,
  PlayIcon,
  SparklesIcon,
  CheckIcon,
  WavesIcon,
  MicIcon,
  TrashIcon,
} from "@/components/Icons";
import { AudioRecorder } from "@/lib/audio-recorder";

interface GeneratedAudio {
  id: string;
  text: string;
  voiceName: string;
  presetLabel: string;
  audioUrl: string;
  timestamp: number;
}

export interface ClonedVoice {
  id: string;
  name: string;
  gender: "female" | "male";
  baseVoice: string;
  pitch: number;
  speed: number;
  f0?: number;
  formant_centroid?: number;
  duration?: number;
  refText?: string;
  sampleUrl?: string;
  description: string;
  tag: string;
  createdAt: number;
}

const VOICESTUDIO_PRESETS = [
  { id: "broadcast", label: "Broadcast", icon: "📻", desc: "Радио/Подкаст жигд стандарт" },
  { id: "podcast", label: "Podcast", icon: "🎙️", desc: "Ойрын микрофон, гүн баргил" },
  { id: "warm", label: "Warm", icon: "☀️", desc: "Дулаан, зөөлөн нам давтамж" },
  { id: "bright", label: "Bright", icon: "✨", desc: "Тод цэвэр, өндөр нягтралтай" },
  { id: "cinematic", label: "Cinematic", icon: "🎬", desc: "Студийн орон зайн цуурайтай" },
  { id: "raw", label: "Raw", icon: "🔇", desc: "Нэмэлт эффектгүй" },
];

const DEFAULT_VOICES = [
  {
    id: "mn-MN-YesuiNeural",
    name: "Есүй",
    gender: "female" as const,
    category: "mn",
    icon: "👩",
    defaultPreset: "broadcast",
    description: "Уян зөөлөн, байгалийн тод өнгө аяс (Эмэгтэй)",
    tag: "Үндсэн • Эмэгтэй",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-YesuiNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "mn-MN-BataaNeural",
    name: "Батаа",
    gender: "male" as const,
    category: "mn",
    icon: "👨",
    defaultPreset: "broadcast",
    description: "Тод цэвэр, өөртөө итгэлтэй, баргил (Эрэгтэй)",
    tag: "Үндсэн • Эрэгтэй",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-BataaNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "mn-studio-narrator",
    name: "Тэмүүлэн",
    gender: "male" as const,
    category: "mn",
    icon: "🎬",
    defaultPreset: "cinematic",
    description: "Гүн баргил, кино тайлбар болон аудио номд зориулсан өгүүлэгч",
    tag: "Студи • Өгүүлэгч",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-BataaNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "mn-studio-news",
    name: "Ану",
    gender: "female" as const,
    category: "mn",
    icon: "📺",
    defaultPreset: "bright",
    description: "Телевиз, мэдээний студийн тод цэвэр, хурц хэмнэлтэй хөтлөгч",
    tag: "Студи • Мэдээ",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-YesuiNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "mn-studio-podcast",
    name: "Ананд",
    gender: "male" as const,
    category: "mn",
    icon: "🎙️",
    defaultPreset: "podcast",
    description: "Ойрын микрофоны дулаан, энгийн чөлөөт ярианы подкаст хоолой",
    tag: "Студи • Подкаст",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-BataaNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "mn-studio-maral",
    name: "Марал",
    gender: "female" as const,
    category: "mn",
    icon: "🌸",
    defaultPreset: "warm",
    description: "Тайвшруулах, зөөлөн дулаан, уран зохиол ба бясалгалын хоолой",
    tag: "Студи • Уянгалаг",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-YesuiNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "mn-studio-elder",
    name: "Тулга",
    gender: "male" as const,
    category: "mn",
    icon: "🦁",
    defaultPreset: "warm",
    description: "Намбалаг, цээжний гүн резонанстай, жинтэй эрэгтэй хоолой",
    tag: "Студи • Гүн баргил",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-BataaNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "mn-studio-kid",
    name: "Мишээл",
    gender: "female" as const,
    category: "mn",
    icon: "🌟",
    defaultPreset: "bright",
    description: "Үлгэр, хүүхдийн контентод зориулсан цовоо сэргэлэн хоолой",
    tag: "Студи • Хүүхэд",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "mn-MN-YesuiNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "en-US-AvaMultilingualNeural",
    name: "Ava (Multilingual)",
    gender: "female" as const,
    category: "intl",
    icon: "🌐",
    defaultPreset: "broadcast",
    description: "Англи болон олон улсын холимог текстийг унших студийн эмэгтэй хоолой",
    tag: "Олон хэл • Эмэгтэй",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "en-US-AvaMultilingualNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "en-US-AndrewMultilingualNeural",
    name: "Andrew (Multilingual)",
    gender: "male" as const,
    category: "intl",
    icon: "🌍",
    defaultPreset: "podcast",
    description: "Англи болон олон улсын холимог текстийг унших гүн эрэгтэй хоолой",
    tag: "Олон хэл • Эрэгтэй",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "en-US-AndrewMultilingualNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "ja-JP-NanamiNeural",
    name: "Nanami • 七海",
    gender: "female" as const,
    category: "intl",
    icon: "🇯🇵",
    defaultPreset: "broadcast",
    description: "Япон хэлний байгалийн, маш тод цэвэр эмэгтэй хоолой (Japanese)",
    tag: "Япон • Эмэгтэй",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "ja-JP-NanamiNeural",
    sampleUrl: "",
    refText: "",
  },
  {
    id: "ja-JP-KeitaNeural",
    name: "Keita • 圭太",
    gender: "male" as const,
    category: "intl",
    icon: "🗾",
    defaultPreset: "broadcast",
    description: "Япон хэлний тод, итгэлтэй эрэгтэй хоолой (Japanese)",
    tag: "Япон • Эрэгтэй",
    pitch: 1.0,
    speed: 1.0,
    baseVoice: "ja-JP-KeitaNeural",
    sampleUrl: "",
    refText: "",
  },
];

export default function TTSPage() {
  const [activeTab, setActiveTab] = useState<"standard" | "clone" | "separate">("standard");
  const [showAdvancedAudio, setShowAdvancedAudio] = useState(false);
  const [voiceFilter, setVoiceFilter] = useState<"all" | "mn" | "intl" | "cloned">("all");

  // Synthesis State
  const [text, setText] = useState(
    "Сайн байна уу? Монгол хэлний хиймэл оюуны дуу хоолойн студид тавтай морилно уу."
  );
  const [selectedVoiceId, setSelectedVoiceId] = useState("mn-MN-YesuiNeural");
  const [selectedPreset, setSelectedPreset] = useState("broadcast");
  const [timbreStrength, setTimbreStrength] = useState(0.95);
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [loading, setLoading] = useState(false);
  const [currentAudioUrl, setCurrentAudioUrl] = useState<string | null>(null);
  const [history, setHistory] = useState<GeneratedAudio[]>([]);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [checkingServer, setCheckingServer] = useState(false);
  const [ttsError, setTtsError] = useState("");

  // Voice Cloning State (VoiceStudio)
  const [clonedVoices, setClonedVoices] = useState<ClonedVoice[]>([]);
  const [localOnnxVoices, setLocalOnnxVoices] = useState<Array<{ id: string; name: string; tag: string; description: string; size_mb: number; gender: "female" | "male" }>>([]);
  const [onnxName, setOnnxName] = useState("Миний монгол хоолой");
  const [onnxFile, setOnnxFile] = useState<File | null>(null);
  const [onnxConfigFile, setOnnxConfigFile] = useState<File | null>(null);
  const [uploadingOnnx, setUploadingOnnx] = useState(false);
  const [onnxStatusMsg, setOnnxStatusMsg] = useState("");
  const [cloneName, setCloneName] = useState("Миний хоолой");
  const [isRecordingSample, setIsRecordingSample] = useState(false);
  const [sampleBlob, setSampleBlob] = useState<Blob | null>(null);
  const [sampleAudioUrl, setSampleAudioUrl] = useState<string | null>(null);
  const [isCloning, setIsCloning] = useState(false);
  const [cloneError, setCloneError] = useState("");
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [consentGiven, setConsentGiven] = useState(true);
  const [refTranscript, setRefTranscript] = useState("");

  // Vocal / Instrumental Separation State
  const [sepAudioFile, setSepAudioFile] = useState<File | null>(null);
  const [sepAudioPreviewUrl, setSepAudioPreviewUrl] = useState<string | null>(null);
  const [isSeparating, setIsSeparating] = useState(false);
  const [sepError, setSepError] = useState("");
  const [vocalsUrl, setVocalsUrl] = useState<string | null>(null);
  const [instrumentalUrl, setInstrumentalUrl] = useState<string | null>(null);
  const [sepJobId, setSepJobId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewSampleRef = useRef<HTMLAudioElement | null>(null);
  const sampleRecorderRef = useRef<AudioRecorder | null>(null);
  const sampleTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Load saved cloned voices from server + localStorage
  useEffect(() => {
    const loadClones = async () => {
      let localList: ClonedVoice[] = [];
      try {
        const saved = localStorage.getItem("voice_clones");
        if (saved) localList = JSON.parse(saved);
      } catch {}

      const mergedMap = new Map<string, ClonedVoice>();
      let serverResponded = false;

      try {
        const resProfiles = await fetch("/api/voice-profiles");
        if (resProfiles.ok) {
          serverResponded = true;
          const data = await resProfiles.json();
          const profiles: ClonedVoice[] = data?.profiles || [];
          for (const item of profiles) {
            if (item && item.id) mergedMap.set(item.id, item);
          }
        }
      } catch {}

      try {
        const res = await fetch("/api/tts/clone");
        if (res.ok) {
          serverResponded = true;
          const serverList: ClonedVoice[] = await res.json();
          if (Array.isArray(serverList)) {
            for (const item of serverList) {
              if (item && item.id) mergedMap.set(item.id, item);
            }
          }
        }
      } catch {}

      // Only fall back to cached localStorage profiles when backend is offline/unreachable
      if (!serverResponded) {
        for (const item of localList) {
          if (item && item.id && !mergedMap.has(item.id)) {
            mergedMap.set(item.id, item);
          }
        }
      }

      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
      );
      setClonedVoices(merged);
      try {
        localStorage.setItem("voice_clones", JSON.stringify(merged));
      } catch {}
    };
    loadClones();
    fetch("/api/tts/local-models")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.models)) setLocalOnnxVoices(d.models);
      })
      .catch(() => {});
  }, []);

  const handleUploadOnnxVoice = async () => {
    if (!onnxFile || !onnxConfigFile || uploadingOnnx) return;
    setUploadingOnnx(true);
    setOnnxStatusMsg("");
    try {
      const fd = new FormData();
      fd.append("onnx_file", onnxFile);
      fd.append("config_file", onnxConfigFile);
      fd.append("name", onnxName.trim() || "Миний монгол хоолой");
      const res = await fetch("/api/tts/local-models", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "ONNX загвар оруулахад алдаа гарлаа.");
      if (data.model) {
        setLocalOnnxVoices((prev) => [data.model, ...prev.filter((m) => m.id !== data.model.id)]);
        setSelectedVoiceId(data.model.id);
        setOnnxFile(null);
        setOnnxConfigFile(null);
        setOnnxStatusMsg(`✅ "${data.model.name}" амжилттай нэмэгдлээ! Одоо "Текст уншуулах" таб дээр сонгоод шууд уншуулаарай.`);
      }
    } catch (e: unknown) {
      setOnnxStatusMsg(`⚠️ ${e instanceof Error ? e.message : "Алдаа гарлаа."}`);
    } finally {
      setUploadingOnnx(false);
    }
  };

  const handleDeleteOnnxVoice = async (id: string) => {
    if (!confirm("Энэ оффлайн ONNX хоолойн загварыг устгах уу?")) return;
    try {
      await fetch(`/api/tts/local-models/${encodeURIComponent(id)}`, { method: "DELETE" });
      setLocalOnnxVoices((prev) => prev.filter((m) => m.id !== id));
      if (selectedVoiceId === id) setSelectedVoiceId("mn-MN-YesuiNeural");
    } catch {}
  };

  const saveClonedVoices = (voices: ClonedVoice[]) => {
    setClonedVoices(voices);
    try {
      localStorage.setItem("voice_clones", JSON.stringify(voices));
    } catch {}
  };

  // Check local TTS server status
  const checkServerStatus = async () => {
    setCheckingServer(true);
    try {
      const res = await fetch("/api/tts");
      if (res.ok) {
        const data = await res.json();
        setServerOnline(!!data.online);
      } else {
        setServerOnline(false);
      }
    } catch {
      setServerOnline(false);
    } finally {
      setCheckingServer(false);
    }
  };

  useEffect(() => {
    checkServerStatus();
    const interval = setInterval(checkServerStatus, 8000);
    return () => clearInterval(interval);
  }, []);

  const allVoices = [
    ...localOnnxVoices.map((m) => ({
      id: m.id,
      name: m.name,
      gender: m.gender || ("female" as const),
      category: "cloned" as const,
      icon: "🧠",
      description: `${m.description} (${m.size_mb} MB)`,
      tag: m.tag || "Оффлайн ONNX",
      refText: undefined as string | undefined,
      sampleUrl: undefined as string | undefined,
    })),
    ...DEFAULT_VOICES,
    ...clonedVoices.map((c) => ({
      id: c.id,
      name: c.name,
      gender: c.gender,
      category: "cloned" as const,
      description: c.description || "Хувилсан хоолой",
      tag: "Хувилсан (Voice Clone)",
      pitch: c.pitch || 1.0,
      speed: c.speed || 1.0,
      baseVoice: c.baseVoice || (c.gender === "female" ? "mn-MN-YesuiNeural" : "mn-MN-BataaNeural"),
      sampleUrl: c.sampleUrl || `/api/voice-profiles/${c.id}/audio`,
      refText: c.refText || "",
    })),
  ];

  const selectedVoice =
    allVoices.find((v) => v.id === selectedVoiceId) || allVoices[0];

  const isSelectedCloned =
    selectedVoice.id.startsWith("cloned_") || selectedVoice.id.startsWith("voice_");

  const handleSynthesize = async () => {
    if (!text.trim()) {
      setTtsError("Яриулах текстээ оруулна уу.");
      return;
    }
    setTtsError("");
    setLoading(true);

    try {
      // IMPORTANT: Send selectedVoice.id (e.g. "cloned_xxxx") so tts_server.py applies Cepstral Vocal Tract Timbre Transfer!
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text.trim(),
          voice: selectedVoice.id,
          speed,
          pitch,
          preset: selectedPreset,
          timbreStrength,
        }),
      });

      if (!res.ok) {
        throw new Error("Дуу үүсгэхэд алдаа гарлаа.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      setCurrentAudioUrl(url);

      const presetObj =
        VOICESTUDIO_PRESETS.find((p) => p.id === selectedPreset) ||
        VOICESTUDIO_PRESETS[0];

      const newEntry: GeneratedAudio = {
        id: "tts_" + Date.now(),
        text: text.trim(),
        voiceName: selectedVoice.name,
        presetLabel: `${presetObj.icon} ${presetObj.label}`,
        audioUrl: url,
        timestamp: Date.now(),
      };
      setHistory((prev) => [newEntry, ...prev.slice(0, 15)]);

      setTimeout(() => {
        if (audioRef.current) {
          audioRef.current.load();
          audioRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err: unknown) {
      console.warn("TTS error:", err);
      setTtsError(err instanceof Error ? err.message : "Дуу үүсгэхэд алдаа гарлаа. Сервер холбогдсон эсэхийг шалгана уу.");
    } finally {
      setLoading(false);
    }
  };

  const previewVoiceSample = async (vId: string, vName: string) => {
    try {
      const sampleTxt = `Сайн байна уу? Намайг ${vName} гэдэг. Таны бичвэрийг уншихад бэлэн байна.`;
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sampleTxt,
          voice: vId,
          speed: 1.0,
          pitch: 1.0,
          preset: selectedPreset,
          timbreStrength,
        }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (!previewSampleRef.current) {
        previewSampleRef.current = new Audio();
      }
      previewSampleRef.current.src = url;
      previewSampleRef.current.play().catch(() => {});
    } catch {}
  };

  const playReferenceSample = (sampleUrl: string) => {
    if (!sampleUrl) return;
    if (!previewSampleRef.current) {
      previewSampleRef.current = new Audio();
    }
    previewSampleRef.current.src = sampleUrl;
    previewSampleRef.current.play().catch(() => {});
  };

  // Recording Sample for Voice Cloning
  const startRecordingSample = async () => {
    setCloneError("");
    setSampleBlob(null);
    setSampleAudioUrl(null);
    setRecordSeconds(0);

    try {
      const recorder = new AudioRecorder({
        autoStop: false,
      });
      sampleRecorderRef.current = recorder;
      await recorder.start();
      setIsRecordingSample(true);

      sampleTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setCloneError("Микрофон ажиллуулахад алдаа гарлаа. Зөвшөөрөл шалгана уу.");
    }
  };

  const stopRecordingSample = async () => {
    if (!sampleRecorderRef.current) return;
    setIsRecordingSample(false);
    if (sampleTimerRef.current) clearInterval(sampleTimerRef.current);

    try {
      const blob = await sampleRecorderRef.current.stop();
      sampleRecorderRef.current = null;
      setSampleBlob(blob);
      setSampleAudioUrl(URL.createObjectURL(blob));
    } catch {
      setCloneError("Бичлэг хадгалахад алдаа гарлаа.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSampleBlob(file);
    setSampleAudioUrl(URL.createObjectURL(file));
  };

  // Perform Voice Cloning via /api/tts/clone
  const handleCloneSubmit = async () => {
    if (!sampleBlob) {
      setCloneError("Эхлээд дууны бичлэг хийх эсвэл аудио файл оруулна уу.");
      return;
    }
    if (!cloneName.trim()) {
      setCloneError("Хоолойн нэрээ оруулна уу.");
      return;
    }
    if (!consentGiven) {
      setCloneError("Хувийн дуу хоолой ашиглах зөвшөөрөл (Consent)-ийг заавал олгоно уу.");
      return;
    }

    setIsCloning(true);
    setCloneError("");

    try {
      const formData = new FormData();
      formData.append("audio", sampleBlob, "sample.wav");
      formData.append("name", cloneName.trim());

      formData.append("consent", "true");
      if (refTranscript.trim()) {
        formData.append("transcript", refTranscript.trim());
      }
      const res = await fetch("/api/voice-profiles", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || data.error || "Хоолой хувилах хүсэлт амжилтгүй боллоо.");
      }

      const resData = await res.json();
      const clonedProfile: ClonedVoice = resData.profile || resData;
      const updated = [clonedProfile, ...clonedVoices];
      saveClonedVoices(updated);

      setSelectedVoiceId(clonedProfile.id);
      setActiveTab("standard");
      setCloneName("Миний хоолой");
      setConsentGiven(true);
      setRefTranscript("");
      setSampleBlob(null);
      setSampleAudioUrl(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Хоолой шинжлэхэд алдаа гарлаа.";
      setCloneError(msg);
    } finally {
      setIsCloning(false);
    }
  };

  const handleDeleteClonedVoice = async (id: string) => {
    const updated = clonedVoices.filter((v) => v.id !== id);
    saveClonedVoices(updated);
    if (selectedVoiceId === id) {
      setSelectedVoiceId("mn-MN-YesuiNeural");
    }
    try {
      await fetch(`/api/voice-profiles/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch {}
    try {
      await fetch(`/api/tts/clone?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch {}
  };

  const handleSeparateAudio = async () => {
    if (!sepAudioFile) {
      setSepError("Эхлээд дууны файл (MP3 эсвэл WAV) оруулна уу.");
      return;
    }
    setIsSeparating(true);
    setSepError("");
    setVocalsUrl(null);
    setInstrumentalUrl(null);

    try {
      const fd = new FormData();
      fd.append("audio", sepAudioFile);
      fd.append("vocal_strength", "1.3");

      const res = await fetch("/api/audio/separate", {
        method: "POST",
        body: fd,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Аудио салгахад алдаа гарлаа.");
      }

      const data = await res.json();
      setVocalsUrl(data.vocals_url);
      setInstrumentalUrl(data.instrumental_url);
      setSepJobId(data.job_id);
    } catch (err: any) {
      setSepError(err.message || "Аудио салгахад алдаа гарлаа.");
    } finally {
      setIsSeparating(false);
    }
  };

  const samplePhrases = [
    "Сайн байна уу? Монгол хэлний дуу хоолойн системд тавтай морилно уу.",
    "Өнөөдрийн цаг агаар Улаанбаатар хотод тогтуун, тааламжтай байна.",
    "Хиймэл оюуны тусламжтайгаар өөрийн хоолойг хувилан хүссэн бичвэрээ уншуулаарай.",
    "Нэг хоёр гурав дөрөв тав зургаа долоо найм ес арав.",
  ];

  return (
    <section className="page">
      <small>VOICESTUDIO AI</small>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "16px",
        }}
      >
        <div>
          <h1 style={{ margin: "6px 0 10px" }}>Дуу Хоолойн Студи</h1>
          <p style={{ maxWidth: "620px" }}>
            Монгол байгалийн хоолойгоор текст уншуулах болон өөрийн дуу хоолойг хувилж хадгалах студи.
          </p>
        </div>

        {/* Server status badge */}
        <div
          onClick={checkServerStatus}
          title="Дарж дахин шалгах"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "7px 14px",
            borderRadius: "999px",
            background: serverOnline
              ? "rgba(16, 185, 129, 0.12)"
              : "rgba(245, 158, 11, 0.12)",
            border: `1px solid ${
              serverOnline ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)"
            }`,
            cursor: "pointer",
            transition: "all 0.2s ease",
          }}
        >
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: serverOnline ? "#10b981" : "#f59e0b",
              boxShadow: serverOnline ? "0 0 8px #10b981" : "0 0 8px #f59e0b",
              display: "inline-block",
            }}
          />
          <span
            style={{
              fontSize: "12px",
              fontWeight: 600,
              color: serverOnline ? "#10b981" : "#d97706",
            }}
          >
            {checkingServer
              ? "Шалгаж байна..."
              : serverOnline
              ? "Студи бэлэн"
              : "Сервер холбогдоогүй"}
          </span>
        </div>
      </div>

      {/* Clean Segmented Tabs */}
      <div className="st-tabs" style={{ marginTop: "20px", marginBottom: "18px" }} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "standard"}
          onClick={() => setActiveTab("standard")}
          className={activeTab === "standard" ? "st-tab active" : "st-tab"}
        >
          <VolumeIcon width={15} height={15} />
          <span>Текст уншуулах ({allVoices.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "clone"}
          onClick={() => setActiveTab("clone")}
          className={activeTab === "clone" ? "st-tab active" : "st-tab"}
        >
          <SparklesIcon width={15} height={15} />
          <span>Хоолой хувилах ({clonedVoices.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "separate"}
          onClick={() => setActiveTab("separate")}
          className={activeTab === "separate" ? "st-tab active" : "st-tab"}
        >
          <WavesIcon width={15} height={15} />
          <span>Дуу салгагч</span>
        </button>
      </div>

      {/* TAB 1: CLEAN 2-COLUMN VOICE SYNTHESIS STUDIO */}
      {activeTab === "standard" && (
        <div className="tts-layout">
          <div className="tts-studio-grid">
            {/* LEFT: MAIN SCRIPT & PLAYER STAGE (Zero scrolling needed!) */}
            <div className="st-card tts-composer">
              {/* Active Voice Strip */}
              <div className="tts-active-voice">
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                  <div
                    className="tts-avatar"
                    style={{
                      background: isSelectedCloned
                        ? "linear-gradient(135deg, #8b5cf6, #d946ef)"
                        : selectedVoice.gender === "female"
                        ? "linear-gradient(135deg, #f43f5e, #ec4899)"
                        : "linear-gradient(135deg, #3b82f6, #6366f1)",
                    }}
                  >
                    {isSelectedCloned ? "✨" : ("icon" in selectedVoice ? (selectedVoice as { icon?: string }).icon : undefined) || (selectedVoice.gender === "female" ? "👩" : "👨")}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: "15px" }}>{selectedVoice.name}</div>
                    <div style={{ fontSize: "12px", color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {selectedVoice.tag} • {speed}x хурд
                    </div>
                  </div>
                </div>
                <span style={{ fontSize: "12px", color: "var(--muted)", whiteSpace: "nowrap" }}>
                  {text.length} тэмдэгт • ~{Math.max(1, Math.ceil(text.length / 15))} сек
                </span>
              </div>

              <textarea
                className="tts-textarea"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Уншуулах монгол бичвэрээ энд бичнэ үү..."
              />

              {/* Quick Sample Pills */}
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center", marginTop: "10px" }}>
                <span style={{ fontSize: "11.5px", color: "var(--muted)" }}>Жишээ:</span>
                {samplePhrases.map((phrase, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="suggestion-pill"
                    style={{ fontSize: "11.5px", padding: "4px 10px" }}
                    onClick={() => setText(phrase)}
                  >
                    {phrase.slice(0, 28)}...
                  </button>
                ))}
              </div>

              {/* Primary CTA + Advanced Audio Drawer Toggle */}
              <div className="tts-action-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleSynthesize}
                  disabled={loading || !text.trim()}
                  style={{ padding: "11px 22px", fontSize: "14px", borderRadius: "12px" }}
                >
                  <VolumeIcon width={18} height={18} />
                  <span>{loading ? "Дуу үүсгэж байна..." : `Яриулах (${selectedVoice.name})`}</span>
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: "12px", padding: "9px 13px" }}
                  onClick={() => setShowAdvancedAudio((v) => !v)}
                >
                  <span>🎚️ {showAdvancedAudio ? "Тохиргоо хураах" : "Эффект & Хурд"}</span>
                </button>
              </div>

              {ttsError && <div className="st-err" style={{ marginTop: "10px" }}>⚠️ {ttsError}</div>}

              {/* Collapsible Advanced DSP & Speed/Pitch Controls */}
              {showAdvancedAudio && (
                <div className="tts-adv-panel">
                  <div style={{ marginBottom: "14px" }}>
                    <div style={{ fontSize: "12px", fontWeight: 600, marginBottom: "8px", color: "var(--muted)" }}>
                      Аудио мастеринг эффект:
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {VOICESTUDIO_PRESETS.map((p) => {
                        const active = selectedPreset === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedPreset(p.id)}
                            className="btn-secondary"
                            style={{
                              padding: "5px 11px",
                              borderRadius: "9px",
                              fontSize: "11.5px",
                              borderColor: active ? "var(--accent)" : undefined,
                              background: active ? "rgba(99, 102, 241, 0.14)" : undefined,
                              fontWeight: active ? 700 : 500,
                            }}
                            title={p.desc}
                          >
                            <span>{p.icon}</span>
                            <span>{p.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="tts-sliders">
                    <div>
                      <div className="tts-slider-head">
                        <span>Ярианы хурд</span>
                        <b>{speed}x</b>
                      </div>
                      <input type="range" min="0.6" max="1.4" step="0.05" value={speed} onChange={(e) => setSpeed(parseFloat(e.target.value))} style={{ width: "100%" }} />
                    </div>
                    <div>
                      <div className="tts-slider-head">
                        <span>Өнгө аяс (Pitch)</span>
                        <b>{pitch}x</b>
                      </div>
                      <input type="range" min="0.75" max="1.25" step="0.05" value={pitch} onChange={(e) => setPitch(parseFloat(e.target.value))} style={{ width: "100%" }} />
                    </div>
                    {isSelectedCloned && (
                      <div>
                        <div className="tts-slider-head">
                          <span>Тембр ижилсэлт</span>
                          <b>{Math.round(timbreStrength * 100)}%</b>
                        </div>
                        <input type="range" min="0.3" max="1.0" step="0.05" value={timbreStrength} onChange={(e) => setTimbreStrength(parseFloat(e.target.value))} style={{ width: "100%" }} />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Inline Audio Player */}
              {currentAudioUrl && (
                <div className="tts-player-bar">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", gap: "10px" }}>
                    <span style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      ✓ {selectedVoice.name} • Бэлэн боллоо
                    </span>
                    <a
                      href={currentAudioUrl}
                      download={`${selectedVoice.name}-speech.wav`}
                      className="btn-secondary"
                      style={{ textDecoration: "none", fontSize: "11.5px", padding: "5px 10px" }}
                    >
                      ⬇️ WAV татах
                    </a>
                  </div>
                  <audio ref={audioRef} controls autoPlay src={currentAudioUrl} style={{ width: "100%", height: "38px" }} />
                </div>
              )}
            </div>

            {/* RIGHT: COMPACT SCROLLABLE VOICE PICKER */}
            <aside className="st-card tts-voice-rail">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", gap: "8px" }}>
                <strong style={{ fontSize: "14px" }}>Хоолой сонгох</strong>
                <button
                  type="button"
                  onClick={() => setActiveTab("clone")}
                  className="btn-secondary"
                  style={{ fontSize: "11px", padding: "5px 10px" }}
                >
                  + Хувилах
                </button>
              </div>

              <div className="tts-filter-row">
                {[
                  { id: "all", label: `Бүгд (${allVoices.length})` },
                  { id: "mn", label: "🇲🇳 Монгол" },
                  { id: "intl", label: "🌐 Бусад" },
                  { id: "cloned", label: `✨ Миний (${clonedVoices.length + localOnnxVoices.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVoiceFilter(tab.id as "all" | "mn" | "intl" | "cloned")}
                    className={voiceFilter === tab.id ? "tts-filter-pill active" : "tts-filter-pill"}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="tts-voice-list">
                {allVoices
                  .filter((v) => {
                    const isCloned = v.id.startsWith("cloned_") || v.id.startsWith("voice_") || v.id.startsWith("piper_");
                    const cat = "category" in v ? (v as { category?: string }).category : "cloned";
                    if (voiceFilter === "cloned") return isCloned;
                    if (voiceFilter === "mn") return !isCloned && cat === "mn";
                    if (voiceFilter === "intl") return !isCloned && cat === "intl";
                    return true;
                  })
                  .map((voice) => {
                    const isSelected = selectedVoiceId === voice.id;
                    const isFemale = voice.gender === "female";
                    const isPiper = voice.id.startsWith("piper_");
                    const isCloned = voice.id.startsWith("cloned_") || voice.id.startsWith("voice_") || isPiper;
                    const customIcon = "icon" in voice ? (voice as { icon?: string }).icon : undefined;
                    const defPreset = "defaultPreset" in voice ? (voice as { defaultPreset?: string }).defaultPreset : undefined;
                    return (
                      <div
                        key={voice.id}
                        onClick={() => {
                          setSelectedVoiceId(voice.id);
                          if (defPreset) setSelectedPreset(defPreset);
                        }}
                        className={isSelected ? "tts-voice-row selected" : "tts-voice-row"}
                      >
                        <div
                          className="tts-avatar sm"
                          style={{
                            background: isCloned
                              ? "linear-gradient(135deg, #8b5cf6, #d946ef)"
                              : isFemale
                              ? "linear-gradient(135deg, #f43f5e, #ec4899)"
                              : "linear-gradient(135deg, #3b82f6, #6366f1)",
                          }}
                        >
                          {isCloned ? "✨" : customIcon || (isFemale ? "👩" : "👨")}
                        </div>
                        <div className="tts-voice-info">
                          <b>{voice.name}</b>
                          <small>{voice.tag}</small>
                        </div>
                        <div className="tts-voice-btns">
                          <button
                            type="button"
                            className="v-copy-mini"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isPiper) {
                                previewVoiceSample(voice.id, voice.name);
                              } else if (isCloned) {
                                playReferenceSample(voice.sampleUrl || `/api/voice-profiles/${voice.id}/audio`);
                              } else {
                                previewVoiceSample(voice.id, voice.name);
                              }
                            }}
                            title="Хоолой сонсох"
                          >
                            ▶
                          </button>
                          {isCloned && (
                            <button
                              type="button"
                              className="v-copy-mini"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isPiper) {
                                  handleDeleteOnnxVoice(voice.id);
                                } else {
                                  handleDeleteClonedVoice(voice.id);
                                }
                              }}
                              title="Устгах"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </aside>
          </div>

          {/* Recent Generated Audios */}
          {history.length > 0 && (
            <div className="st-card">
              <strong style={{ display: "block", fontSize: "14px", marginBottom: "12px" }}>
                Саяхан үүсгэсэн дуунууд ({history.length})
              </strong>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {history.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px 12px",
                      background: "var(--subtle)",
                      borderRadius: "12px",
                      border: "1px solid var(--border)",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ flex: 1, minWidth: "200px" }}>
                      <div style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--accent)" }}>
                        {item.voiceName} • {item.presetLabel}
                      </div>
                      <div style={{ fontSize: "12.5px", marginTop: "2px" }}>{item.text}</div>
                    </div>
                    <audio controls src={item.audioUrl} style={{ height: "34px" }} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VOICE CLONING STUDIO */}
      {/* TAB 3: VOCAL / INSTRUMENTAL SEPARATION */}
      {activeTab === "separate" && (
        <div className="settings" style={{ marginTop: "20px" }}>
          <h2 style={{ fontSize: "18px", marginBottom: "8px", display: "flex", alignItems: "center", gap: "8px" }}>
            <WavesIcon width={20} height={20} style={{ color: "var(--accent)" }} />
            <span>✂️ Дуу салгагч (AI Vocal & Instrumental Separation)</span>
          </h2>
          <p style={{ marginBottom: "20px", fontSize: "14px", color: "var(--muted)" }}>
            Дурын дуу хөгжмийг 100% орон нутгийн (local-first) STFT Spectral Pan болон Mid-Side фазын задлагчаар <b>Хоолой (Vocals)</b> болон <b>Ая (Instrumental)</b> болгон 2 тусдаа зам руу салгана.
          </p>

          <div style={{ display: "grid", gap: "20px", maxWidth: "720px" }}>
            <div
              style={{
                padding: "24px",
                borderRadius: "16px",
                border: "2px dashed var(--border-focus)",
                background: "var(--subtle)",
                textAlign: "center",
              }}
            >
              <label style={{ cursor: "pointer", display: "inline-block" }}>
                <div style={{ fontSize: "36px", marginBottom: "10px" }}>🎵</div>
                <div style={{ fontWeight: 600, fontSize: "15px", marginBottom: "6px" }}>
                  {sepAudioFile ? sepAudioFile.name : "Дуу эсвэл видео файл сонгох (MP3, WAV, M4A, MP4, FLAC)"}
                </div>
                <div style={{ fontSize: "12px", color: "var(--muted)", marginBottom: "16px" }}>
                  Дээд тал нь 2 GB. Аудио таны төхөөрөмж дээр локал боловсруулагдана.
                </div>
                <span className="btn-secondary" style={{ display: "inline-block" }}>
                  Файл сонгох
                </span>
                <input
                  type="file"
                  accept="audio/*,video/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setSepAudioFile(f);
                      setSepAudioPreviewUrl(URL.createObjectURL(f));
                      setVocalsUrl(null);
                      setInstrumentalUrl(null);
                      setSepError("");
                    }
                  }}
                  style={{ display: "none" }}
                />
              </label>

              {sepAudioPreviewUrl && (
                <div style={{ marginTop: "16px", textAlign: "left" }}>
                  <div style={{ fontSize: "12px", color: "var(--muted)", marginBottom: "4px" }}>Эх аудиог сонсох:</div>
                  <audio controls src={sepAudioPreviewUrl} style={{ width: "100%", height: "36px" }} />
                </div>
              )}
            </div>

            {sepError && (
              <div className="error" style={{ marginTop: 0 }}>
                {sepError}
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={handleSeparateAudio}
                disabled={isSeparating || !sepAudioFile}
                className="btn-primary"
                style={{ padding: "12px 24px", fontSize: "14px" }}
              >
                <WavesIcon width={16} height={16} />
                <span>{isSeparating ? "Дууг салгаж байна (STFT Spectral Separation)..." : "Дууг салгах (Vocal / Instrumental)"}</span>
              </button>
            </div>

            {/* Separation Results */}
            {(vocalsUrl || instrumentalUrl) && (
              <div style={{ display: "grid", gap: "16px", marginTop: "12px" }}>
                <div
                  style={{
                    padding: "18px",
                    borderRadius: "14px",
                    background: "rgba(16, 185, 129, 0.08)",
                    border: "1px solid rgba(16, 185, 129, 0.3)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <div style={{ fontWeight: 600, color: "#10b981", display: "flex", alignItems: "center", gap: "6px" }}>
                      <span>🎤</span>
                      <span>Тусгаарласан хоолой (Isolated Vocals):</span>
                    </div>
                    {vocalsUrl && (
                      <a href={vocalsUrl} download="vocals.wav" className="btn-secondary" style={{ fontSize: "12px", padding: "4px 10px" }}>
                        Татах (.WAV)
                      </a>
                    )}
                  </div>
                  {vocalsUrl && <audio controls src={vocalsUrl} style={{ width: "100%", height: "36px" }} />}
                </div>

                <div
                  style={{
                    padding: "18px",
                    borderRadius: "14px",
                    background: "rgba(99, 102, 241, 0.08)",
                    border: "1px solid rgba(99, 102, 241, 0.3)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <div style={{ fontWeight: 600, color: "var(--accent)", display: "flex", alignItems: "center", gap: "6px" }}>
                      <span>🎹</span>
                      <span>Хөгжмийн ая (Accompaniment / Instrumental):</span>
                    </div>
                    {instrumentalUrl && (
                      <a href={instrumentalUrl} download="instrumental.wav" className="btn-secondary" style={{ fontSize: "12px", padding: "4px 10px" }}>
                        Татах (.WAV)
                      </a>
                    )}
                  </div>
                  {instrumentalUrl && <audio controls src={instrumentalUrl} style={{ width: "100%", height: "36px" }} />}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "clone" && (
        <div className="st-stack" style={{ marginTop: "20px" }}>
          {/* Kaggle / Local Trained Piper ONNX Voice Importer */}
          <div className="st-card">
            <div className="st-card-head">
              <div>
                <h2>🧠 Өөрийн сургасан Монгол хоолой (.onnx) оруулах</h2>
                <p>Kaggle дээр сургасан <code>my_mn_voice.onnx</code> болон <code>my_mn_voice.onnx.json</code> файлаа энд оруулмагц 100% оффлайн, 0.1 сек хурдтай уншина.</p>
              </div>
              <span className="v-tag">{localOnnxVoices.length} загвар суусан</span>
            </div>

            <div className="st-inline-form" style={{ marginBottom: "12px" }}>
              <input
                type="text"
                className="st-input"
                placeholder="Хоолойн нэр (жнь: Миний монгол хоолой)"
                value={onnxName}
                onChange={(e) => setOnnxName(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px", marginBottom: "12px" }}>
              <label className="st-subbox" style={{ marginTop: 0, cursor: "pointer" }}>
                <span style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>1. Загварын файл (.onnx)</span>
                <small style={{ color: "var(--muted)" }}>{onnxFile ? `✓ ${onnxFile.name}` : "my_mn_voice.onnx сонгох..."}</small>
                <input type="file" accept=".onnx" style={{ display: "none" }} onChange={(e) => setOnnxFile(e.target.files?.[0] || null)} />
              </label>

              <label className="st-subbox" style={{ marginTop: 0, cursor: "pointer" }}>
                <span style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>2. Тохиргооны файл (.onnx.json)</span>
                <small style={{ color: "var(--muted)" }}>{onnxConfigFile ? `✓ ${onnxConfigFile.name}` : "my_mn_voice.onnx.json сонгох..."}</small>
                <input type="file" accept=".json" style={{ display: "none" }} onChange={(e) => setOnnxConfigFile(e.target.files?.[0] || null)} />
              </label>
            </div>

            <button
              type="button"
              className="btn-primary"
              disabled={!onnxFile || !onnxConfigFile || uploadingOnnx}
              onClick={handleUploadOnnxVoice}
              style={{ fontSize: "13px", padding: "9px 18px" }}
            >
              {uploadingOnnx ? "⏳ Оруулж байна..." : "🧠 Оффлайн хоолой нэмэх"}
            </button>

            {onnxStatusMsg && <div className="st-notice">{onnxStatusMsg}</div>}
          </div>

        <div className="settings">
          <h2 style={{ fontSize: "18px", marginBottom: "8px" }}>
            ✨ Хүний дуу хоолой хувилах (VoiceStudio Acoustic Cloner)
          </h2>
          <p style={{ marginBottom: "20px" }}>
            Өөрийн эсвэл дурын хүний хоолойг 4–10 секунд бичих (эсвэл аудио файл оруулах) замаар тухайн хүний <b>хоолойн тембр, формант (F₁–F₄), үндсэн давтамж ($f_0$) болон ярианы хэмнэлийг</b> хувилж авна.
          </p>

          <div style={{ display: "grid", gap: "18px", maxWidth: "640px" }}>
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}>
                1. Шинэ хоолойн нэр:
              </label>
              <input
                type="text"
                value={cloneName}
                onChange={(e) => setCloneName(e.target.value)}
                placeholder="Жишээ нь: Миний хоолой, Аавын хоолой..."
                style={{
                  width: "100%",
                  padding: "12px 16px",
                  borderRadius: "12px",
                  border: "1px solid var(--border)",
                  background: "var(--subtle)",
                  color: "var(--text)",
                }}
              />
            </div>

            <div
              style={{
                padding: "18px",
                borderRadius: "16px",
                border: "1px dashed var(--border-focus)",
                background: "var(--subtle)",
              }}
            >
              <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}>
                2. Дээж өгүүлбэр уншиж бичих (4–10 секунд):
              </div>
              <p style={{ fontSize: "13px", color: "var(--text)", fontStyle: "italic", marginBottom: "14px" }}>
                &ldquo;Сайн байна уу? Өнөөдөр цаг агаар маш сайхан байна. Би өөрийн дуу хоолойг хиймэл оюунд таниулж, шинэ хоолойн загвар үүсгэж байна.&rdquo;
              </p>

              <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
                {!isRecordingSample ? (
                  <button
                    type="button"
                    onClick={startRecordingSample}
                    className="btn-primary"
                  >
                    <MicIcon width={16} height={16} />
                    <span>Микрофоноор хоолой бичих</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecordingSample}
                    className="btn-danger"
                    style={{ background: "#ef4444", color: "#fff" }}
                  >
                    <span>⏹ Зогсоох ({recordSeconds} сек)</span>
                  </button>
                )}

                <label
                  className="btn-secondary"
                  style={{ cursor: "pointer", margin: 0 }}
                >
                  <span>📂 Эсвэл аудио файл (WAV/MP3) оруулах</span>
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={handleFileUpload}
                    style={{ display: "none" }}
                  />
                </label>
              </div>

              {sampleAudioUrl && (
                <div style={{ marginTop: "14px" }}>
                  <div style={{ fontSize: "12px", color: "#10b981", fontWeight: 600, marginBottom: "6px" }}>
                    ✅ Дууны дээж бэлэн боллоо — сонсож шалгана уу:
                  </div>
                  <audio controls src={sampleAudioUrl} style={{ width: "100%", height: "38px" }} />
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}>
                3. Ярьсан эх бичвэр (Transcript - заавал биш):
              </label>
              <textarea
                value={refTranscript}
                onChange={(e) => setRefTranscript(e.target.value)}
                placeholder="Бичлэг дээр юу гэж хэлснээ энд бичиж болно..."
                rows={2}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "12px",
                  border: "1px solid var(--border)",
                  background: "var(--subtle)",
                  color: "var(--text)",
                  fontSize: "13px",
                  resize: "vertical",
                }}
              />
            </div>

            <div
              style={{
                padding: "14px 18px",
                borderRadius: "12px",
                background: "rgba(99, 102, 241, 0.08)",
                border: "1px solid rgba(99, 102, 241, 0.25)",
                display: "flex",
                alignItems: "flex-start",
                gap: "12px",
              }}
            >
              <input
                type="checkbox"
                id="consent-check"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                style={{ width: "18px", height: "18px", marginTop: "2px", cursor: "pointer", accentColor: "var(--accent)" }}
              />
              <label htmlFor="consent-check" style={{ fontSize: "13px", cursor: "pointer", lineHeight: 1.5 }}>
                <b>Зөвшөөрлийн баталгаажуулалт (Consent & Privacy):</b> Би энэхүү дуу хоолойг зөвхөн хувийн болон хууль ёсны зөвшөөрөгдсөн зорилгоор орон нутгийн (local-first) орчинд ашиглахыг зөвшөөрч байна. Миний аудио файл гадаад cloud сүлжээ рүү илгээгдэхгүй.
              </label>
            </div>

            {cloneError && (
              <div className="error" style={{ marginTop: 0 }}>
                {cloneError}
              </div>
            )}

            <div style={{ display: "flex", gap: "12px" }}>
              <button
                type="button"
                onClick={handleCloneSubmit}
                disabled={isCloning || !sampleBlob || !consentGiven}
                className="btn-primary"
                style={{ padding: "12px 24px", fontSize: "14px" }}
              >
                <SparklesIcon width={18} height={18} />
                <span>
                  {isCloning
                    ? "Хоолойн формант & тембр шинжилж байна..."
                    : "Хоолойг хувилж хадгалах"}
                </span>
              </button>
            </div>
          </div>
        </div>
        </div>
      )}
    </section>
  );
}
