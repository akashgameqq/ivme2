import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, ImagePlus, Loader2, RefreshCw, Sparkles, VideoOff, X } from "lucide-react";
import {
  CloudProviderId,
  CloudProviderStatus,
  MealEntry,
  MealType,
  NutritionEstimateResult,
  ProvidersLoadState,
} from "@/types";
import { analyzeMealPhoto, compressImageBlobToJpegBase64 } from "@/lib/aiApiClient";

interface MealScannerModalProps {
  open: boolean;
  selectedDate: string;
  cloudProviders: CloudProviderStatus[];
  providersLoadState: ProvidersLoadState;
  onRetryProviders: () => void;
  visionProvider: CloudProviderId;
  onChangeVisionProvider: (provider: CloudProviderId) => void;
  onClose: () => void;
  onSaveMeal: (entry: Omit<MealEntry, "id">) => void;
}

const CONFIDENCE_LABELS: Record<string, string> = {
  yuksek: "Yüksek güven",
  orta: "Orta güven",
  dusuk: "Düşük güven",
};

async function requestCameraStreamWithFallback(): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false },
    { video: { facingMode: { ideal: "environment" } }, audio: false },
    { video: true, audio: false },
  ];
  let lastError: unknown = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = err instanceof DOMException ? err.name : "";
      // İzin reddedildiyse fallback denemek anlamsız; doğrudan yukarı taşı.
      if (name === "NotAllowedError" || name === "SecurityError") throw err;
    }
  }
  throw lastError ?? new Error("Kamera açılamadı.");
}

function describeCameraError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError") {
    return "Kamera izni verilmedi. Ayarlar > Uygulamalar > İvme > İzinler bölümünden kameraya izin verip tekrar deneyin.";
  }
  if (name === "NotFoundError") return "Bu cihazda kullanılabilir bir kamera bulunamadı.";
  if (name === "NotReadableError") {
    return "Kamera başka bir uygulama tarafından kullanılıyor. Diğer uygulamayı kapatıp tekrar deneyin.";
  }
  if (name === "OverconstrainedError") {
    return "Kamera bu ayarlarla açılamadı. Aşağıdaki fotoğraf seçeneğini kullanabilirsiniz.";
  }
  if (name === "SecurityError") return "Güvenlik nedeniyle kamera açılamadı.";
  const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
  return `Kamera açılamadı${detail}. Fotoğraf seçmeyi deneyin.`;
}

const FALLBACK_VISION_PROVIDERS: { id: CloudProviderId; label: string }[] = [
  { id: "gemini", label: "Google Gemini" },
  { id: "openai", label: "OpenAI GPT" },
  { id: "anthropic", label: "Anthropic Claude" },
  { id: "groq", label: "Groq Vision" },
];

