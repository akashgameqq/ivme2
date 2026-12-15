import { describe, expect, it } from "vitest";
import { parseTurkishCommand } from "./turkishParser";
import { createInitialState, ensureNextRecurringOccurrence, getNextRepeatDate, rescheduleTaskToDate } from "./storage";
import { buildDailyContextSummary, normalizeSuggestedAction } from "./aiApiClient";
import { TaskItem } from "@/types";

describe("parseTurkishCommand", () => {
  const today = "2026-12-14";

  it("parses explicit sleep command", () => {
    const draft = parseTurkishCommand("Bugün 8 saat uyudum", today);
    expect(draft).toEqual({
      kind: "sleep",
      date: today,
      hours: 8,
      note: "Sesli/metin komuttan taslak",
    });
  });

  it("parses decimal weight command for yesterday", () => {
    const draft = parseTurkishCommand("Dün 74,5 kg tartıldım", today);
    expect(draft).toEqual({
      kind: "weight",
      date: "2026-12-13",
      kg: 74.5,
      note: "",
    });
  });

  it("parses liter water command", () => {
    const draft = parseTurkishCommand("1.5 litre su içtim", today);
    expect(draft).toEqual({
      kind: "water",
      date: today,
      ml: 1500,
    });
  });

  it("returns null for ambiguous text so nothing auto-saves", () => {
    expect(parseTurkishCommand("Bugün biraz yorgundum", today)).toBeNull();
    expect(parseTurkishCommand("Yarın daha iyi olacağım", today)).toBeNull();
  });
});

describe("rescheduleTaskToDate & recurring tasks", () => {
  it("skips creating duplicate recurring task if already planned for target date", () => {
    const tasks: TaskItem[] = [
      {
        id: "t1",
        title: "Sabah yürüyüşü",
        date: "2026-12-13",
        time: "08:00",
        durationMinutes: 30,
        repeat: "daily",
        programId: "p1",
        notes: "",
        completed: false,
      },
      {
        id: "t2",
        title: "Sabah yürüyüşü",
        date: "2026-12-14",
        time: "08:00",
        durationMinutes: 30,
        repeat: "daily",
        programId: "p1",
        notes: "",
        completed: false,
      },
    ];
    const result = rescheduleTaskToDate(tasks, "t1", "2026-12-14");
    expect(result.skippedDuplicate).toBe(true);
    expect(result.tasks).toHaveLength(2);
  });

  it("skips weekend when computing next weekday occurrence", () => {
    // 2026-12-18 is Friday; next weekday is Monday 2026-12-21
    expect(getNextRepeatDate("2026-12-18", "weekdays")).toBe("2026-12-21");
  });

  it("creates next recurring task occurrence only if not already planned", () => {
    const task: TaskItem = {
      id: "t_rec",
      title: "Derin odak",
      date: "2026-12-14",
      time: "10:00",
      durationMinutes: 50,
      repeat: "daily",
      programId: "p1",
      notes: "",
      completed: true,
    };
    const once = ensureNextRecurringOccurrence([task], task);
    expect(once).toHaveLength(2);
    expect(once[0].date).toBe("2026-12-15");

    const twice = ensureNextRecurringOccurrence(once, task);
    expect(twice).toHaveLength(2);
  });
});

describe("aiApiClient helpers", () => {
  it("builds daily context summary from AppState", () => {
    const today = "2026-12-14";
    const state = createInitialState(today);
    const summary = buildDailyContextSummary(state, today);
    expect(summary).toContain("Tarih: 2026-12-14");
    expect(summary).toContain("Görevler:");
    expect(summary).toContain("Kalori/Makro:");
    expect(summary).toContain("Su: 1200/2500 ml");
  });

  it("normalizes valid AI suggestedAction into editable draft and rejects invalid ones", () => {
    const today = "2026-12-14";
    expect(
      normalizeSuggestedAction(
        { kind: "task", title: "Akşam esneme", time: "20:30", durationMinutes: 20 },
        today,
      ),
    ).toEqual({
      kind: "task",
      title: "Akşam esneme",
      date: today,
      time: "20:30",
      durationMinutes: 20,
    });

    expect(
      normalizeSuggestedAction({ kind: "water", ml: 400 }, today),
    ).toEqual({
      kind: "water",
      date: today,
      ml: 400,
    });

    expect(normalizeSuggestedAction({ kind: "unknown" }, today)).toBeUndefined();
    expect(normalizeSuggestedAction(null, today)).toBeUndefined();
  });
});
