import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import {
  AiEngineId,
  AiPreferences,
  AppState,
  CloudProviderId,
  CloudProviderStatus,
  CoachMessage,
  LocalModelRuntimeState,
  MealType,
  ParsedCommandDraft,
  ProvidersLoadState,
  SttEngineId,
  TtsEngineId,
} from "@/types";
import { parseTurkishCommand } from "@/lib/turkishParser";
import { formatShortTurkishDate, generateId } from "@/lib/dateUtils";
import {
  buildDailyContextSummary,
  requestCloudCoachReply,
  requestServerTtsAudio,
} from "@/lib/aiApiClient";
import { decodeAudioBlobTo16kPcm, localAiManager } from "@/lib/localAiClient";

interface CoachViewProps {
  todayKey: string;
  fullState: AppState;
  messages: CoachMessage[];
  cloudProviders: CloudProviderStatus[];
  providersLoadState: ProvidersLoadState;
  onRetryProviders: () => void;
  aiPreferences: AiPreferences;
  onUpdateAiPreferences: (patch: Partial<AiPreferences>) => void;
  onAddMessage: (msg: CoachMessage) => void;
  onUpdateMessageDraftStatus: (msgId: string, status: "saved" | "cancelled") => void;
  onConfirmDraft: (draft: ParsedCommandDraft) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type VoicePhase = "idle" | "listening" | "thinking" | "speaking";

type NativeTtsModule = typeof import("@capacitor-community/text-to-speech");

interface CapacitorWindow {
  Capacitor?: { isNativePlatform?: () => boolean };
}

let nativeTtsModule: NativeTtsModule | null = null;
let nativeTtsLoadPromise: Promise<NativeTtsModule> | null = null;

/**
 * Yerel (Android) TTS modülünü yalnızca Capacitor ortamında yükler.
 * Paketin tepeden import edilmesi web'de `registerPlugin` fırlatabildiği için
 * dinamik import kullanılır; web/API çağrısı hiç yüklenmez.
 */
function getNativeTts(): Promise<NativeTtsModule> {
  if (nativeTtsModule) return Promise.resolve(nativeTtsModule);
  if (!nativeTtsLoadPromise) {
    nativeTtsLoadPromise = import("@capacitor-community/text-to-speech")
      .then((mod) => {
        nativeTtsModule = mod;
        return mod;
      })
      .catch((err) => {
        nativeTtsLoadPromise = null;
        throw err;
      });
  }
  return nativeTtsLoadPromise;
}

/** Uygulamanın Capacitor (APK) içinde çalışıp çalışmadığını söyler. */
function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (window as unknown as CapacitorWindow).Capacitor?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

const COACH_PROMPTS = [
  "Günün brifingini çıkar",
  "Bugüne odak planı öner",
  "Beslenme ve su durumumu yorumla",
  "Akşam için proteinli öğün öner",
];

const EXAMPLE_COMMANDS = [
  "Bugün 8 saat uyudum",
  "500 ml su içtim",
  "Bugün 74.8 kg tartıldım",
  "Öğle yemeği 520 kcal 35g protein",
  "Yarın 09:00 30 dk kitap oku",
];

const CLOUD_CHAT_LIST: { id: CloudProviderId; label: string }[] = [
  { id: "gemini", label: "Google Gemini" },
  { id: "openai", label: "OpenAI GPT" },
  { id: "anthropic", label: "Anthropic Claude" },
  { id: "groq", label: "Groq Llama" },
];

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export const CoachView: React.FC<CoachViewProps> = ({
  todayKey,
  fullState,
  messages,
  cloudProviders,
  providersLoadState,
  onRetryProviders,
  aiPreferences,
  onUpdateAiPreferences,
  onAddMessage,
  onUpdateMessageDraftStatus,
  onConfirmDraft,
}) => {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [showLocalModelsPanel, setShowLocalModelsPanel] = useState(false);

  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle");
  const [liveVoiceLoop, setLiveVoiceLoop] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const [textModelState, setTextModelState] = useState<LocalModelRuntimeState>({
    status: "idle",
    progress: 0,
  });
  const [sttModelState, setSttModelState] = useState<LocalModelRuntimeState>({
    status: "idle",
    progress: 0,
  });

  const [editedDrafts, setEditedDrafts] = useState<Record<string, ParsedCommandDraft>>({});

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const discardOnStopRef = useRef(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const liveVoiceLoopRef = useRef(false);
  const voiceCancelEpochRef = useRef(0);
  const voicePhaseRef = useRef<VoicePhase>("idle");
  const speakSettleRef = useRef<(() => void) | null>(null);
  const prevMessageCountRef = useRef(messages.length);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const contextSummary = useMemo(
    () => buildDailyContextSummary(fullState, todayKey),
    [fullState, todayKey],
  );

  useEffect(() => {
    liveVoiceLoopRef.current = liveVoiceLoop;
  }, [liveVoiceLoop]);

  useEffect(() => {
    voicePhaseRef.current = voicePhase;
  }, [voicePhase]);

  useEffect(() => {
    const unsub = localAiManager.subscribeProgress((key, state) => {
      if (key === "text") setTextModelState(state);
      else setSttModelState(state);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (messages.length > prevMessageCountRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    prevMessageCountRef.current = messages.length;
  }, [messages.length]);

  const stopAudioPlayback = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (activeAudioUrlRef.current) {
      URL.revokeObjectURL(activeAudioUrlRef.current);
      activeAudioUrlRef.current = null;
    }
    // Android WebView'de speechSynthesis olmadığı için yerel TTS'i de durdur.
    if (isNativeApp()) {
      void getNativeTts()
        .then((mod) => mod.TextToSpeech.stop())
        .catch(() => undefined);
    }
    // Askıda kalan konuşmayı sonlandır; finish() kendi içinde stopAudioPlayback'i
    // çağırmadan önce referansı temizlediği için yenentrantlık oluşmaz.
    const settle = speakSettleRef.current;
    if (settle) {
      speakSettleRef.current = null;
      settle();
    }
  }, []);

  const stopMicAndDiscard = useCallback(() => {
    discardOnStopRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaRecorderRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    recordedChunksRef.current = [];
    setLiveTranscript("");
  }, []);

  const stopAllVoiceActivity = useCallback(() => {
    voiceCancelEpochRef.current += 1;
    liveVoiceLoopRef.current = false;
    setLiveVoiceLoop(false);
    stopMicAndDiscard();
    stopAudioPlayback();
    setVoicePhase("idle");
  }, [stopAudioPlayback, stopMicAndDiscard]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        // Döngü bayrağını KAPATMIYORUZ: sadece anlık ses/mikrofonu bırakıp
        // epoch'u yükselterek askıdaki işleri geçersiz kılıyoruz. Uygulama
        // geri geldiğinde döngü kaldığı yerden yeniden başlar.
        voiceCancelEpochRef.current += 1;
        stopMicAndDiscard();
        stopAudioPlayback();
        setVoicePhase("idle");
        return;
      }
      const capturing = Boolean(recognitionRef.current) ||
        Boolean(mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive");
      if (
        liveVoiceLoopRef.current &&
        !capturing &&
        voicePhaseRef.current === "idle" &&
        !document.hidden
      ) {
        startVoiceCaptureRef.current(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopAllVoiceActivity();
    };
  }, [stopAllVoiceActivity, stopAudioPlayback, stopMicAndDiscard]);

  const startVoiceCaptureRef = useRef<(autoSend: boolean) => void>(() => undefined);

  const speakReply = useCallback(
    async (text: string, continueLiveLoop: boolean) => {
      const tts = aiPreferences.ttsEngine;
      let settled = false;
      let watchdog = 0;

      // Konuşmanın TEK bitiş kapısı: faz, ses ve döngü yeniden başlatma yalnızca
      // buradan yönetilir. Böylece hiçbir yol (hata, boş metin, gizli sekme,
      // tetiklenmeyen onend) canlı döngüyü askıda bırakamaz.
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        if (speakSettleRef.current === finish) speakSettleRef.current = null;
        stopAudioPlayback();
        if (continueLiveLoop && liveVoiceLoopRef.current && !document.hidden) {
          startVoiceCaptureRef.current(true);
        } else {
          setVoicePhase("idle");
        }
      };

      if (tts === "off" || !text.trim() || document.hidden) {
        finish();
        return;
      }

      stopAudioPlayback();
      setVoicePhase("speaking");
      // Watchdog: onend/onerror/onended hiç tetiklenmese bile faz asılı kalmaz.
      watchdog = window.setTimeout(finish, Math.min(90000, 6000 + text.length * 120));
      speakSettleRef.current = finish;

      if (tts === "browser") {
        // Android WebView'de speechSynthesis yok: önce yerel TTS eklentisi,
        // o da yoksa tarayıcı sentezi denenir.
        if (isNativeApp()) {
          try {
            const mod = await getNativeTts();
            if (!settled) {
              await mod.TextToSpeech.speak({
                text,
                lang: "tr-TR",
                rate: 1,
                pitch: 1,
                volume: 1,
                queueStrategy: mod.QueueStrategy.Flush,
              });
            }
            finish();
            return;
          } catch {
            // Yerel TTS yoksa aşağıdaki tarayıcı yoluna düşülür.
          }
          if (settled) return;
        }
        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          setVoiceNotice("Bu ortamda sesli okuma desteklenmiyor.");
          finish();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "tr-TR";
        utterance.onend = finish;
        utterance.onerror = finish;
        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          finish();
        }
        return;
      }

      try {
        const audioBlob = await requestServerTtsAudio({
          provider: tts,
          text: text.slice(0, 1100),
        });
        if (settled) return;
        if (!liveVoiceLoopRef.current && continueLiveLoop) {
          finish();
          return;
        }
        const url = URL.createObjectURL(audioBlob);
        activeAudioUrlRef.current = url;
        const audio = new Audio(url);
        activeAudioRef.current = audio;

        audio.onended = finish;
        audio.onerror = () => {
          setVoiceNotice("Ses dosyası oynatılamadı.");
          finish();
        };
        await audio.play();
        if (settled) return;
      } catch (err) {
        if (settled) return;
        setVoiceNotice(err instanceof Error ? err.message : "Seslendirme başarısız oldu.");
        finish();
      }
    },
    [aiPreferences.ttsEngine, stopAudioPlayback],
  );

  const handleSend = useCallback(
    async (rawText: string, options?: { fromVoice?: boolean }) => {
      const text = rawText.trim();
      if (!text || sending) return;

      setErrorBanner(null);
      setVoiceNotice(null);
      const userMsg: CoachMessage = {
        id: generateId("msg"),
        role: "user",
        text,
        timestamp: new Date().toISOString(),
      };
      onAddMessage(userMsg);
      if (!options?.fromVoice) {
        setInput("");
      }

      const engine = aiPreferences.chatEngine;
      const localDraft = parseTurkishCommand(text, todayKey);
      const voiceEpoch = voiceCancelEpochRef.current;

      if (engine === "rule-based") {
        if (localDraft) {
          const replyText =
            "Komutunu düzenlenebilir bir kayıt taslağına çevirdim. Değerleri kontrol edip “Kaydı onayla” ile kaydedebilirsin.";
          onAddMessage({
            id: generateId("msg"),
            role: "assistant",
            text: replyText,
            timestamp: new Date().toISOString(),
            providerLabel: "Kural tabanlı Türkçe",
            draft: localDraft,
            draftStatus: "pending",
          });
          if (!options?.fromVoice || voiceEpoch === voiceCancelEpochRef.current) {
            await speakReply(replyText, Boolean(options?.fromVoice && liveVoiceLoopRef.current));
          } else if (options?.fromVoice) {
            setVoicePhase("idle");
          }
          return;
        }

        const pendingCount = fullState.tasks.filter((t) => t.date === todayKey && !t.completed).length;
        const waterMl = fullState.waterLogs
          .filter((w) => w.date === todayKey)
          .reduce((s, w) => s + w.ml, 0);
        const reply = `Bugün bekleyen ${pendingCount} görevin ve ${waterMl} / ${fullState.goals.dailyWaterMl} ml su kaydın var. Daha doğal analiz için üstten Gemini, Claude, OpenAI veya Yerel SmolLM2 seçebilirsin.`;
        onAddMessage({
          id: generateId("msg"),
          role: "assistant",
          text: reply,
          timestamp: new Date().toISOString(),
          providerLabel: "Kural tabanlı Türkçe",
        });
        if (!options?.fromVoice || voiceEpoch === voiceCancelEpochRef.current) {
          await speakReply(reply, Boolean(options?.fromVoice && liveVoiceLoopRef.current));
        } else if (options?.fromVoice) {
          setVoicePhase("idle");
        }
        return;
      }

      setSending(true);
      if (options?.fromVoice) {
        setVoicePhase("thinking");
      }

      try {
        if (engine === "local-smollm") {
          if (localDraft) {
            const replyText =
              "Komutunu düzenlenebilir kayıt taslağı olarak hazırladım. Onaylamadan veriye eklenmez.";
            onAddMessage({
              id: generateId("msg"),
              role: "assistant",
              text: replyText,
              timestamp: new Date().toISOString(),
              providerLabel: "Yerel SmolLM2 + Taslak",
              draft: localDraft,
              draftStatus: "pending",
            });
            if (!options?.fromVoice || voiceEpoch === voiceCancelEpochRef.current) {
              await speakReply(replyText, Boolean(options?.fromVoice && liveVoiceLoopRef.current));
            } else if (options?.fromVoice) {
              setVoicePhase("idle");
            }
            return;
          }

          if (textModelState.status !== "ready") {
            setShowLocalModelsPanel(true);
            await localAiManager.loadTextModel();
          }

          const reply = await localAiManager.generateReply(text, contextSummary);
          onAddMessage({
            id: generateId("msg"),
            role: "assistant",
            text: reply,
            timestamp: new Date().toISOString(),
            providerLabel: "Yerel SmolLM2-135M",
          });
          if (!options?.fromVoice || voiceEpoch === voiceCancelEpochRef.current) {
            await speakReply(reply, Boolean(options?.fromVoice && liveVoiceLoopRef.current));
          } else if (options?.fromVoice) {
            setVoicePhase("idle");
          }
          return;
        }

        const history = messages.slice(-8).map((m) => ({
          role: m.role,
          text: m.text,
        }));
        const res = await requestCloudCoachReply({
          provider: engine,
          message: text,
          history,
          contextSummary,
          todayKey,
        });
        const finalDraft = res.draft ?? localDraft ?? undefined;
        onAddMessage({
          id: generateId("msg"),
          role: "assistant",
          text: res.reply,
          timestamp: new Date().toISOString(),
          providerLabel: res.model,
          draft: finalDraft,
          draftStatus: finalDraft ? "pending" : undefined,
        });
        if (!options?.fromVoice || voiceEpoch === voiceCancelEpochRef.current) {
          await speakReply(res.reply, Boolean(options?.fromVoice && liveVoiceLoopRef.current));
        } else if (options?.fromVoice) {
          setVoicePhase("idle");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Yapay zeka yanıtı alınamadı.";
        setErrorBanner(msg);
        if (localDraft) {
          onAddMessage({
            id: generateId("msg"),
            role: "assistant",
            text: "Bulut yanıtı alınamadı ancak komutun için yerel bir taslak oluşturuldu:",
            timestamp: new Date().toISOString(),
            providerLabel: "Yerel Taslak",
            draft: localDraft,
            draftStatus: "pending",
          });
        }
        setVoicePhase("idle");
        // Canlı döngüdeyken hata döngüyü öldürmesin: kısa gecikmeyle yeniden dinle.
        window.setTimeout(() => {
          if (
            options?.fromVoice &&
            liveVoiceLoopRef.current &&
            !document.hidden &&
            voicePhaseRef.current === "idle"
          ) {
            startVoiceCaptureRef.current(true);
          }
        }, 1500);
      } finally {
        setSending(false);
      }
    },
    [
      aiPreferences.chatEngine,
      contextSummary,
      fullState.goals.dailyWaterMl,
      fullState.tasks,
      fullState.waterLogs,
      messages,
      onAddMessage,
      sending,
      speakReply,
      textModelState.status,
      todayKey,
    ],
  );

  const startVoiceCapture = useCallback(
    async (autoSend: boolean) => {
      // Çift başlatma koruması: zaten dinleyen bir oturum varsa yeniden açma.
      if (
        recognitionRef.current ||
        (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive")
      ) {
        return;
      }
      const epoch = voiceCancelEpochRef.current;
      const stale = () =>
        epoch !== voiceCancelEpochRef.current || (autoSend && !liveVoiceLoopRef.current);

      setVoiceNotice(null);
      setErrorBanner(null);

      if (aiPreferences.sttEngine === "local-whisper") {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
          setVoiceNotice("Bu tarayıcı cihaz içi ses kaydını desteklemiyor; Tarayıcı ses tanıma seçin.");
          setVoicePhase("idle");
          setLiveVoiceLoop(false);
          return;
        }

        try {
          // 1) İzin ÖNCE: mikrofon izni (kullanıcıya düşen diyalog) model
          // indirmesinden önce alınır; böylece izin beklerken döngü ölmez.
          const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
          probe.getTracks().forEach((t) => t.stop());
          if (stale()) {
            setVoicePhase("idle");
            return;
          }

          // 2) Modeli hazırla (gerekirse indir).
          if (sttModelState.status !== "ready") {
            setShowLocalModelsPanel(true);
            await localAiManager.loadSttModel();
          }
          if (stale()) {
            setVoicePhase("idle");
            return;
          }

          // 3) Kayıt için taze akış.
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (stale()) {
            stream.getTracks().forEach((t) => t.stop());
            setVoicePhase("idle");
            return;
          }
          micStreamRef.current = stream;
          discardOnStopRef.current = false;
          recordedChunksRef.current = [];

          const recorder = new MediaRecorder(stream);
          mediaRecorderRef.current = recorder;

          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
          };

          recorder.onstop = async () => {
            const chunks = recordedChunksRef.current;
            recordedChunksRef.current = [];
            if (micStreamRef.current) {
              micStreamRef.current.getTracks().forEach((t) => t.stop());
              micStreamRef.current = null;
            }
            mediaRecorderRef.current = null;

            if (discardOnStopRef.current || chunks.length === 0) {
              setVoicePhase("idle");
              // Boş kayıt döngüyü öldürmesin: dinlemeye devam et.
              if (autoSend && liveVoiceLoopRef.current && !document.hidden) {
                startVoiceCaptureRef.current(true);
              }
              return;
            }

            setVoicePhase("thinking");
            try {
              const audioBlob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
              const pcm16k = await decodeAudioBlobTo16kPcm(audioBlob);
              if (stale()) {
                setVoicePhase("idle");
                return;
              }
              const transcript = await localAiManager.transcribePcm16k(pcm16k);
              if (stale()) {
                setVoicePhase("idle");
                return;
              }
              if (!transcript) {
                setVoiceNotice("Konuşma algılanamadı.");
                setVoicePhase("idle");
                if (autoSend && liveVoiceLoopRef.current && !document.hidden) {
                  startVoiceCaptureRef.current(true);
                }
                return;
              }
              if (autoSend) {
                await handleSend(transcript, { fromVoice: true });
              } else {
                setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
                setVoicePhase("idle");
              }
            } catch (err) {
              setVoiceNotice(err instanceof Error ? err.message : "Whisper ses çözümlemesi başarısız.");
              setVoicePhase("idle");
              // Çözümleme hatası döngüyü kesmesin.
              if (autoSend && liveVoiceLoopRef.current && !document.hidden) {
                startVoiceCaptureRef.current(true);
              }
            }
          };

          setVoicePhase("listening");
          recorder.start();
        } catch (err) {
          setVoiceNotice(err instanceof Error ? err.message : "Mikrofon veya Whisper başlatılamadı.");
          stopMicAndDiscard();
          setVoicePhase("idle");
          setLiveVoiceLoop(false);
        }
        return;
      }

      // Browser Speech Recognition (tr-TR)
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceNotice("Bu tarayıcı konuşma tanımayı desteklemiyor; Yerel Whisper veya metin kullanabilirsin.");
        setVoicePhase("idle");
        setLiveVoiceLoop(false);
        return;
      }

      const recognition = new Ctor();
      recognition.lang = "tr-TR";
      recognition.interimResults = true;
      recognition.continuous = false;
      discardOnStopRef.current = false;

      let latestTranscript = "";
      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) parts.push(item);
        }
        latestTranscript = parts.join(" ").trim();
        setLiveTranscript(latestTranscript);
      };

      recognition.onerror = (event) => {
        const code = event?.error;
        // aborted (manuel durdurma) ve no-speech döngüyü öldürmemeli.
        if (code === "aborted" || code === "no-speech") {
          return;
        }
        setVoiceNotice(
          code === "not-allowed"
            ? "Mikrofon izni verilmedi."
            : "Mikrofon başlatılamadı veya izin verilmedi.",
        );
        stopMicAndDiscard();
        setVoicePhase("idle");
        setLiveVoiceLoop(false);
      };

      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
        const cleaned = latestTranscript.trim();
        setLiveTranscript("");

        if (discardOnStopRef.current) {
          setVoicePhase("idle");
          return;
        }

        if (cleaned) {
          if (autoSend) {
            void handleSend(cleaned, { fromVoice: true });
          } else {
            setInput((prev) => (prev ? `${prev} ${cleaned}` : cleaned));
            setVoicePhase("idle");
          }
        } else {
          // Boş sonuç döngüyü öldürmesin: dinlemeye devam et.
          setVoicePhase("idle");
          if (autoSend && liveVoiceLoopRef.current && !document.hidden) {
            startVoiceCaptureRef.current(true);
          }
        }
      };

      recognitionRef.current = recognition;
      setVoicePhase("listening");
      try {
        recognition.start();
      } catch {
        setVoiceNotice("Mikrofon oturumu başlatılamadı.");
        stopMicAndDiscard();
        setVoicePhase("idle");
        setLiveVoiceLoop(false);
      }
    },
    [aiPreferences.sttEngine, handleSend, stopMicAndDiscard, sttModelState.status],
  );

  useEffect(() => {
    startVoiceCaptureRef.current = (autoSend: boolean) => {
      void startVoiceCapture(autoSend);
    };
  }, [startVoiceCapture]);

  const handleToggleSingleMic = () => {
    if (voicePhase === "listening") {
      discardOnStopRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      return;
    }
    setLiveVoiceLoop(false);
    void startVoiceCapture(false);
  };

  const handleToggleLiveVoiceLoop = () => {
    if (liveVoiceLoop || voicePhase !== "idle") {
      stopAllVoiceActivity();
      return;
    }
    stopAudioPlayback();
    setLiveVoiceLoop(true);
    liveVoiceLoopRef.current = true;
    void startVoiceCapture(true);
  };

  const getDraft = (msg: CoachMessage): ParsedCommandDraft | null => {
    if (!msg.draft) return null;
    return editedDrafts[msg.id] ?? msg.draft;
  };

  const updateDraftField = (msgId: string, base: ParsedCommandDraft, patch: Partial<ParsedCommandDraft>) => {
    setEditedDrafts((prev) => ({
      ...prev,
      [msgId]: { ...(prev[msgId] ?? base), ...patch } as ParsedCommandDraft,
    }));
  };

  const getProviderStatus = (id: string) => cloudProviders.find((p) => p.id === id);

  const formatProviderStateLabel = (configured?: boolean) => {
    if (providersLoadState === "loading") return "Kontrol ediliyor...";
    if (providersLoadState === "unavailable") return "Sunucu bağlantısı yok";
    return configured ? "Hazır" : "Anahtar yok";
  };

  const usesCloudEngine =
    (aiPreferences.chatEngine !== "local-smollm" && aiPreferences.chatEngine !== "rule-based") ||
    aiPreferences.ttsEngine === "elevenlabs" ||
    aiPreferences.ttsEngine === "gemini";

  const phaseText =
    voicePhase === "listening"
      ? aiPreferences.sttEngine === "local-whisper"
        ? "Kayıt alınıyor (bitirmek için 'Kaydı tamamla' veya mikrofona bas)..."
        : `Dinleniyor: ${liveTranscript || "..."}`
      : voicePhase === "thinking"
        ? "Yanıt hazırlanıyor..."
        : voicePhase === "speaking"
          ? "Sesli yanıt oynatılıyor..."
          : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Chat & Draft Panel */}
      <section className="lg:col-span-8 rounded-2xl bg-[#17181a] border border-white/10 p-4 sm:p-6 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <h1 className="text-xl font-semibold text-[#ECEDEE]">Yapay zeka koç ve sesli asistan</h1>
            <p className="mt-0.5 text-xs text-[#9BA1A6]">
              Günlük program, beslenme, su ve uyku verilerine göre akıllı yönlendirme
            </p>
          </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleLiveVoiceLoop}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  liveVoiceLoop
                    ? "bg-[#ff9f0a] border-[#ff9f0a] text-[#0f0e0f]"
                    : "bg-[#0f0e0f] border-[#ff9f0a]/40 text-[#ff9f0a] hover:bg-[#ff9f0a]/10"
                }`}
              >
                <Radio className="w-4 h-4" />
                <span>{liveVoiceLoop ? "Canlı sohbeti durdur" : "Canlı sesli sohbet"}</span>
              </button>

              {voicePhase === "listening" && aiPreferences.sttEngine === "local-whisper" && (
                <button
                  type="button"
                  onClick={handleToggleSingleMic}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#4ADE80] text-[#0f0e0f] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Kaydı tamamla</span>
                </button>
              )}

              {voicePhase !== "idle" && (
                <button
                  type="button"
                  onClick={stopAllVoiceActivity}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#F87171]/15 border border-[#F87171]/40 text-[#FCA5A5] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Durdur</span>
                </button>
              )}
            </div>
        </div>

        {/* AI Engine, STT & TTS Selector Bar */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label htmlFor="coach-engine" className="block text-[11px] text-[#9BA1A6] mb-1">
              Koç modeli
            </label>
            <select
              id="coach-engine"
              value={aiPreferences.chatEngine}
              onChange={(e) =>
                onUpdateAiPreferences({ chatEngine: e.target.value as AiEngineId })
              }
              className="w-full min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-2.5 text-xs text-[#ECEDEE] focus:outline-none focus:border-[#ff9f0a]"
            >
              {CLOUD_CHAT_LIST.map((item) => {
                const status = getProviderStatus(item.id);
                const statusLabel = formatProviderStateLabel(status?.configured);
                return (
                  <option key={item.id} value={item.id}>
                    {item.label} ({statusLabel})
                  </option>
                );
              })}
              <option value="local-smollm">
                Yerel SmolLM2-135M ({textModelState.status === "ready" ? "Hazır" : "İndir"})
              </option>
              <option value="rule-based">Kural tabanlı Türkçe</option>
            </select>
          </div>

          <div>
            <label htmlFor="stt-engine" className="block text-[11px] text-[#9BA1A6] mb-1">
              Ses girişi (STT)
            </label>
            <select
              id="stt-engine"
              value={aiPreferences.sttEngine}
              onChange={(e) =>
                onUpdateAiPreferences({ sttEngine: e.target.value as SttEngineId })
              }
              className="w-full min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-2.5 text-xs text-[#ECEDEE] focus:outline-none focus:border-[#ff9f0a]"
            >
              <option value="browser">
                Tarayıcı ses tanıma ({speechSupported ? "tr-TR" : "Destek yok"})
              </option>
              <option value="local-whisper">
                Yerel Whisper-tiny ({sttModelState.status === "ready" ? "Hazır" : "İndir"})
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="tts-engine" className="block text-[11px] text-[#9BA1A6] mb-1">
              Sesli yanıt (TTS)
            </label>
            <select
              id="tts-engine"
              value={aiPreferences.ttsEngine}
              onChange={(e) =>
                onUpdateAiPreferences({ ttsEngine: e.target.value as TtsEngineId })
              }
              className="w-full min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-2.5 text-xs text-[#ECEDEE] focus:outline-none focus:border-[#ff9f0a]"
            >
              <option value="browser">Yerel cihaz sesi (tr-TR)</option>
              <option value="elevenlabs">
                ElevenLabs ({formatProviderStateLabel(getProviderStatus("elevenlabs")?.configured)})
              </option>
              <option value="gemini">
                Gemini Ses ({formatProviderStateLabel(getProviderStatus("gemini")?.configured)})
              </option>
              <option value="off">Sesli yanıt kapalı</option>
            </select>
          </div>
        </div>

        {providersLoadState === "unavailable" && usesCloudEngine && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 py-2.5 text-xs text-[#9BA1A6]">
            <span>
              Sunucu API bağlantısı kurulamadı; çevrimdışı veya statik derlemede Yerel SmolLM2-135M, Whisper-tiny ve Kural tabanlı Türkçe çalışır.
            </span>
            <button
              type="button"
              onClick={onRetryProviders}
              className="text-[#ff9f0a] font-medium hover:underline whitespace-nowrap shrink-0"
            >
              Tekrar kontrol et
            </button>
          </div>
        )}

        {/* Collapsible Ultra-Light Local Models Manager */}
        <div className="mt-3 rounded-xl bg-[#0f0e0f] border border-white/10">
          <button
            type="button"
            onClick={() => setShowLocalModelsPanel((v) => !v)}
            className="w-full min-h-[42px] px-3.5 py-2 flex items-center justify-between text-xs text-[#ECEDEE] hover:bg-white/[0.02]"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Cpu className="w-4 h-4 text-[#ff9f0a]" />
              <span>Cihaz içi en hafif modeller (SmolLM2-135M ve Whisper-tiny)</span>
            </span>
            {showLocalModelsPanel ? (
              <ChevronUp className="w-4 h-4 text-[#9BA1A6]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#9BA1A6]" />
            )}
          </button>

          {showLocalModelsPanel && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-white/10 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* SmolLM2-135M */}
                <div className="rounded-xl bg-[#17181a] border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#ECEDEE]">SmolLM2-135M-Instruct</span>
                    <span className="text-[11px] font-mono-tabular text-[#9BA1A6]">
                      {textModelState.status === "ready"
                        ? "Hazır"
                        : textModelState.status === "downloading"
                          ? `%${textModelState.progress}`
                          : "Çevrimdışı metin"}
                    </span>
                  </div>
                  {textModelState.status === "downloading" && (
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#ff9f0a] transition-all"
                        style={{ width: `${textModelState.progress}%` }}
                      />
                    </div>
                  )}
                  {textModelState.detail && (
                    <p className="text-[11px] text-[#9BA1A6] truncate">{textModelState.detail}</p>
                  )}
                  <button
                    type="button"
                    disabled={textModelState.status === "downloading" || textModelState.status === "ready"}
                    onClick={() => {
                      setErrorBanner(null);
                      void localAiManager.loadTextModel().catch((err) => {
                        setErrorBanner(err instanceof Error ? err.message : "SmolLM2 indirilemedi.");
                      });
                    }}
                    className="w-full min-h-[38px] rounded-lg bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#ff9f0a]" />
                    <span>{textModelState.status === "ready" ? "Bellekte hazır" : "İndir ve hazırla"}</span>
                  </button>
                </div>

                {/* Whisper-tiny */}
                <div className="rounded-xl bg-[#17181a] border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#ECEDEE]">Whisper-tiny (ONNX)</span>
                    <span className="text-[11px] font-mono-tabular text-[#9BA1A6]">
                      {sttModelState.status === "ready"
                        ? "Hazır"
                        : sttModelState.status === "downloading"
                          ? `%${sttModelState.progress}`
                          : "Çevrimdışı ses"}
                    </span>
                  </div>
                  {sttModelState.status === "downloading" && (
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#38BDF8] transition-all"
                        style={{ width: `${sttModelState.progress}%` }}
                      />
                    </div>
                  )}
                  {sttModelState.detail && (
                    <p className="text-[11px] text-[#9BA1A6] truncate">{sttModelState.detail}</p>
                  )}
                  <button
                    type="button"
                    disabled={sttModelState.status === "downloading" || sttModelState.status === "ready"}
                    onClick={() => {
                      setErrorBanner(null);
                      void localAiManager.loadSttModel().catch((err) => {
                        setErrorBanner(err instanceof Error ? err.message : "Whisper-tiny indirilemedi.");
                      });
                    }}
                    className="w-full min-h-[38px] rounded-lg bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ECEDEE] hover:border-[#38BDF8] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>{sttModelState.status === "ready" ? "Bellekte hazır" : "İndir ve hazırla"}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9BA1A6]">
                <span>Modeller bir kez indirildikten sonra tarayıcı önbelleğinde saklanır.</span>
                <button
                  type="button"
                  onClick={() => void localAiManager.unloadAndClearCache()}
                  className="min-h-[34px] px-2.5 rounded-lg border border-white/10 text-[#F87171] hover:border-[#F87171]/40 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Önbelleği temizle</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Message List */}
        <div className="mt-4 space-y-4 max-h-[460px] sm:max-h-[520px] overflow-y-auto pr-1">
          {messages.map((msg) => {
            const draft = getDraft(msg);
            const isUser = msg.role === "user";

            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? "bg-[#ff9f0a] text-[#0f0e0f] font-medium"
                      : "bg-[#0f0e0f] border border-white/10 text-[#ECEDEE]"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {!isUser && (
                    <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9BA1A6]">
                      <span>{msg.providerLabel || "İvme Koç"}</span>
                      <button
                        type="button"
                        onClick={() => void speakReply(msg.text, false)}
                        className="inline-flex items-center gap-1 text-[#ff9f0a] hover:underline"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Dinle</span>
                      </button>
                    </div>
                  )}
                </div>

                {draft && (
                  <div className="mt-2.5 w-full max-w-md rounded-2xl bg-[#0f0e0f] border border-[#ff9f0a]/35 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#ff9f0a]">
                        {draft.kind === "sleep" && "Manuel uyku kaydı taslağı"}
                        {draft.kind === "weight" && "Kilo ölçümü taslağı"}
                        {draft.kind === "water" && "Su kaydı taslağı"}
                        {draft.kind === "meal" && "Öğün kaydı taslağı (tahmini)"}
                        {draft.kind === "task" && "Görev taslağı"}
                      </span>
                      <span className="text-xs text-[#9BA1A6] font-mono-tabular">
                        {formatShortTurkishDate(draft.date)}
                      </span>
                    </div>

                    {draft.kind === "sleep" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-[#9BA1A6] mb-1">Süre (saat)</label>
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            max="24"
                            disabled={msg.draftStatus !== "pending"}
                            value={draft.hours}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, { hours: Number(e.target.value) || 0 })
                            }
                            className="w-full min-h-[38px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#9BA1A6] mb-1">Tarih</label>
                          <input
                            type="date"
                            disabled={msg.draftStatus !== "pending"}
                            value={draft.date}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, { date: e.target.value })
                            }
                            className="w-full min-h-[38px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                          />
                        </div>
                      </div>
                    )}

                    {draft.kind === "weight" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-[#9BA1A6] mb-1">Kilo (kg)</label>
                          <input
                            type="number"
                            step="0.1"
                            disabled={msg.draftStatus !== "pending"}
                            value={draft.kg}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, { kg: Number(e.target.value) || 0 })
                            }
                            className="w-full min-h-[38px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#9BA1A6] mb-1">Tarih</label>
                          <input
                            type="date"
                            disabled={msg.draftStatus !== "pending"}
                            value={draft.date}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, { date: e.target.value })
                            }
                            className="w-full min-h-[38px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                          />
                        </div>
                      </div>
                    )}

                    {draft.kind === "water" && (
                      <div>
                        <label className="block text-[11px] text-[#9BA1A6] mb-1">Miktar (ml)</label>
                        <input
                          type="number"
                          step="50"
                          disabled={msg.draftStatus !== "pending"}
                          value={draft.ml}
                          onChange={(e) =>
                            updateDraftField(msg.id, draft, { ml: Number(e.target.value) || 0 })
                          }
                          className="w-full min-h-[38px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                        />
                      </div>
                    )}

                    {draft.kind === "meal" && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          disabled={msg.draftStatus !== "pending"}
                          value={draft.name}
                          onChange={(e) => updateDraftField(msg.id, draft, { name: e.target.value })}
                          className="w-full min-h-[38px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE]"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] text-[#9BA1A6] mb-1">Kalori</label>
                            <input
                              type="number"
                              disabled={msg.draftStatus !== "pending"}
                              value={draft.kcal}
                              onChange={(e) =>
                                updateDraftField(msg.id, draft, { kcal: Number(e.target.value) || 0 })
                              }
                              className="w-full min-h-[36px] rounded-lg bg-[#17181a] border border-white/10 px-2 text-xs text-[#ECEDEE] font-mono-tabular"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#9BA1A6] mb-1">Protein (g)</label>
                            <input
                              type="number"
                              disabled={msg.draftStatus !== "pending"}
                              value={draft.protein}
                              onChange={(e) =>
                                updateDraftField(msg.id, draft, {
                                  protein: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full min-h-[36px] rounded-lg bg-[#17181a] border border-white/10 px-2 text-xs text-[#ECEDEE] font-mono-tabular"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#9BA1A6] mb-1">Öğün</label>
                            <select
                              disabled={msg.draftStatus !== "pending"}
                              value={draft.mealType}
                              onChange={(e) =>
                                updateDraftField(msg.id, draft, {
                                  mealType: e.target.value as MealType,
                                })
                              }
                              className="w-full min-h-[36px] rounded-lg bg-[#17181a] border border-white/10 px-2 text-xs text-[#ECEDEE]"
                            >
                              <option value="kahvalti">Kahvaltı</option>
                              <option value="ogle">Öğle</option>
                              <option value="aksam">Akşam</option>
                              <option value="ara">Ara</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {draft.kind === "task" && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          disabled={msg.draftStatus !== "pending"}
                          value={draft.title}
                          onChange={(e) =>
                            updateDraftField(msg.id, draft, { title: e.target.value })
                          }
                          className="w-full min-h-[38px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE]"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="date"
                            disabled={msg.draftStatus !== "pending"}
                            value={draft.date}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, { date: e.target.value })
                            }
                            className="min-h-[36px] rounded-lg bg-[#17181a] border border-white/10 px-2 text-xs text-[#ECEDEE] font-mono-tabular"
                          />
                          <input
                            type="time"
                            disabled={msg.draftStatus !== "pending"}
                            value={draft.time}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, { time: e.target.value })
                            }
                            className="min-h-[36px] rounded-lg bg-[#17181a] border border-white/10 px-2 text-xs text-[#ECEDEE] font-mono-tabular"
                          />
                          <input
                            type="number"
                            disabled={msg.draftStatus !== "pending"}
                            value={draft.durationMinutes}
                            onChange={(e) =>
                              updateDraftField(msg.id, draft, {
                                durationMinutes: Number(e.target.value) || 30,
                              })
                            }
                            className="min-h-[36px] rounded-lg bg-[#17181a] border border-white/10 px-2 text-xs text-[#ECEDEE] font-mono-tabular"
                          />
                        </div>
                      </div>
                    )}

                    {msg.draftStatus === "pending" ? (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onUpdateMessageDraftStatus(msg.id, "cancelled")}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-white/10 text-xs font-medium text-[#9BA1A6] hover:text-[#ECEDEE] inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>İptal</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onConfirmDraft(draft);
                            onUpdateMessageDraftStatus(msg.id, "saved");
                          }}
                          className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#4ADE80] text-[#0f0e0f] text-xs font-semibold hover:bg-[#6ee79a] inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Kaydı onayla</span>
                        </button>
                      </div>
                    ) : (
                      <p
                        className={`text-xs font-medium ${
                          msg.draftStatus === "saved" ? "text-[#4ADE80]" : "text-[#9BA1A6]"
                        }`}
                      >
                        {msg.draftStatus === "saved" ? "Kayıt onaylandı ve eklendi." : "Taslak iptal edildi."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {(phaseText || voiceNotice) && (
          <div className="mt-3 rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 py-2.5 text-xs text-[#ECEDEE]">
            {phaseText || voiceNotice}
          </div>
        )}

        {errorBanner && (
          <div className="mt-3 rounded-xl bg-[#F87171]/10 border border-[#F87171]/30 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
            {errorBanner}
          </div>
        )}

        {/* Quick Briefing Strip on Mobile & Desktop */}
        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
          {COACH_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => void handleSend(prompt)}
              className="min-h-[36px] px-3 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs text-[#ECEDEE] hover:border-[#ff9f0a] whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#ff9f0a]" />
              <span>{prompt}</span>
            </button>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend(input);
          }}
          className="mt-3 pt-4 border-t border-white/10 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={handleToggleSingleMic}
            title={
              voicePhase === "listening"
                ? "Dinlemeyi bitir"
                : aiPreferences.sttEngine === "local-whisper"
                  ? "Yerel Whisper ile ses kaydı"
                  : "Tarayıcı mikrofonu ile Türkçe dikte"
            }
            aria-label={voicePhase === "listening" ? "Mikrofonu kapat" : "Mikrofonu aç"}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
              voicePhase === "listening"
                ? "bg-[#ff9f0a]/20 border-[#ff9f0a] text-[#ff9f0a]"
                : "bg-[#0f0e0f] border-white/10 text-[#9BA1A6] hover:text-[#ECEDEE]"
            }`}
          >
            {voicePhase === "listening" ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Koça sor veya “500 ml su içtim” yaz..."
            className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 text-sm text-[#ECEDEE] placeholder:text-[#687076] focus:outline-none focus:border-[#ff9f0a]"
          />
          <button
            type="submit"
            disabled={sending}
            className="min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] font-semibold text-sm hover:bg-[#ffb340] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 shrink-0"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span className="hidden sm:inline">Gönder</span>
          </button>
        </form>
      </section>

      {/* Right Column: Quick Commands & Privacy */}
      <aside className="lg:col-span-4 space-y-6">
        <div className="rounded-2xl bg-[#17181a] border border-white/10 p-6">
          <h2 className="text-base font-semibold text-[#ECEDEE]">Hızlı komut taslakları</h2>
          <p className="mt-1 text-xs text-[#9BA1A6]">
            Dokunarak gönder; görev, su, uyku, kilo veya öğün taslağı anında oluşturulur.
          </p>
          <div className="mt-4 space-y-2">
            {EXAMPLE_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={sending}
                onClick={() => void handleSend(cmd)}
                className="w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs text-[#ECEDEE] hover:border-[#ff9f0a] transition-colors"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-[#17181a] border border-white/10 p-6 text-xs text-[#9BA1A6] leading-relaxed space-y-2">
          <h3 className="text-sm font-semibold text-[#ECEDEE]">Gizlilik ve API güvenliği</h3>
          <p>
            Çevrimiçi yapay zeka sağlayıcıları (Gemini, OpenAI, Claude, Groq ve ElevenLabs) yalnızca sunucu tarafı ortam değişkenleri üzerinden çağrılır; API anahtarları tarayıcıya gönderilmez.
          </p>
          <p>
            Ekrandan ayrıldığında veya sekme arka plana geçtiğinde mikrofon hemen kapatılır. Yerel SmolLM2-135M ve Whisper-tiny tamamen tarayıcı içinde çalışır.
          </p>
        </div>
      </aside>
    </div>
  );
};