export const MealScannerModal: React.FC<MealScannerModalProps> = ({
  open,
  selectedDate,
  cloudProviders,
  providersLoadState,
  onRetryProviders,
  visionProvider,
  onChangeVisionProvider,
  onClose,
  onSaveMeal,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [cameraStalled, setCameraStalled] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("image/jpeg");
  const [userNote, setUserNote] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [estimate, setEstimate] = useState<NutritionEstimateResult | null>(null);
  const [foodName, setFoodName] = useState("");
  const [mealType, setMealType] = useState<MealType>("ogle");
  const [grams, setGrams] = useState("250");
  const [kcal, setKcal] = useState("0");
  const [protein, setProtein] = useState("0");
  const [carbs, setCarbs] = useState("0");
  const [fat, setFat] = useState("0");

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setVideoReady(false);
    setCameraStalled(false);
  }, []);

  const resetAll = useCallback(() => {
    stopCameraStream();
    setPreviewUrl(null);
    setImageBase64(null);
    setUserNote("");
    setAnalyzing(false);
    setErrorMsg(null);
    setEstimate(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [stopCameraStream]);

  useEffect(() => {
    if (!open) {
      resetAll();
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        stopCameraStream();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibility);
      stopCameraStream();
    };
  }, [open, onClose, resetAll, stopCameraStream]);

  useEffect(() => {
    if (!cameraActive) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    const tryPlay = () => {
      // autoplay/politika reddi sessizce geçmesin: loadedmetadata'da tekrar dene.
      void video.play().catch(() => undefined);
    };
    tryPlay();
    video.addEventListener("loadedmetadata", tryPlay);

    // Kamera açıldı ama kareler gelmiyorsa (izin kör, sensör kapalı, başka
    // uygulama tutuyor) siyah kutu yerine görünür hata göster.
    let settled = video.videoWidth > 0;
    const poll = window.setInterval(() => {
      if (video.videoWidth > 0) {
        settled = true;
        setVideoReady(true);
        setCameraStalled(false);
      }
    }, 400);
    const watchdog = window.setTimeout(() => {
      if (!settled && video.videoWidth === 0) setCameraStalled(true);
    }, 6000);

    return () => {
      video.removeEventListener("loadedmetadata", tryPlay);
      window.clearInterval(poll);
      window.clearTimeout(watchdog);
    };
  }, [cameraActive]);

  if (!open) return null;

  const visionOptions = FALLBACK_VISION_PROVIDERS.map((item) => {
    const serverInfo = cloudProviders.find((p) => p.id === item.id);
    return {
      id: item.id,
      label: serverInfo?.label ?? item.label,
      configured: serverInfo?.configured ?? false,
    };
  });

  const handleStartLiveCamera = async () => {
    setErrorMsg(null);
    setCameraStalled(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Bu tarayıcı canlı kamera erişimini desteklemiyor; fotoğraf seçmeyi deneyin.");
      return;
    }
    setCameraStarting(true);
    try {
      stopCameraStream();
      const stream = await requestCameraStreamWithFallback();
      stream.getVideoTracks().forEach((track) => {
        track.addEventListener("ended", () => {
          setErrorMsg(
            "Kamera görüntüsü kesildi. Başka bir uygulama kamerayı kullanıyor olabilir.",
          );
          stopCameraStream();
        });
      });
      streamRef.current = stream;
      setPreviewUrl(null);
      setImageBase64(null);
      setEstimate(null);
      setCameraActive(true);
    } catch (err) {
      setErrorMsg(describeCameraError(err));
      stopCameraStream();
    } finally {
      setCameraStarting(false);
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setErrorMsg("Kamera görüntüsü henüz hazır değil.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.9),
    );
    stopCameraStream();
    if (!blob) {
      setErrorMsg("Kare yakalanamadı.");
      return;
    }
    try {
      const compressed = await compressImageBlobToJpegBase64(blob, 1024);
      setPreviewUrl(compressed.previewUrl);
      setImageBase64(compressed.base64);
      setMimeType(compressed.mimeType);
      setEstimate(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Görsel işlenemedi.");
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCameraStream();
    setErrorMsg(null);
    setEstimate(null);
    try {
      const compressed = await compressImageBlobToJpegBase64(file, 1024);
      setPreviewUrl(compressed.previewUrl);
      setImageBase64(compressed.base64);
      setMimeType(compressed.mimeType);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Fotoğraf yüklenemedi.");
    }
  };

  const applyNutritionFields = (item: {
    name: string;
    mealType?: MealType;
    grams: number;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
  }) => {
    setFoodName(item.name);
    if (item.mealType) setMealType(item.mealType);
    setGrams(String(Math.max(1, Math.round(item.grams))));
    setKcal(String(Math.max(0, Math.round(item.kcal))));
    setProtein(String(Math.max(0, Math.round(item.protein))));
    setCarbs(String(Math.max(0, Math.round(item.carbs))));
    setFat(String(Math.max(0, Math.round(item.fat))));
  };

  const handleAnalyze = async () => {
    if (!imageBase64) return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const result = await analyzeMealPhoto({
        provider: visionProvider,
        imageBase64,
        mimeType,
        note: userNote.trim() || undefined,
      });
      setEstimate(result);
      applyNutritionFields({
        name: result.foodName,
        mealType: result.mealType,
        grams: result.grams,
        kcal: result.kcal,
        protein: result.protein,
        carbs: result.carbs,
        fat: result.fat,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Kalori tahmini alınamadı.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!foodName.trim()) return;
    onSaveMeal({
      date: selectedDate,
      name: foodName.trim(),
      mealType,
      grams: Math.max(1, Number(grams) || 100),
      kcal: Math.max(0, Number(kcal) || 0),
      protein: Math.max(0, Number(protein) || 0),
      carbs: Math.max(0, Number(carbs) || 0),
      fat: Math.max(0, Number(fat) || 0),
      isEstimated: true,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kamera ile öğün kalori analizi"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#17181a] border border-white/10 p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <h2 className="text-lg font-semibold text-[#ECEDEE]">Kamera ile öğün tara</h2>
            <p className="mt-0.5 text-xs text-[#9BA1A6]">
              Yemek fotoğrafından yaklaşık kalori ve makro tahmini alın; onaylamadan kaydedilmez.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9BA1A6] hover:text-[#ECEDEE] hover:bg-white/5 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Provider & Capture Controls */}
        <div className="space-y-3">
          <div>
            <label htmlFor="vision-provider" className="block text-xs text-[#9BA1A6] mb-1.5">
              Görsel analiz yapay zekası
            </label>
            <select
              id="vision-provider"
              value={visionProvider}
              onChange={(e) => onChangeVisionProvider(e.target.value as CloudProviderId)}
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] focus:outline-none focus:border-[#ff9f0a]"
            >
              {visionOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} (
                  {providersLoadState === "loading"
                    ? "Kontrol ediliyor..."
                    : providersLoadState === "unavailable"
                      ? "Sunucu bağlantısı yok"
                      : opt.configured
                        ? "Hazır"
                        : "Sunucu anahtarı gerekli"}
                  )
                </option>
              ))}
            </select>
            {providersLoadState === "unavailable" && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[#0f0e0f] border border-white/10 px-3 py-2 text-xs text-[#9BA1A6]">
                <span>Sunucu API bağlantısı şu an kurulamadı.</span>
                <button
                  type="button"
                  onClick={onRetryProviders}
                  className="text-[#ff9f0a] font-medium hover:underline whitespace-nowrap shrink-0"
                >
                  Tekrar kontrol et
                </button>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={cameraActive ? stopCameraStream : handleStartLiveCamera}
              disabled={cameraStarting}
              className="min-h-[44px] px-4 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {cameraActive ? <VideoOff className="w-4 h-4 text-[#F87171]" /> : <Camera className="w-4 h-4 text-[#ff9f0a]" />}
              <span>
                {cameraActive ? "Kamerayı kapat" : cameraStarting ? "Kamera açılıyor..." : "Canlı kamera aç"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ImagePlus className="w-4 h-4 text-[#38BDF8]" />
              <span>Fotoğraf çek veya seç</span>
            </button>
          </div>
        </div>

        {/* Live Camera Feed */}
        {cameraActive && (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden bg-black border border-white/10 aspect-video">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
                onLoadedData={() => setVideoReady(true)}
                onCanPlay={() => setVideoReady(true)}
                onPlaying={() => setVideoReady(true)}
                onError={() => setCameraStalled(true)}
              />
              {!videoReady && !cameraStalled && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-[#9BA1A6] text-xs">
                  <Loader2 className="w-5 h-5 animate-spin text-[#ff9f0a]" />
                  <span>Kamera hazırlanıyor...</span>
                </div>
              )}
              {cameraStalled && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black text-center px-5">
                  <VideoOff className="w-6 h-6 text-[#F87171]" />
                  <p className="text-xs text-[#FCA5A5] leading-relaxed">
                    Kamera görüntüsü gelmiyor. Kamera iznini kontrol edin ya da tekrar deneyin.
                  </p>
                  <button
                    type="button"
                    onClick={handleStartLiveCamera}
                    className="min-h-[44px] px-5 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-xs font-semibold hover:bg-[#ffb340] transition-colors"
                  >
                    Tekrar dene
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleCaptureFrame}
              disabled={!videoReady || cameraStalled}
              className="w-full min-h-[44px] rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-sm font-semibold hover:bg-[#ffb340] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Camera className="w-4 h-4" />
              <span>Kareyi yakala</span>
            </button>
          </div>
        )}

        {/* Selected Photo Preview */}
        {previewUrl && (
          <div className="space-y-3">
            <div className="relative rounded-xl overflow-hidden bg-[#0f0e0f] border border-white/10 max-h-60 flex items-center justify-center">
              <img
                src={previewUrl}
                alt="Seçilen yemek fotoğrafı"
                className="w-full max-h-60 object-contain"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                placeholder="İsteğe bağlı not (örn. Yarım porsiyon, zeytinyağlı)"
                className="flex-1 min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] placeholder:text-[#687076]"
              />
              <button
                type="button"
                disabled={analyzing}
                onClick={handleAnalyze}
                className="min-h-[44px] px-4 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-sm font-semibold hover:bg-[#ffb340] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 shrink-0"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analiz ediliyor...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{estimate ? "Tekrar analiz et" : "Kaloriyi hesapla"}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-[#F87171]/10 border border-[#F87171]/30 px-4 py-3 text-xs text-[#FCA5A5]">
            {errorMsg}
          </div>
        )}

        {/* Editable Nutrition Result */}
        {estimate && (
          <form onSubmit={handleConfirmSave} className="rounded-xl bg-[#0f0e0f] border border-[#ff9f0a]/35 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#ff9f0a]">
                Tahmini değer · {estimate.model}
              </span>
              <span className="text-xs text-[#9BA1A6]">
                {CONFIDENCE_LABELS[estimate.confidence] ?? estimate.confidence}
              </span>
            </div>

            {estimate.notes && (
              <p className="text-xs text-[#9BA1A6] leading-relaxed">{estimate.notes}</p>
            )}

            {estimate.alternatives.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-[#9BA1A6]">Alternatif porsiyon/eşleşme seç:</p>
                <div className="flex flex-wrap gap-1.5">
                  {estimate.alternatives.map((alt, idx) => (
                    <button
                      key={`${alt.name}-${idx}`}
                      type="button"
                      onClick={() => applyNutritionFields(alt)}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#17181a] border border-white/10 text-xs text-[#ECEDEE] hover:border-[#ff9f0a] transition-colors font-mono-tabular"
                    >
                      {alt.name} · {alt.kcal} kcal
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[#9BA1A6] mb-1">Yiyecek adı</label>
                <input
                  type="text"
                  required
                  value={foodName}
                  onChange={(e) => setFoodName(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg bg-[#17181a] border border-white/10 px-3 text-sm text-[#ECEDEE]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9BA1A6] mb-1">Öğün</label>
                <select
                  value={mealType}
                  onChange={(e) => setMealType(e.target.value as MealType)}
                  className="w-full min-h-[42px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE]"
                >
                  <option value="kahvalti">Kahvaltı</option>
                  <option value="ogle">Öğle</option>
                  <option value="aksam">Akşam</option>
                  <option value="ara">Ara öğün</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div>
                <label className="block text-[11px] text-[#9BA1A6] mb-1">Porsiyon (g)</label>
                <input
                  type="number"
                  min={1}
                  value={grams}
                  onChange={(e) => setGrams(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9BA1A6] mb-1">Kalori</label>
                <input
                  type="number"
                  min={0}
                  value={kcal}
                  onChange={(e) => setKcal(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9BA1A6] mb-1">Protein (g)</label>
                <input
                  type="number"
                  min={0}
                  value={protein}
                  onChange={(e) => setProtein(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9BA1A6] mb-1">Karb (g)</label>
                <input
                  type="number"
                  min={0}
                  value={carbs}
                  onChange={(e) => setCarbs(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#9BA1A6] mb-1">Yağ (g)</label>
                <input
                  type="number"
                  min={0}
                  value={fat}
                  onChange={(e) => setFat(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null);
                  setImageBase64(null);
                  setEstimate(null);
                }}
                className="min-h-[42px] px-3 rounded-xl border border-white/10 text-xs text-[#9BA1A6] hover:text-[#ECEDEE] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Temizle</span>
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-[#4ADE80] text-[#0f0e0f] text-xs font-semibold hover:bg-[#6ee79a] inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Öğün günlüğüne kaydet</span>
              </button>
            </div>
          </form>
        )}

        <p className="text-[11px] text-[#687076] leading-relaxed">
          Gizlilik: Fotoğraflar yalnızca kalori tahmini için geçici olarak bellekte işlenir; sunucuda veya veritabanında saklanmaz.
        </p>
      </div>
    </div>
  );
};
