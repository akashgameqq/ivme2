import React, { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Droplets, Edit3, Moon, Plus, Scale, Trash2, Utensils } from "lucide-react";
import {
  CloudProviderId,
  CloudProviderStatus,
  MealEntry,
  MealType,
  ProvidersLoadState,
  SleepEntry,
  WaterEntry,
  WeightEntry,
  WellnessGoals,
} from "@/types";
import { formatShortTurkishDate, formatTurkishDate, getCurrentTimeHHMM } from "@/lib/dateUtils";
import { MealScannerModal } from "@/components/MealScannerModal";

interface HealthViewProps {
  todayKey: string;
  weights: WeightEntry[];
  meals: MealEntry[];
  waterLogs: WaterEntry[];
  sleepLogs: SleepEntry[];
  goals: WellnessGoals;
  cloudProviders: CloudProviderStatus[];
  providersLoadState: ProvidersLoadState;
  onRetryProviders: () => void;
  visionProvider: CloudProviderId;
  openScannerSignal?: number;
  onChangeVisionProvider: (provider: CloudProviderId) => void;
  onSaveWeight: (entry: Omit<WeightEntry, "id">, existingId?: string) => void;
  onDeleteWeight: (id: string) => void;
  onSaveMeal: (entry: Omit<MealEntry, "id">, existingId?: string) => void;
  onDeleteMeal: (id: string) => void;
  onAddWater: (date: string, ml: number, time: string) => void;
  onDeleteWater: (id: string) => void;
  onSaveSleep: (entry: Omit<SleepEntry, "id">, existingId?: string) => void;
  onDeleteSleep: (id: string) => void;
  onUpdateGoals: (goals: WellnessGoals) => void;
}

const MEAL_TYPE_LABELS: Record<MealType, string> = {
  kahvalti: "Kahvaltı",
  ogle: "Öğle",
  aksam: "Akşam",
  ara: "Ara öğün",
};

