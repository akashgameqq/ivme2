import React, { useEffect, useRef, useState } from "react";
import { Download, RotateCcw, Save, Upload } from "lucide-react";
import { AppState, ReminderSettings, WellnessGoals } from "@/types";

interface SettingsViewProps {
  fullState: AppState;
  goals: WellnessGoals;
  reminders: ReminderSettings;
  onUpdateGoals: (goals: WellnessGoals) => void;
  onUpdateReminders: (reminders: ReminderSettings) => void;
  onImportState: (imported: AppState) => void;
  onResetData: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  fullState,
  goals,
  reminders,
  onUpdateGoals,
  onUpdateReminders,
  onImportState,
  onResetData,
}) => {
  const [formGoals, setFormGoals] = useState<WellnessGoals>(goals);
  const [formReminders, setFormReminders] = useState<ReminderSettings>(reminders);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFormGoals(goals);
  }, [goals]);

  useEffect(() => {
    setFormReminders(reminders);
  }, [reminders]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateGoals(formGoals);
    onUpdateReminders(formReminders);
    setSavedBanner("Ayarlar ve kişisel hedefler kaydedildi.");
    window.setTimeout(() => setSavedBanner(null), 3000);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(fullState, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ivme-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setBackupNotice("Yerel verilerin JSON dosyası olarak indirildi.");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<AppState>;
      if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.programs) || !parsed.goals) {
        setBackupNotice("Geçersiz İvme yedek dosyası.");
        return;
      }
      const nextState: AppState = {
        ...fullState,
        ...parsed,
        goals: { ...fullState.goals, ...parsed.goals },
        reminders: { ...fullState.reminders, ...(parsed.reminders ?? {}) },
        aiPreferences: { ...fullState.aiPreferences, ...(parsed.aiPreferences ?? {}) },
      };
      onImportState(nextState);
      setFormGoals(nextState.goals);
      setFormReminders(nextState.reminders);
      setBackupNotice("Yedek başarıyla içe aktarıldı.");
    } catch {
      setBackupNotice("Dosya okunamadı; geçerli bir JSON yedek dosyası seçin.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSave}
        className="lg:col-span-8 rounded-2xl bg-[#17181a] border border-white/10 p-6 space-y-6"
      >
        <div className="pb-4 border-b border-white/10">
          <h1 className="text-xl font-semibold text-[#ECEDEE]">Hedefler ve hatırlatmalar</h1>
          <p className="mt-1 text-sm text-[#9BA1A6]">
            Günlük kalori, makro, su, uyku hedeflerini ve uygulama içi hatırlatma tercihlerini belirle.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#9BA1A6] mb-1.5">Günlük kalori (kcal)</label>
            <input
              type="number"
              min={800}
              max={6000}
              value={formGoals.dailyKcal}
              onChange={(e) =>
                setFormGoals({ ...formGoals, dailyKcal: Number(e.target.value) || 2000 })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9BA1A6] mb-1.5">Su hedefi (ml)</label>
            <input
              type="number"
              min={500}
              max={6000}
              step={100}
              value={formGoals.dailyWaterMl}
              onChange={(e) =>
                setFormGoals({ ...formGoals, dailyWaterMl: Number(e.target.value) || 2500 })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9BA1A6] mb-1.5">Uyku hedefi (saat)</label>
            <input
              type="number"
              min={4}
              max={12}
              step={0.5}
              value={formGoals.dailySleepHours}
              onChange={(e) =>
                setFormGoals({ ...formGoals, dailySleepHours: Number(e.target.value) || 7.5 })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#9BA1A6] mb-1.5">Protein hedefi (g)</label>
            <input
              type="number"
              min={20}
              max={400}
              value={formGoals.dailyProtein}
              onChange={(e) =>
                setFormGoals({ ...formGoals, dailyProtein: Number(e.target.value) || 120 })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9BA1A6] mb-1.5">Karbonhidrat (g)</label>
            <input
              type="number"
              min={20}
              max={600}
              value={formGoals.dailyCarbs}
              onChange={(e) =>
                setFormGoals({ ...formGoals, dailyCarbs: Number(e.target.value) || 220 })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9BA1A6] mb-1.5">Yağ hedefi (g)</label>
            <input
              type="number"
              min={15}
              max={250}
              value={formGoals.dailyFat}
              onChange={(e) =>
                setFormGoals({ ...formGoals, dailyFat: Number(e.target.value) || 65 })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-white/10 space-y-4">
          <h2 className="text-base font-semibold text-[#ECEDEE]">Hatırlatma tercihleri</h2>

          <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#0f0e0f] border border-white/10 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#ECEDEE]">
                Geciken görev hatırlatma kartını göster
              </p>
              <p className="text-xs text-[#9BA1A6]">
                Bugün ekranında tamamlanmamış önceki görevleri yeniden planlaman için gösterir.
              </p>
            </div>
            <input
              type="checkbox"
              checked={formReminders.inAppRemindersEnabled}
              onChange={(e) =>
                setFormReminders({
                  ...formReminders,
                  inAppRemindersEnabled: e.target.checked,
                })
              }
              className="w-5 h-5 rounded border-white/20 bg-[#17181a] text-[#ff9f0a]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#9BA1A6] mb-1.5">
                Görev öncesi hatırlatma (dk)
              </label>
              <select
                value={formReminders.leadMinutes}
                onChange={(e) =>
                  setFormReminders({ ...formReminders, leadMinutes: Number(e.target.value) })
                }
                className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
              >
                <option value={5}>5 dakika önce</option>
                <option value={15}>15 dakika önce</option>
                <option value={30}>30 dakika önce</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#9BA1A6] mb-1.5">Gün sonu değerlendirme saati</label>
              <input
                type="time"
                value={formReminders.endOfDayPromptHour}
                onChange={(e) =>
                  setFormReminders({ ...formReminders, endOfDayPromptHour: e.target.value })
                }
                className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 text-sm text-[#ECEDEE] font-mono-tabular"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="text-xs text-[#4ADE80]">{savedBanner ?? ""}</span>
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-sm font-semibold hover:bg-[#ffb340] transition-colors inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>Ayarları kaydet</span>
          </button>
        </div>
      </form>

      <aside className="lg:col-span-4 space-y-6">
        <div className="rounded-2xl bg-[#17181a] border border-white/10 p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#ECEDEE]">Yedekleme ve yerel saklama</h2>
          <p className="text-xs text-[#9BA1A6] leading-relaxed">
            Oturum açılmamış misafir kullanımında tüm veriler yalnızca bu tarayıcıda tutulur. Verilerini JSON olarak dışa aktarabilir veya geri yükleyebilirsin.
          </p>

          <div className="pt-1 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] transition-colors inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4 text-[#ff9f0a]" />
              <span>Yedeği dışa aktar (JSON)</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] transition-colors inline-flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4 text-[#9BA1A6]" />
              <span>Yedekten geri yükle</span>
            </button>
          </div>

          {backupNotice && <p className="text-xs text-[#4ADE80]">{backupNotice}</p>}
        </div>

        <div className="rounded-2xl bg-[#17181a] border border-white/10 p-6">
          <h2 className="text-base font-semibold text-[#ECEDEE]">Örnek verilere dön</h2>
          <p className="mt-1 text-xs text-[#9BA1A6]">
            Tüm yerel değişiklikleri temizleyip başlangıç verilerini geri yükler.
          </p>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="mt-4 w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0f0e0f] border border-white/10 text-sm font-medium text-[#F87171] hover:border-[#F87171]/40 transition-colors inline-flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Verileri sıfırla</span>
            </button>
          ) : (
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetData();
                  setConfirmReset(false);
                  setSavedBanner("Başlangıç verileri geri yüklendi.");
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#F87171] text-[#0f0e0f] text-xs font-semibold"
              >
                Evet, sıfırla
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 text-xs text-[#9BA1A6]"
              >
                Vazgeç
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
