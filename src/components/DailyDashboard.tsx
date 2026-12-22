"use client";

import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from "lucide-react";

import { formatDateHeading } from "@/lib/nutrition";
import type { DailySummary, MacroProgress } from "@/types/nutrition";

/** Props for {@link DailyDashboard}. */
export interface DailyDashboardProps {
  /** Active local date key (`YYYY-MM-DD`). */
  dateKey: string;
  /** True when `dateKey` matches the user's current local calendar date. */
  isToday: boolean;
  /** Aggregated consumed, remaining, excess, and progress percentages. */
  summary: DailySummary;
  /** Total number of meals logged on `dateKey`. */
  mealCount: number;
  /** Navigates backward/forward by `deltaDays` (`-1` or `+1`). */
  onShiftDate: (deltaDays: number) => void;
  /** Jumps straight back to today's date key. */
  onJumpToday: () => void;
  /** Opens the editable Daily Macro Goals modal. */
  onEditGoals: () => void;
  /** Switches to the Hybrid "Build a Meal" workflow. */
  onStartMeal: () => void;
}

/** Formats gram readouts cleanly (integer if whole, 1 decimal otherwise). */
function formatGrams(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Metadata describing one horizontal macro progress bar. */
interface MacroBarConfig {
  id: string;
  label: string;
  progress: MacroProgress;
  barClass: string;
  trackClass: string;
  dotClass: string;
}

/**
 * Daily Summary Dashboard displaying an SVG calorie ring, date navigation,
 * and horizontal progress bars for Protein, Carbs, and Fat.
 */
export function DailyDashboard({
  dateKey,
  isToday,
  summary,
  mealCount,
  onShiftDate,
  onJumpToday,
  onEditGoals,
  onStartMeal,
}: DailyDashboardProps) {
  const { calories, protein_g, carbs_g, fat_g } = summary;

  // SVG circular progress ring geometry.
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - calories.percent / 100);

  const macroBars: MacroBarConfig[] = [
    {
      id: "macro-bar-protein",
      label: "Protein",
      progress: protein_g,
      barClass: protein_g.isOver ? "bg-danger" : "bg-protein",
      trackClass: protein_g.isOver ? "bg-danger-soft" : "bg-protein-soft",
      dotClass: protein_g.isOver ? "bg-danger" : "bg-protein",
    },
    {
      id: "macro-bar-carbs",
      label: "Carbs",
      progress: carbs_g,
      barClass: carbs_g.isOver ? "bg-danger" : "bg-carbs",
      trackClass: carbs_g.isOver ? "bg-danger-soft" : "bg-carbs-soft",
      dotClass: carbs_g.isOver ? "bg-danger" : "bg-carbs",
    },
    {
      id: "macro-bar-fat",
      label: "Fat",
      progress: fat_g,
      barClass: fat_g.isOver ? "bg-danger" : "bg-fat",
      trackClass: fat_g.isOver ? "bg-danger-soft" : "bg-fat-soft",
      dotClass: fat_g.isOver ? "bg-danger" : "bg-fat",
    },
  ];

  return (
    <section aria-label="Daily nutrition summary" className="space-y-4">
      {/* Date Navigation Strip */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            id="date-prev-btn"
            type="button"
            onClick={() => onShiftDate(-1)}
            aria-label="Previous day"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-ink-secondary transition hover:border-border-strong hover:text-ink active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="px-1.5">
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {formatDateHeading(dateKey)}
            </h1>
            <p className="text-xs font-medium text-ink-muted tabular-nums">
              {dateKey} · {mealCount} {mealCount === 1 ? "meal" : "meals"} logged
            </p>
          </div>

          <button
            id="date-next-btn"
            type="button"
            onClick={() => onShiftDate(1)}
            aria-label="Next day"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-ink-secondary transition hover:border-border-strong hover:text-ink active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {!isToday && (
            <button
              id="date-jump-today-btn"
              type="button"
              onClick={onJumpToday}
              className="ml-1 rounded-full bg-emerald-soft px-3 py-1.5 text-xs font-semibold text-emerald transition hover:bg-emerald/15"
            >
              Today
            </button>
          )}
        </div>

        <button
          id="edit-goals-btn"
          type="button"
          onClick={onEditGoals}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink transition hover:border-border-strong hover:bg-surface-muted active:scale-95"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-ink-secondary" />
          <span>Goals</span>
        </button>
      </div>

      {/* Primary Summary Surface */}
      <div className="card-surface rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          {/* Calorie Ring + Hero Numbers */}
          <div className="flex items-center gap-5">
            <div className="relative h-32 w-32 shrink-0">
              <svg
                viewBox="0 0 132 132"
                className="h-full w-full -rotate-90"
                role="img"
                aria-label={`${calories.percent}% of daily calorie target consumed`}
              >
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="11"
                  className={calories.isOver ? "text-danger-soft" : "text-surface-muted"}
                />
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className={`transition-[stroke-dashoffset] duration-500 ease-out ${
                    calories.isOver ? "text-danger" : "text-emerald"
                  }`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span
                  className={`text-2xl font-extrabold tracking-tight tabular-nums ${
                    calories.isOver ? "text-danger" : "text-ink"
                  }`}
                >
                  {calories.isOver
                    ? `+${calories.excess.toLocaleString()}`
                    : calories.remaining.toLocaleString()}
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {calories.isOver ? "kcal over" : "kcal left"}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                  Energy Balance
                </p>
                <p className="mt-0.5 text-lg font-bold text-ink tabular-nums">
                  {calories.consumed.toLocaleString()}{" "}
                  <span className="text-sm font-medium text-ink-muted">
                    / {calories.goal.toLocaleString()} kcal
                  </span>
                </p>
              </div>

              <button
                id="dashboard-build-meal-cta"
                type="button"
                onClick={onStartMeal}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-hover active:scale-[0.98]"
              >
                <Plus className="h-4 w-4" />
                Build a Meal
              </button>
            </div>
          </div>

          {/* Horizontal Macro Progress Bars */}
          <div className="flex-1 space-y-3.5 sm:max-w-sm sm:border-l sm:border-border sm:pl-6">
            {macroBars.map((macro) => (
              <div key={macro.id} id={macro.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-ink">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${macro.dotClass}`}
                    />
                    {macro.label}
                  </span>
                  <span className="tabular-nums text-ink-secondary">
                    <strong className="font-bold text-ink">
                      {formatGrams(macro.progress.consumed)}g
                    </strong>{" "}
                    / {formatGrams(macro.progress.goal)}g
                    <span
                      className={`ml-2 font-semibold ${
                        macro.progress.isOver ? "text-danger" : "text-ink-muted"
                      }`}
                    >
                      {macro.progress.isOver
                        ? `(+${formatGrams(macro.progress.excess)}g over)`
                        : `(${formatGrams(macro.progress.remaining)}g left)`}
                    </span>
                  </span>
                </div>

                <div
                  className={`h-2.5 w-full overflow-hidden rounded-full ${macro.trackClass}`}
                  role="progressbar"
                  aria-label={`${macro.label} progress`}
                  aria-valuenow={Math.round(macro.progress.percent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-out ${macro.barClass}`}
                    style={{ width: `${macro.progress.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