export const HealthView: React.FC<HealthViewProps> = ({
  todayKey,
  weights,
  meals,
  waterLogs,
  sleepLogs,
  goals,
  cloudProviders,
  providersLoadState,
  onRetryProviders,
  visionProvider,
  openScannerSignal,
  onChangeVisionProvider,
  onSaveWeight,
  onDeleteWeight,
  onSaveMeal,
  onDeleteMeal,
  onAddWater,
  onDeleteWater,
  onSaveSleep,
  onDeleteSleep,
  onUpdateGoals,
}) => {
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Sadece SİNYAL ARTTIĞINDA aç: HealthView her sekme geçişinde yeniden
  // mount olduğu için, mount anında sinyal > 0 ise modal istenmeyen şekilde
  // kendiliğinden açılıyordu (Sağlık sekmesindeki "kendiliğinden kamera" hatası).
  const lastScannerSignalRef = useRef(openScannerSignal ?? 0);

  useEffect(() => {
    const prev = lastScannerSignalRef.current;
    const next = openScannerSignal ?? 0;
    lastScannerSignalRef.current = next;
    if (next > prev) {
      setScannerOpen(true);
    }
  }, [openScannerSignal]);

  // Meal form state
  const [editingMealId, setEditingMealId] = useState<string | null>(null);
  const [mealName, setMealName] = useState("");
  const [mealType, setMealType] = useState<MealType>("ogle");
  const [mealGrams, setMealGrams] = useState("250");
  const [mealKcal, setMealKcal] = useState("450");
  const [mealProtein, setMealProtein] = useState("25");
  const [mealCarbs, setMealCarbs] = useState("45");
  const [mealFat, setMealFat] = useState("15");
  const [mealEstimated, setMealEstimated] = useState(true);
  const [showMealForm, setShowMealForm] = useState(false);

  // Custom water
  const [customWaterMl, setCustomWaterMl] = useState("");

  // Weight form state
  const [editingWeightId, setEditingWeightId] = useState<string | null>(null);
  const [weightKg, setWeightKg] = useState("");
  const [weightDate, setWeightDate] = useState(todayKey);
  const [weightNote, setWeightNote] = useState("");
  const [targetWeightInput, setTargetWeightInput] = useState(
    goals.targetWeightKg != null ? String(goals.targetWeightKg) : "",
  );

  useEffect(() => {
    setTargetWeightInput(goals.targetWeightKg != null ? String(goals.targetWeightKg) : "");
  }, [goals.targetWeightKg]);

  // Manual sleep form state
  const [editingSleepId, setEditingSleepId] = useState<string | null>(null);
  const [sleepHours, setSleepHours] = useState("7.5");
  const [sleepNote, setSleepNote] = useState("");

  // Daily filtered records
  const dayMeals = useMemo(
    () => meals.filter((m) => m.date === selectedDate),
    [meals, selectedDate],
  );
  const dayWater = useMemo(
    () => waterLogs.filter((w) => w.date === selectedDate),
    [waterLogs, selectedDate],
  );
  const daySleeps = useMemo(
    () => sleepLogs.filter((s) => s.date === selectedDate),
    [sleepLogs, selectedDate],
  );

  const mealTotals = useMemo(() => {
    return dayMeals.reduce(
      (acc, m) => ({
        kcal: acc.kcal + m.kcal,
        protein: acc.protein + m.protein,
        carbs: acc.carbs + m.carbs,
        fat: acc.fat + m.fat,
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    );
  }, [dayMeals]);

  const totalWaterMl = useMemo(
    () => dayWater.reduce((sum, w) => sum + w.ml, 0),
    [dayWater],
  );

  const sortedWeights = useMemo(
    () => [...weights].sort((a, b) => b.date.localeCompare(a.date)),
    [weights],
  );
  const chartWeights = useMemo(
    () => [...weights].sort((a, b) => a.date.localeCompare(b.date)).slice(-10),
    [weights],
  );

  const latestWeight = sortedWeights[0] ?? null;
  const weightDiff =
    latestWeight && goals.targetWeightKg != null
      ? Math.round((latestWeight.kg - goals.targetWeightKg) * 10) / 10
      : null;

  // SVG chart coordinates
  const chartGeometry = useMemo(() => {
    if (chartWeights.length < 2) return null;
    const minKg = Math.min(...chartWeights.map((w) => w.kg)) - 0.5;
    const maxKg = Math.max(...chartWeights.map((w) => w.kg)) + 0.5;
    const span = Math.max(1, maxKg - minKg);
    const width = 420;
    const height = 140;
    const padX = 20;
    const padY = 18;
    const points = chartWeights.map((w, idx) => {
      const x = padX + (idx / (chartWeights.length - 1)) * (width - padX * 2);
      const y = height - padY - ((w.kg - minKg) / span) * (height - padY * 2);
      return { x, y, entry: w };
    });
    const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");
    return { width, height, points, polyline };
  }, [chartWeights]);

  const resetMealForm = () => {
    setEditingMealId(null);
    setMealName("");
    setMealType("ogle");
    setMealGrams("250");
    setMealKcal("450");
    setMealProtein("25");
    setMealCarbs("45");
    setMealFat("15");
    setMealEstimated(true);
    setShowMealForm(false);
  };

  const handleMealSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealName.trim()) return;
    onSaveMeal(
      {
        date: selectedDate,
        name: mealName.trim(),
        mealType,
        grams: Math.max(1, Number(mealGrams) || 100),
        kcal: Math.max(0, Number(mealKcal) || 0),
        protein: Math.max(0, Number(mealProtein) || 0),
        carbs: Math.max(0, Number(mealCarbs) || 0),
        fat: Math.max(0, Number(mealFat) || 0),
        isEstimated: mealEstimated,
      },
      editingMealId ?? undefined,
    );
    resetMealForm();
  };

  const startEditMeal = (m: MealEntry) => {
    setEditingMealId(m.id);
    setMealName(m.name);
    setMealType(m.mealType);
    setMealGrams(String(m.grams));
    setMealKcal(String(m.kcal));
    setMealProtein(String(m.protein));
    setMealCarbs(String(m.carbs));
    setMealFat(String(m.fat));
    setMealEstimated(m.isEstimated);
    setShowMealForm(true);
  };

  const handleWeightSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedKg = Number(weightKg.replace(",", "."));
    if (!Number.isFinite(parsedKg) || parsedKg < 25 || parsedKg > 350) return;
    onSaveWeight(
      {
        date: weightDate,
        kg: Math.round(parsedKg * 10) / 10,
        note: weightNote.trim() || undefined,
      },
      editingWeightId ?? undefined,
    );
    setEditingWeightId(null);
    setWeightKg("");
    setWeightNote("");
    setWeightDate(selectedDate);
  };

  const handleTargetWeightSave = () => {
    if (!targetWeightInput.trim()) {
      onUpdateGoals({ ...goals, targetWeightKg: null });
      return;
    }
    const val = Number(targetWeightInput.replace(",", "."));
    if (Number.isFinite(val) && val >= 25 && val <= 350) {
      onUpdateGoals({ ...goals, targetWeightKg: Math.round(val * 10) / 10 });
    }
  };

  const handleSleepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const hrs = Number(sleepHours.replace(",", "."));
    if (!Number.isFinite(hrs) || hrs <= 0 || hrs > 24) return;
    onSaveSleep(
      {
        date: selectedDate,
        hours: Math.round(hrs * 10) / 10,
        note: sleepNote.trim() || undefined,
      },
      editingSleepId ?? undefined,
    );
    setEditingSleepId(null);
    setSleepHours("7.5");
    setSleepNote("");
  };

  const waterPercent = Math.min(100, Math.round((totalWaterMl / Math.max(1, goals.dailyWaterMl)) * 100));
  const kcalPercent = Math.min(100, Math.round((mealTotals.kcal / Math.max(1, goals.dailyKcal)) * 100));

  return (
    <div className="space-y-6">
      {/* Header & Date Selector */}
      <div className="rounded-2xl bg-[#17181a] border border-white/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#ECEDEE]">Sağlık ve beslenme</h1>
          <p className="mt-1 text-sm text-[#9BA1A6]">
            {formatTurkishDate(selectedDate)} · Öğün, su, kilo ve manuel uyku takibi
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="health-date" className="text-xs text-[#9BA1A6] whitespace-nowrap">
            Seçili gün:
          </label>
          <input
            id="health-date"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              setWeightDate(e.target.value);
            }}
            className="min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 py-2 text-sm text-[#ECEDEE] font-mono-tabular focus:outline-none focus:border-[#ff9f0a]"
          />
        </div>
      </div>

      {/* Calories, Macros & Water Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Calories & Macros */}
        <section className="lg:col-span-7 rounded-2xl bg-[#17181a] border border-white/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <Utensils className="w-5 h-5 text-[#ff9f0a]" />
              <div>
                <h2 className="text-lg font-semibold text-[#ECEDEE]">Kalori ve makrolar</h2>
                <p className="text-xs text-[#9BA1A6]">
                  Hedef: <span className="font-mono-tabular">{goals.dailyKcal} kcal</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0f0e0f] border border-[#ff9f0a]/45 text-[#ff9f0a] text-xs font-semibold hover:bg-[#ff9f0a]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                <span>Kamera ile öğün tara</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (showMealForm) resetMealForm();
                  else setShowMealForm(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-xs font-semibold hover:bg-[#ffb340] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{showMealForm ? "Formu kapat" : "Öğün ekle"}</span>
              </button>
            </div>
          </div>

          {/* Macro Summary Bars */}
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#0f0e0f] border border-white/10 p-3.5">
              <p className="text-xs text-[#9BA1A6]">Kalori</p>
              <p className="mt-1 text-lg font-semibold font-mono-tabular text-[#ECEDEE]">
                {mealTotals.kcal}
                <span className="text-xs font-normal text-[#9BA1A6]"> / {goals.dailyKcal}</span>
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-[#ff9f0a]" style={{ width: `${kcalPercent}%` }} />
              </div>
            </div>

            <div className="rounded-xl bg-[#0f0e0f] border border-white/10 p-3.5">
              <p className="text-xs text-[#9BA1A6]">Protein</p>
              <p className="mt-1 text-lg font-semibold font-mono-tabular text-[#ECEDEE]">
                {mealTotals.protein}g
                <span className="text-xs font-normal text-[#9BA1A6]"> / {goals.dailyProtein}g</span>
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#4ADE80]"
                  style={{
                    width: `${Math.min(100, Math.round((mealTotals.protein / Math.max(1, goals.dailyProtein)) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#0f0e0f] border border-white/10 p-3.5">
              <p className="text-xs text-[#9BA1A6]">Karbonhidrat</p>
              <p className="mt-1 text-lg font-semibold font-mono-tabular text-[#ECEDEE]">
                {mealTotals.carbs}g
                <span className="text-xs font-normal text-[#9BA1A6]"> / {goals.dailyCarbs}g</span>
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#38BDF8]"
                  style={{
                    width: `${Math.min(100, Math.round((mealTotals.carbs / Math.max(1, goals.dailyCarbs)) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#0f0e0f] border border-white/10 p-3.5">
              <p className="text-xs text-[#9BA1A6]">Yağ</p>
              <p className="mt-1 text-lg font-semibold font-mono-tabular text-[#ECEDEE]">
                {mealTotals.fat}g
                <span className="text-xs font-normal text-[#9BA1A6]"> / {goals.dailyFat}g</span>
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#FBBF24]"
                  style={{
                    width: `${Math.min(100, Math.round((mealTotals.fat / Math.max(1, goals.dailyFat)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {showMealForm && (
            <form onSubmit={handleMealSubmit} className="mt-5 p-4 rounded-xl bg-[#0f0e0f] border border-white/10 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#9BA1A6] mb-1">Yiyecek adı</label>
                  <input
                    type="text"
                    required
                    value={mealName}
                    onChange={(e) => setMealName(e.target.value)}
                    placeholder="Örn. Izgara somon ve salata"
                    className="w-full min-h-[42px] rounded-lg bg-[#17181a] border border-white/10 px-3 text-sm text-[#ECEDEE]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#9BA1A6] mb-1">Öğün</label>
                  <select
                    value={mealType}
                    onChange={(e) => setMealType(e.target.value as MealType)}
                    className="w-full min-h-[42px] rounded-lg bg-[#17181a] border border-white/10 px-3 text-sm text-[#ECEDEE]"
                  >
                    <option value="kahvalti">Kahvaltı</option>
                    <option value="ogle">Öğle</option>
                    <option value="aksam">Akşam</option>
                    <option value="ara">Ara öğün</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-xs text-[#9BA1A6] mb-1">Porsiyon (g)</label>
                  <input
                    type="number"
                    min={1}
                    value={mealGrams}
                    onChange={(e) => setMealGrams(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#9BA1A6] mb-1">Kalori</label>
                  <input
                    type="number"
                    min={0}
                    value={mealKcal}
                    onChange={(e) => setMealKcal(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#9BA1A6] mb-1">Protein (g)</label>
                  <input
                    type="number"
                    min={0}
                    value={mealProtein}
                    onChange={(e) => setMealProtein(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#9BA1A6] mb-1">Karb (g)</label>
                  <input
                    type="number"
                    min={0}
                    value={mealCarbs}
                    onChange={(e) => setMealCarbs(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#9BA1A6] mb-1">Yağ (g)</label>
                  <input
                    type="number"
                    min={0}
                    value={mealFat}
                    onChange={(e) => setMealFat(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#9BA1A6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mealEstimated}
                    onChange={(e) => setMealEstimated(e.target.checked)}
                    className="rounded border-white/20 bg-[#17181a] text-[#ff9f0a]"
                  />
                  <span>Tahmini besin değeri olarak işaretle</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetMealForm}
                    className="min-h-[40px] px-3 py-1.5 text-xs text-[#9BA1A6] hover:text-[#ECEDEE]"
                  >
                    İptal
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#ff9f0a] text-[#0f0e0f] text-xs font-semibold"
                  >
                    {editingMealId ? "Güncelle" : "Öğünü kaydet"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Meal List */}
          {dayMeals.length === 0 ? (
            <p className="mt-6 text-sm text-[#9BA1A6]">
              {formatShortTurkishDate(selectedDate)} için kayıtlı öğün yok.
            </p>
          ) : (
            <ul className="mt-5 divide-y divide-white/10">
              {dayMeals.map((m) => (
                <li key={m.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#ECEDEE]">{m.name}</p>
                    <p className="mt-0.5 text-xs text-[#9BA1A6] font-mono-tabular">
                      {MEAL_TYPE_LABELS[m.mealType]} · {m.grams} g · {m.kcal} kcal · P {m.protein}g / K {m.carbs}g / Y {m.fat}g
                      {m.isEstimated ? " · Tahmini değer" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditMeal(m)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#9BA1A6] hover:text-[#ECEDEE]"
                      aria-label={`${m.name} düzenle`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMeal(m.id)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#687076] hover:text-[#F87171]"
                      aria-label={`${m.name} sil`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Water Tracking */}
        <section className="lg:col-span-5 rounded-2xl bg-[#17181a] border border-white/10 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 pb-4 border-b border-white/10">
              <Droplets className="w-5 h-5 text-[#38BDF8]" />
              <div>
                <h2 className="text-lg font-semibold text-[#ECEDEE]">Su takibi</h2>
                <p className="text-xs text-[#9BA1A6] font-mono-tabular">
                  {totalWaterMl} ml / {goals.dailyWaterMl} ml (%{waterPercent})
                </p>
              </div>
            </div>

            <div className="mt-4 h-2.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#38BDF8] transition-all duration-300"
                style={{ width: `${waterPercent}%` }}
              />
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2">
              {[200, 300, 500].map((ml) => (
                <button
                  key={ml}
                  type="button"
                  onClick={() => onAddWater(selectedDate, ml, getCurrentTimeHHMM())}
                  className="min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 text-sm font-medium font-mono-tabular text-[#ECEDEE] hover:border-[#38BDF8] transition-colors"
                >
                  +{ml} ml
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const ml = Number(customWaterMl);
                if (ml > 0 && ml <= 5000) {
                  onAddWater(selectedDate, Math.round(ml), getCurrentTimeHHMM());
                  setCustomWaterMl("");
                }
              }}
              className="mt-3 flex items-center gap-2"
            >
              <input
                type="number"
                min={50}
                max={5000}
                step={50}
                value={customWaterMl}
                onChange={(e) => setCustomWaterMl(e.target.value)}
                placeholder="Özel miktar (ml)"
                className="flex-1 min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular placeholder:text-[#687076]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#0f0e0f] border border-white/10 text-sm font-medium text-[#38BDF8] hover:border-[#38BDF8] transition-colors"
              >
                Ekle
              </button>
            </form>

            {dayWater.length > 0 && (
              <ul className="mt-5 divide-y divide-white/10 max-h-44 overflow-y-auto">
                {dayWater.map((w) => (
                  <li key={w.id} className="py-2 flex items-center justify-between text-xs">
                    <span className="font-mono-tabular text-[#ECEDEE]">
                      {w.ml} ml · <span className="text-[#9BA1A6]">{w.time}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteWater(w.id)}
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center text-[#687076] hover:text-[#F87171]"
                      aria-label="Su kaydını sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Weight Trend & Manual Sleep Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Weight Section */}
        <section className="lg:col-span-7 rounded-2xl bg-[#17181a] border border-white/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <Scale className="w-5 h-5 text-[#ff9f0a]" />
              <div>
                <h2 className="text-lg font-semibold text-[#ECEDEE]">Kilo ve vücut eğilimi</h2>
                <p className="text-xs text-[#9BA1A6]">
                  {latestWeight
                    ? `Son ölçüm: ${latestWeight.kg} kg (${formatShortTurkishDate(latestWeight.date)})`
                    : "Henüz kilo ölçümü yok"}
                  {weightDiff !== null && (
                    <>
                      {" · "}
                      {weightDiff === 0
                        ? "Hedef kiloya ulaşıldı"
                        : weightDiff > 0
                          ? `Hedefe ${weightDiff} kg kaldı`
                          : `Hedefin ${Math.abs(weightDiff)} kg altında`}
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="target-weight" className="text-xs text-[#9BA1A6]">
                Hedef (kg):
              </label>
              <input
                id="target-weight"
                type="text"
                value={targetWeightInput}
                onChange={(e) => setTargetWeightInput(e.target.value)}
                onBlur={handleTargetWeightSave}
                placeholder="Örn. 72.5"
                className="w-20 min-h-[38px] rounded-lg bg-[#0f0e0f] border border-white/10 px-2.5 text-sm text-[#ECEDEE] font-mono-tabular"
              />
            </div>
          </div>

          {chartGeometry ? (
            <div className="mt-4 rounded-xl bg-[#0f0e0f] border border-white/10 p-4">
              <svg
                viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                className="w-full h-36 overflow-visible"
                role="img"
                aria-label="Kilo eğilimi grafiği"
              >
                <polyline
                  fill="none"
                  stroke="#ff9f0a"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chartGeometry.polyline}
                />
                {chartGeometry.points.map((pt) => (
                  <g key={pt.entry.id}>
                    <circle cx={pt.x} cy={pt.y} r="4" fill="#ff9f0a" />
                    <text
                      x={pt.x}
                      y={pt.y - 10}
                      textAnchor="middle"
                      fill="#ECEDEE"
                      fontSize="10"
                      className="font-mono-tabular"
                    >
                      {pt.entry.kg}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          ) : (
            <p className="mt-4 text-xs text-[#9BA1A6]">
              Eğilim grafiği için en az 2 kilo ölçümü ekleyin.
            </p>
          )}

          <form onSubmit={handleWeightSubmit} className="mt-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="Kilo (kg)"
              className="min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
            <input
              type="date"
              required
              value={weightDate}
              onChange={(e) => setWeightDate(e.target.value)}
              className="min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
            <input
              type="text"
              value={weightNote}
              onChange={(e) => setWeightNote(e.target.value)}
              placeholder="Not (isteğe bağlı)"
              className="min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE]"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-sm font-semibold hover:bg-[#ffb340] transition-colors"
            >
              {editingWeightId ? "Güncelle" : "Ölçüm ekle"}
            </button>
          </form>

          <ul className="mt-4 divide-y divide-white/10 max-h-48 overflow-y-auto">
            {sortedWeights.map((w) => (
              <li key={w.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-semibold font-mono-tabular text-[#ECEDEE]">{w.kg} kg</span>
                  <span className="mx-2 text-[#687076]">·</span>
                  <span className="text-xs text-[#9BA1A6] font-mono-tabular">
                    {formatShortTurkishDate(w.date)}
                  </span>
                  {w.note && <span className="ml-2 text-xs text-[#9BA1A6]">· {w.note}</span>}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWeightId(w.id);
                      setWeightKg(String(w.kg));
                      setWeightDate(w.date);
                      setWeightNote(w.note ?? "");
                    }}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#9BA1A6] hover:text-[#ECEDEE]"
                    aria-label="Kilo ölçümünü düzenle"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteWeight(w.id)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#687076] hover:text-[#F87171]"
                    aria-label="Kilo ölçümünü sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-3 text-xs text-[#687076]">
            Bu kayıtlar kişisel takip amaçlıdır; tıbbi tanı veya tedavi iddiası taşımaz.
          </p>
        </section>

        {/* Manual Sleep Log (Separate from Health Connect) */}
        <section className="lg:col-span-5 rounded-2xl bg-[#17181a] border border-white/10 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 pb-4 border-b border-white/10">
              <Moon className="w-5 h-5 text-[#ff9f0a]" />
              <div>
                <h2 className="text-lg font-semibold text-[#ECEDEE]">Manuel uyku günlüğü</h2>
                <p className="text-xs text-[#9BA1A6]">
                  Hedef: <span className="font-mono-tabular">{goals.dailySleepHours} saat</span> · Seçili gün: {formatShortTurkishDate(selectedDate)}
                </p>
              </div>
            </div>

            <form onSubmit={handleSleepSubmit} className="mt-4 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <input
                  type="text"
                  required
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                  placeholder="Saat (örn. 7.5)"
                  className="w-28 min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
                />
                <input
                  type="text"
                  value={sleepNote}
                  onChange={(e) => setSleepNote(e.target.value)}
                  placeholder="Kısa not (isteğe bağlı)"
                  className="flex-1 min-h-[42px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE]"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-sm font-semibold hover:bg-[#ffb340] transition-colors shrink-0"
                >
                  {editingSleepId ? "Güncelle" : "Ekle"}
                </button>
              </div>
            </form>

            {daySleeps.length === 0 ? (
              <p className="mt-5 text-sm text-[#9BA1A6]">
                {formatShortTurkishDate(selectedDate)} ({selectedDate}) için manuel uyku kaydı bulunmuyor.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-white/10">
                {daySleeps.map((s) => (
                  <li key={s.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold font-mono-tabular text-[#ECEDEE]">
                        {s.hours} saat uyku
                      </p>
                      <p className="text-xs text-[#9BA1A6]">
                        {formatShortTurkishDate(s.date)}
                        {s.note ? ` · ${s.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSleepId(s.id);
                          setSleepHours(String(s.hours));
                          setSleepNote(s.note ?? "");
                        }}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#9BA1A6] hover:text-[#ECEDEE]"
                        aria-label="Uyku kaydını düzenle"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSleep(s.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#687076] hover:text-[#F87171]"
                        aria-label="Uyku kaydını sil"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-white/10 text-xs text-[#9BA1A6]">
            Android Health Connect / HONOR bileklik özeti yalnızca Android özel geliştirme derlemesinde çalışır; web sürümünde bu alan manuel uyku günlüğünden ayrı tutulur.
          </div>
        </section>
      </div>

      <MealScannerModal
        open={scannerOpen}
        selectedDate={selectedDate}
        cloudProviders={cloudProviders}
        providersLoadState={providersLoadState}
        onRetryProviders={onRetryProviders}
        visionProvider={visionProvider}
        onChangeVisionProvider={onChangeVisionProvider}
        onClose={() => setScannerOpen(false)}
        onSaveMeal={(entry) => onSaveMeal(entry)}
      />
    </div>
  );
};
