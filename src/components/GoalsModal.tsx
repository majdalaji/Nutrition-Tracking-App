"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Calculator, RotateCcw, X } from "lucide-react";

import { calculateCaloriesFromMacros } from "@/lib/nutrition";
import { DEFAULT_MACRO_GOALS } from "@/lib/storage";
import type { MacroGoals } from "@/types/nutrition";

/** Props for {@link GoalsModal}. */
export interface GoalsModalProps {
  /** Whether the modal dialog is visible. */
  isOpen: boolean;
  /** Currently persisted daily macro goals. */
  goals: MacroGoals;
  /** Closes the modal without saving changes. */
  onClose: () => void;
  /** Persists updated macro targets. */
  onSave: (goals: MacroGoals) => void;
}

/**
 * Accessible modal dialog (bottom sheet on mobile, centered dialog on desktop)
 * for customizing daily calorie, protein, carbohydrate, and fat goals.
 *
 * Mounts an inner form component only while open so draft fields initialize
 * freshly from `goals` without syncing state via `useEffect`.
 */
export function GoalsModal({ isOpen, goals, onClose, onSave }: GoalsModalProps) {
  if (!isOpen) return null;

  return (
    <GoalsModalContent
      key={`${goals.calories}-${goals.protein_g}-${goals.carbs_g}-${goals.fat_g}`}
      goals={goals}
      onClose={onClose}
      onSave={onSave}
    />
  );
}

/** Inner dialog content mounted only while {@link GoalsModal} is open. */
function GoalsModalContent({
  goals,
  onClose,
  onSave,
}: Omit<GoalsModalProps, "isOpen">) {
  const [calories, setCalories] = useState(String(goals.calories));
  const [protein, setProtein] = useState(String(goals.protein_g));
  const [carbs, setCarbs] = useState(String(goals.carbs_g));
  const [fat, setFat] = useState(String(goals.fat_g));

  // Support Escape key dismissal.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const parseGoal = (raw: string): number => {
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) return 0;
    return Math.round(num);
  };

  const suggestedCalories = calculateCaloriesFromMacros(
    parseGoal(protein),
    parseGoal(carbs),
    parseGoal(fat)
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave({
      calories: parseGoal(calories),
      protein_g: parseGoal(protein),
      carbs_g: parseGoal(carbs),
      fat_g: parseGoal(fat),
    });
    onClose();
  };

  const handleResetDefaults = () => {
    setCalories(String(DEFAULT_MACRO_GOALS.calories));
    setProtein(String(DEFAULT_MACRO_GOALS.protein_g));
    setCarbs(String(DEFAULT_MACRO_GOALS.carbs_g));
    setFat(String(DEFAULT_MACRO_GOALS.fat_g));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="goals-modal-title"
        className="animate-enter w-full max-w-md rounded-t-3xl border border-border bg-surface p-5 shadow-[var(--shadow-elevated)] sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="goals-modal-title"
              className="text-lg font-bold tracking-tight text-ink"
            >
              Daily Nutrition Goals
            </h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Stored locally in your browser repository and editable anytime.
            </p>
          </div>
          <button
            id="goals-modal-close-btn"
            type="button"
            onClick={onClose}
            aria-label="Close goals dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="goal-calories-input"
              className="flex items-center justify-between text-xs font-semibold text-ink"
            >
              <span>Daily Calories</span>
              <span className="font-normal text-ink-muted">kcal</span>
            </label>
            <input
              id="goal-calories-input"
              type="number"
              inputMode="numeric"
              min={0}
              max={15000}
              value={calories}
              onChange={(event) => setCalories(event.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-base font-bold text-ink tabular-nums outline-none transition focus:border-emerald focus:bg-surface focus:ring-2 focus:ring-emerald/15"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="goal-protein-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <span className="h-2 w-2 rounded-full bg-protein" />
                Protein (g)
              </label>
              <input
                id="goal-protein-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={1000}
                value={protein}
                onChange={(event) => setProtein(event.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-surface-subtle px-3 text-base font-bold text-ink tabular-nums outline-none transition focus:border-protein focus:bg-surface focus:ring-2 focus:ring-protein/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="goal-carbs-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <span className="h-2 w-2 rounded-full bg-carbs" />
                Carbs (g)
              </label>
              <input
                id="goal-carbs-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={2000}
                value={carbs}
                onChange={(event) => setCarbs(event.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-surface-subtle px-3 text-base font-bold text-ink tabular-nums outline-none transition focus:border-carbs focus:bg-surface focus:ring-2 focus:ring-carbs/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="goal-fat-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <span className="h-2 w-2 rounded-full bg-fat" />
                Fat (g)
              </label>
              <input
                id="goal-fat-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={500}
                value={fat}
                onChange={(event) => setFat(event.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-surface-subtle px-3 text-base font-bold text-ink tabular-nums outline-none transition focus:border-fat focus:bg-surface focus:ring-2 focus:ring-fat/15"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-muted px-3 py-2.5 text-xs">
            <span className="text-ink-secondary tabular-nums">
              From macros (4P+4C+9F):{" "}
              <strong className="font-bold text-ink">
                {suggestedCalories.toLocaleString()} kcal
              </strong>
            </span>
            <button
              id="goals-match-macros-btn"
              type="button"
              onClick={() => setCalories(String(suggestedCalories))}
              className="inline-flex items-center gap-1 font-semibold text-emerald hover:underline"
            >
              <Calculator className="h-3 w-3" />
              Match
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              id="goals-reset-defaults-btn"
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-ink-secondary transition hover:bg-surface-muted hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset defaults
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold text-ink-secondary transition hover:bg-surface-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                id="goals-save-btn"
                type="submit"
                className="h-10 rounded-xl bg-emerald px-5 text-sm font-semibold text-white transition hover:bg-emerald-hover active:scale-[0.98]"
              >
                Save Goals
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
