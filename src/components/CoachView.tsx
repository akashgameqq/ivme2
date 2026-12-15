import React, { useEffect, useRef, useState } from "react";
import { Check, Mic, MicOff, Send, Volume2, VolumeX, X } from "lucide-react";
import { CoachMessage, MealType, ParsedCommandDraft } from "@/types";
import { parseTurkishCommand } from "@/lib/turkishParser";
import { formatShortTurkishDate, generateId } from "@/lib/dateUtils";

interface CoachViewProps {
  todayKey: string;
  messages: CoachMessage[];
  pendingTasksCount: number;
  todayWaterMl: number;
  dailyWaterGoalMl: number;
  onAddMessage: (msg: CoachMessage) => void;
  onUpdateMessageDraftStatus: (msgId: string, status: "saved" | "cancelled") => void;
  onConfirmDraft: (draft: ParsedCommandDraft) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const EXAMPLE_COMMANDS = [
  "Bugün 8 saat uyudum",
  "500 ml su içtim",
  "Bugün 74.8 kg tartıldım",
  "Öğle yemeği 520 kcal 35g protein",
  "Yarın 09:00 30 dk kitap oku",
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
  messages,
  pendingTasksCount,
  todayWaterMl,
  dailyWaterGoalMl,
  onAddMessage,
  onUpdateMessageDraftStatus,
  onConfirmDraft,
}) => {
  const [input, setInput] = useState("");
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  // Editable draft overrides per message id
  const [editedDrafts, setEditedDrafts] = useState<Record<string, ParsedCommandDraft>>({});

  const stopAndDiscardVoice = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }
    setListening(false);
    setLiveTranscript("");
  };

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        stopAndDiscardVoice();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopAndDiscardVoice();
    };
  }, []);

  const speakTurkish = (text: string) => {
    if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "tr-TR";
    window.speechSynthesis.speak(utterance);
  };

  const handleSend = (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;

    const userMsg: CoachMessage = {
      id: generateId("msg"),
      role: "user",
      text,
      timestamp: new Date().toISOString(),
    };
    onAddMessage(userMsg);
    setInput("");

    const draft = parseTurkishCommand(text, todayKey);
    if (draft) {
      const replyText =
        "Komutunu düzenlenebilir bir kayıt taslağına çevirdim. Değerleri kontrol edip “Kaydı onayla” ile kaydedebilir veya iptal edebilirsin.";
      onAddMessage({
        id: generateId("msg"),
        role: "assistant",
        text: replyText,
        timestamp: new Date().toISOString(),
        draft,
        draftStatus: "pending",
      });
      speakTurkish(replyText);
      return;
    }

    const lower = text.toLocaleLowerCase("tr-TR");
    let reply = `Bugün bekleyen ${pendingTasksCount} görevin ve ${todayWaterMl} / ${dailyWaterGoalMl} ml su kaydın var. İstersen “Bugün 7.5 saat uyudum” veya “300 ml su içtim” yazarak hızlı taslak oluşturabilirsin.`;
    if (lower.includes("motiv") || lower.includes("odak") || lower.includes("başla")) {
      reply =
        "En küçük somut adımla başlamak ivmeyi başlatır. Bugün listesinden tek bir 15–25 dakikalık görev seçip Odak modunu açabilirsin.";
    } else if (lower.includes("uyku")) {
      reply =
        "Manuel uyku kaydı için örneğin “Bugün 8 saat uyudum” yazabilirsin; düzenleyip onaylamadan kayıt eklenmez.";
    }

    onAddMessage({
      id: generateId("msg"),
      role: "assistant",
      text: reply,
      timestamp: new Date().toISOString(),
    });
    speakTurkish(reply);
  };

  const handleToggleVoice = () => {
    if (listening) {
      const finalChunk = liveTranscript.trim();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors
        }
        recognitionRef.current = null;
      }
      setListening(false);
      setLiveTranscript("");
      if (finalChunk) {
        setInput((prev) => (prev ? `${prev} ${finalChunk}` : finalChunk));
      }
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNotice("Bu tarayıcı konuşma tanımayı desteklemiyor; metinle devam edebilirsin.");
      return;
    }

    setVoiceNotice(null);
    const recognition = new Ctor();
    recognition.lang = "tr-TR";
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        const item = event.results[i]?.[0]?.transcript;
        if (item) parts.push(item);
      }
      setLiveTranscript(parts.join(" ").trim());
    };

    recognition.onerror = () => {
      setVoiceNotice("Mikrofon başlatılamadı veya izin verilmedi.");
      stopAndDiscardVoice();
    };

    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      setLiveTranscript((current) => {
        const cleaned = current.trim();
        if (cleaned) {
          setInput((prev) => (prev ? `${prev} ${cleaned}` : cleaned));
        }
        return "";
      });
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setVoiceNotice("Mikrofon oturumu başlatılamadı.");
      stopAndDiscardVoice();
    }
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Chat & Draft Panel */}
      <section className="lg:col-span-8 rounded-2xl bg-[#17181a] border border-white/10 p-6 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <h1 className="text-xl font-semibold text-[#ECEDEE]">Koç ve akıllı taslak</h1>
            <p className="mt-0.5 text-xs text-[#9BA1A6]">
              Kural tabanlı Türkçe komut ayrıştırıcı · Onaylamadan otomatik kayıt oluşturulmaz
            </p>
          </div>

          <button
            type="button"
            onClick={() => setTtsEnabled((v) => !v)}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              ttsEnabled
                ? "bg-[#ff9f0a]/15 border-[#ff9f0a]/40 text-[#ff9f0a]"
                : "bg-[#0f0e0f] border-white/10 text-[#9BA1A6] hover:text-[#ECEDEE]"
            }`}
          >
            {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{ttsEnabled ? "Sesli yanıt açık" : "Sesli yanıt kapalı"}</span>
          </button>
        </div>

        {/* Message List */}
        <div className="mt-4 space-y-4 max-h-[520px] overflow-y-auto pr-1">
          {messages.map((msg) => {
            const draft = getDraft(msg);
            const isUser = msg.role === "user";

            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? "bg-[#ff9f0a] text-[#0f0e0f] font-medium"
                      : "bg-[#0f0e0f] border border-white/10 text-[#ECEDEE]"
                  }`}
                >
                  {msg.text}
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

                    {/* Editable fields by kind */}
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

                    {/* Confirm / Cancel Controls */}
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
        </div>

        {(listening || voiceNotice) && (
          <div className="mt-3 rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 py-2.5 text-xs text-[#9BA1A6]">
            {listening ? (
              <span>
                Dinleniyor: <strong className="text-[#ECEDEE]">{liveTranscript || "..."}</strong>
              </span>
            ) : (
              <span>{voiceNotice}</span>
            )}
          </div>
        )}

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(input);
          }}
          className="mt-5 pt-4 border-t border-white/10 flex items-center gap-2"
        >
          <button
            type="button"
            disabled={!speechSupported}
            onClick={handleToggleVoice}
            title={
              speechSupported
                ? listening
                  ? "Dinlemeyi durdur"
                  : "Tarayıcı mikrofonu ile Türkçe dikte"
                : "Tarayıcı ses tanımayı desteklemiyor"
            }
            aria-label={listening ? "Mikrofonu kapat" : "Mikrofonu aç"}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
              !speechSupported
                ? "bg-[#0f0e0f] border-white/5 text-[#687076] cursor-not-allowed"
                : listening
                  ? "bg-[#ff9f0a]/20 border-[#ff9f0a] text-[#ff9f0a]"
                  : "bg-[#0f0e0f] border-white/10 text-[#9BA1A6] hover:text-[#ECEDEE]"
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Örn. Bugün 8 saat uyudum veya 500 ml su içtim"
            className="flex-1 min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-4 text-sm text-[#ECEDEE] placeholder:text-[#687076] focus:outline-none focus:border-[#ff9f0a]"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] font-semibold text-sm hover:bg-[#ffb340] transition-colors inline-flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>Gönder</span>
          </button>
        </form>
      </section>

      {/* Right Column: Supported Commands & Runtime Notice */}
      <aside className="lg:col-span-4 space-y-6">
        <div className="rounded-2xl bg-[#17181a] border border-white/10 p-6">
          <h2 className="text-base font-semibold text-[#ECEDEE]">Hızlı komut örnekleri</h2>
          <p className="mt-1 text-xs text-[#9BA1A6]">
            Dokunarak mesaj kutusuna gönderebilirsin; her komut önce taslak olarak açılır.
          </p>
          <div className="mt-4 space-y-2">
            {EXAMPLE_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => handleSend(cmd)}
                className="w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs text-[#ECEDEE] hover:border-[#ff9f0a] transition-colors"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-[#17181a] border border-white/10 p-6 text-xs text-[#9BA1A6] leading-relaxed space-y-2">
          <h3 className="text-sm font-semibold text-[#ECEDEE]">Ses ve gizlilik sınırı</h3>
          <p>
            Ekrandan ayrıldığında veya sekme arka plana geçtiğinde mikrofon hemen kapatılır ve bekleyen dikte metni atılır.
          </p>
          <p>
            Cihaz içi Whisper ses tanıma, llama.rn yerel model çıkarımı ve Health Connect özellikleri yalnızca yerel Android/iOS derlemelerinde çalışır.
          </p>
        </div>
      </aside>
    </div>
  );
};
