import React from "react";

/**
 * Sek sekme (Takvim/Sağlık/Koç/Ayarlar) ilk açılışta tembel yüklenirken
 * görünen iskelet. Sabit yükseklikte tutularak sekme değişiminde
 * zıplama (CLS) önlenir.
 */
export const ViewSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-hidden="true">
    <div className="h-8 w-44 max-w-full rounded-xl bg-white/5" />
    <div className="h-4 w-72 max-w-full rounded-lg bg-white/5" />
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="h-28 rounded-xl bg-white/5" />
      <div className="h-28 rounded-xl bg-white/5" />
    </div>
    <div className="h-44 rounded-xl bg-white/5" />
    <div className="h-24 rounded-xl bg-white/5" />
  </div>
);
