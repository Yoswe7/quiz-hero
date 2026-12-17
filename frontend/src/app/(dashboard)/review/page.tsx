"use client";

import { useCallback, useEffect, useState, type MouseEvent } from "react";
import {
  fetchAllReviewItems,
  fetchDueItems,
  ReviewItem,
  submitReview,
} from "@/lib/srs";
import { useAuth } from "@/lib/auth/AuthContext";
import { fetchStudentProgress, StudentProgress } from "@/lib/api";
import LessonFlashcardModal from "@/components/review/LessonFlashcardModal";
import Link from "next/link";

type ReviewMode = "due" | "practice";

const RATING_OPTIONS = [
  {
    key: "1",
    label: "Again",
    quality: 1,
    className:
      "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] hover:opacity-90",
    badgeClass: "bg-[var(--bg-surface)] text-[var(--status-danger-text)] border border-[var(--status-danger-border)]",
  },
  {
    key: "2",
    label: "Hard",
    quality: 2,
    className:
      "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] hover:opacity-90",
    badgeClass: "bg-[var(--bg-surface)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)]",
  },
  {
    key: "3",
    label: "Good",
    quality: 4,
    className:
      "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)] hover:opacity-90",
    badgeClass: "bg-[var(--bg-surface)] text-[var(--brand-pine-hover)] border border-[var(--status-success-border)]",
  },
  {
    key: "4",
    label: "Easy",
    quality: 5,
    className:
      "border-[var(--brand-pine)] bg-[var(--brand-pine)] text-white hover:bg-[var(--brand-pine-hover)]",
    badgeClass: "bg-white/15 text-white",
  },
] as const;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "textarea" || tag === "input" || tag === "select" || target.isContentEditable;
}

export default function ReviewPage() {
  const { user, isLoaded } = useAuth();
  const [mode, setMode] = useState<ReviewMode>("due");
  const [dueItems, setDueItems] = useState<ReviewItem[]>([]);
  const [practiceItems, setPracticeItems] = useState<ReviewItem[]>([]);
  const [index, setIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showRecallInput, setShowRecallInput] = useState(false);
  const [recall, setRecall] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<StudentProgress | null>(null);
  const [lastScheduled, setLastScheduled] = useState<string | null>(null);
  const [lessonModalOpen, setLessonModalOpen] = useState(false);

  const activeItems = mode === "due" ? dueItems : practiceItems;
  const item = activeItems[index];

  const resetCardState = useCallback(() => {
    setIsFlipped(false);
    setShowRecallInput(false);
    setRecall("");
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [due, allItems, studentProgress] = await Promise.all([
        fetchDueItems(),
        fetchAllReviewItems(),
        fetchStudentProgress(),
      ]);
      setDueItems(Array.isArray(due) ? due : []);
      setPracticeItems(Array.isArray(allItems) ? allItems : []);
      setProgress(studentProgress ?? null);
      setIndex(0);
      resetCardState();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load due reviews.");
    } finally {
      setLoading(false);
    }
  }, [resetCardState]);

  useEffect(() => {
    if (!isLoaded || !user) return;
    const timer = window.setTimeout(() => void loadItems(), 0);
    return () => window.clearTimeout(timer);
  }, [isLoaded, user, loadItems]);

  const handleModeSwitch = useCallback(
    (nextMode: ReviewMode) => {
      if (nextMode === mode) return;
      setMode(nextMode);
      setIndex(0);
      setError("");
      setLastScheduled(null);
      resetCardState();
    },
    [mode, resetCardState]
  );

  const handleReview = useCallback(
    async (quality: number) => {
      if (!item || saving || mode !== "due") return;
      setSaving(true);
      setError("");
      try {
        const updatedItem = await submitReview(item.id, quality);
        setLastScheduled(updatedItem.next_review_at);
        resetCardState();

        setPracticeItems((current) =>
          current.map((card) => (card.id === updatedItem.id ? updatedItem : card))
        );

        setProgress((current) => {
          if (!current) return current;
          const isScheduledFuture =
            Boolean(updatedItem.next_review_at) &&
            Boolean(updatedItem.last_reviewed_at) &&
            new Date(updatedItem.next_review_at as string).getTime() >
              new Date(updatedItem.last_reviewed_at as string).getTime();
          const dueDelta = isScheduledFuture ? -1 : 0;
          const reviewedDelta =
            item.last_reviewed_at === null && updatedItem.last_reviewed_at !== null ? 1 : 0;
          const wasMastered = item.repetitions >= 3;
          const isMastered = updatedItem.repetitions >= 3;
          const masteredDelta = (isMastered ? 1 : 0) - (wasMastered ? 1 : 0);

          const nextTotal = current.srs.total_items;
          const nextDue = Math.max(0, current.srs.due_reviews + dueDelta);
          const nextReviewed = Math.min(
            nextTotal,
            Math.max(0, current.srs.reviewed_items + reviewedDelta)
          );
          const nextMastered = Math.min(
            nextTotal,
            Math.max(0, current.srs.mastered_items + masteredDelta)
          );
          const nextRetention =
            nextTotal > 0 ? Math.round((nextMastered / nextTotal) * 1000) / 10 : 0;

          return {
            ...current,
            srs: {
              ...current.srs,
              due_reviews: nextDue,
              reviewed_items: nextReviewed,
              mastered_items: nextMastered,
              retention_percentage: nextRetention,
            },
          };
        });

        if (index + 1 >= dueItems.length) {
          await loadItems();
        } else {
          try {
            const freshProgress = await fetchStudentProgress();
            setProgress(freshProgress);
          } catch {
            // Keep optimistic KPI counts if background refresh fails transiently
          }
          setIndex((current) => current + 1);
        }
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Unable to save review.");
      } finally {
        setSaving(false);
      }
    },
    [dueItems.length, index, item, loadItems, mode, resetCardState, saving]
  );

  const handlePracticeStep = useCallback(
    (delta: number) => {
      if (practiceItems.length === 0) return;
      setIndex((current) => {
        const next = current + delta;
        if (next < 0) return practiceItems.length - 1;
        if (next >= practiceItems.length) return 0;
        return next;
      });
      resetCardState();
    },
    [practiceItems.length, resetCardState]
  );

  const handleShufflePractice = useCallback(() => {
    if (practiceItems.length <= 1) return;
    setPracticeItems((current) => {
      const copy = [...current];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setIndex(0);
    resetCardState();
  }, [practiceItems.length, resetCardState]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (lessonModalOpen || isTypingTarget(event.target)) return;
      if (!item) return;

      if (event.code === "Space") {
        event.preventDefault();
        setIsFlipped((prev) => !prev);
        return;
      }

      if (mode === "due" && isFlipped && !saving) {
        const matched = RATING_OPTIONS.find((opt) => opt.key === event.key);
        if (matched) {
          event.preventDefault();
          void handleReview(matched.quality);
        }
        return;
      }

      if (mode === "practice") {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          handlePracticeStep(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          handlePracticeStep(1);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePracticeStep, handleReview, isFlipped, item, lessonModalOpen, mode, saving]);

  const handleCardSurfaceClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, textarea, input, a, [data-no-flip='true']")) {
      return;
    }
    setIsFlipped((prev) => !prev);
  };

  if (!isLoaded || !user) return null;
  if (loading) {
    return (
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-12 text-center">
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          Loading flashcards...
        </p>
      </div>
    );
  }
  if (error && activeItems.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-8 text-center">
        <p className="text-sm font-semibold text-[var(--status-danger-text)]">{error}</p>
      </div>
    );
  }

  const totalCount = activeItems.length;
  const progressPercent = totalCount > 0 ? Math.round(((index + 1) / totalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header */}
      <div className="space-y-3">
        <Link
          href="/dashboard"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)]"
        >
          <span aria-hidden="true">&larr;</span>
          <span>Return to Dashboard</span>
        </Link>

        <div className="flex flex-col gap-4 border-b border-[var(--border-default)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-[28px]">
              {mode === "due" ? "Due Reviews" : "Practice Deck"}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              SM-2 spaced repetition queue for{" "}
              <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                {user.email}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setLessonModalOpen(true)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              + From Lesson
            </button>

            <div
              role="tablist"
              aria-label="Flashcard study mode"
              className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "due"}
                onClick={() => handleModeSwitch("due")}
                className={`min-h-[36px] rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors duration-150 cursor-pointer ${
                  mode === "due"
                    ? "bg-[var(--bg-surface)] text-[var(--brand-pine-hover)] shadow-2xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Due Reviews ({dueItems.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "practice"}
                onClick={() => handleModeSwitch("practice")}
                className={`min-h-[36px] rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors duration-150 cursor-pointer ${
                  mode === "practice"
                    ? "bg-[var(--bg-surface)] text-[var(--brand-pine-hover)] shadow-2xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Practice Deck ({practiceItems.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Metric Cards */}
      {progress && (
        <section aria-label="Review metrics" className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Due Now</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--brand-pine)] tabular-nums">
                {dueItems.length}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">Ready for recall</p>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Reviewed</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {progress.srs.reviewed_items}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">Items studied</p>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Retention</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  progress.srs.retention_percentage >= 75
                    ? "text-[var(--brand-pine)]"
                    : progress.srs.retention_percentage >= 50
                      ? "text-[var(--status-warning-text)]"
                      : "text-[var(--status-danger-text)]"
                }`}
              >
                {progress.srs.retention_percentage}%
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">Mastered recall rate</p>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Study Streak</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {progress.summary.study_streak_days}d
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">Consistent days</p>
            </div>
          </div>

          {lastScheduled && mode === "due" && (
            <div className="flex justify-end">
              <span className="rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-3 py-1 font-mono text-xs font-medium text-[var(--brand-pine-hover)] tabular-nums">
                Next review: {new Date(lastScheduled).toLocaleDateString()}
              </span>
            </div>
          )}
        </section>
      )}

      {/* Progress Bar + Keyboard Hint */}
      {totalCount > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
              Card {index + 1} of {totalCount}
            </span>
            <span className="font-mono text-[11px] text-[var(--text-secondary)]">
              {mode === "due"
                ? "Space to flip · 1–4 to rate"
                : "Space to flip · ←/→ to navigate"}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)] border border-[var(--border-default)]">
            <div
              className="h-full rounded-full bg-[var(--brand-pine)] transition-[width] duration-200 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Empty / Session Complete State */}
      {totalCount === 0 ? (
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-12 text-center sm:px-10">
          <div className="mx-auto max-w-md space-y-3">
            <span className="inline-flex rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-3 py-1 text-xs font-medium text-[var(--brand-pine-hover)]">
              {mode === "due" ? "Session Complete" : "No Flashcards Yet"}
            </span>
            <h2 className="text-xl font-semibold tracking-[-0.01em] text-[var(--text-primary)] sm:text-2xl">
              {mode === "due" ? "All caught up" : "Your practice deck is empty"}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {mode === "due"
                ? "You have reviewed every scheduled card for now. Switch to Practice Deck to keep studying."
                : "Complete an assessment or generate cards from a lesson to populate your deck."}
            </p>
            {mode === "due" && practiceItems.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => handleModeSwitch("practice")}
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-pine)] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer"
                >
                  Open Practice Deck ({practiceItems.length})
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* 3D Stacked-Deck Flashcard */}
          <div className="relative pt-1 pb-2">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-2.5 bottom-0.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-2 top-1.5 bottom-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]"
            />

            <div
              className="relative"
              style={{ perspective: "1000px" }}
              onClick={handleCardSurfaceClick}
            >
              <div
                className="grid cursor-pointer select-none"
                style={{
                  transformStyle: "preserve-3d",
                  transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
                  transform: isFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
                }}
              >
                {/* Front Face */}
                <article
                  aria-hidden={isFlipped}
                  className={`col-start-1 row-start-1 flex min-h-[300px] flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 sm:p-8 ${
                    isFlipped ? "pointer-events-none" : ""
                  }`}
                  style={{
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-3 py-0.5 text-xs font-medium text-[var(--brand-pine-hover)]">
                      {item.topic || "Study Item"}
                    </span>
                    <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-0.5 font-mono text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                      Interval: {item.interval_days || 0}d
                    </span>
                  </div>

                  <div className="my-7 flex flex-1 items-center justify-center text-center">
                    <h2 className="max-w-xl text-xl font-semibold leading-relaxed tracking-[-0.015em] text-[var(--text-primary)] sm:text-2xl">
                      {item.prompt || "Prompt unavailable for this study item."}
                    </h2>
                  </div>

                  <div className="space-y-3" data-no-flip="true">
                    {showRecallInput && (
                      <textarea
                        value={recall}
                        onChange={(event) => setRecall(event.target.value)}
                        placeholder="Type what you remember before flipping..."
                        className="min-h-20 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)] focus:bg-[var(--bg-surface)]"
                        disabled={saving}
                      />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-4">
                      <button
                        type="button"
                        onClick={() => setShowRecallInput((prev) => !prev)}
                        className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        {showRecallInput ? "Hide Recall Note" : "Type Recall Note"}
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsFlipped(true)}
                        className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-pine)] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer"
                      >
                        Show Answer
                      </button>
                    </div>
                  </div>
                </article>

                {/* Back Face */}
                <article
                  aria-hidden={!isFlipped}
                  className={`col-start-1 row-start-1 flex min-h-[300px] flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] ${
                    !isFlipped ? "pointer-events-none" : ""
                  }`}
                  style={{
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    transform: "rotateY(180deg)",
                  }}
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--brand-pine-tint)] px-6 py-3.5 sm:px-8">
                    <span className="text-xs font-semibold text-[var(--brand-pine-hover)]">
                      Answer Key
                    </span>
                    <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                      {item.topic || "Study Item"}
                    </span>
                  </div>

                  <div className="flex-1 space-y-4 p-6 sm:p-8">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-[var(--brand-pine)]">
                        Verified Answer
                      </p>
                      <p className="text-lg font-semibold leading-relaxed text-[var(--text-primary)]">
                        {item.correct_answer ||
                          "Answer unavailable until quiz submission is verified."}
                      </p>
                    </div>

                    <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
                      <p className="text-xs font-medium text-[var(--text-secondary)]">
                        Explanation
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--text-primary)]">
                        {item.explanation || "No additional explanation provided for this card."}
                      </p>
                    </div>

                    {recall.trim().length > 0 && (
                      <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)]/70 p-4">
                        <p className="text-xs font-medium text-[var(--brand-pine-hover)]">
                          Your Recall Note
                        </p>
                        <p className="mt-1 text-sm text-[var(--text-primary)]">{recall}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end border-t border-[var(--border-default)] px-6 py-4 sm:px-8" data-no-flip="true">
                    <button
                      type="button"
                      onClick={() => setIsFlipped(false)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      Show Question
                    </button>
                  </div>
                </article>
              </div>
            </div>
          </div>

          {/* Controls Beneath the Card */}
          {mode === "due" ? (
            <div className="min-h-[68px]">
              {isFlipped ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {RATING_OPTIONS.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      disabled={saving}
                      onClick={() => void handleReview(option.quality)}
                      className={`flex min-h-[48px] items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors duration-150 disabled:opacity-50 cursor-pointer ${option.className}`}
                    >
                      <span className="text-sm font-semibold">{option.label}</span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${option.badgeClass}`}
                      >
                        {option.key}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="py-3 text-center text-xs font-medium text-[var(--text-secondary)]">
                  Flip the card to reveal the answer and rate your recall.
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
              <button
                type="button"
                onClick={() => handlePracticeStep(-1)}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--border-default)]/50 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setIsFlipped((prev) => !prev)}
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-pine)] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer"
              >
                Flip Card
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShufflePractice}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--border-default)]/50 cursor-pointer"
                >
                  Shuffle
                </button>
                <button
                  type="button"
                  onClick={() => handlePracticeStep(1)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--border-default)]/50 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="text-center text-sm font-semibold text-[var(--status-danger-text)]">{error}</p>
          )}
        </>
      )}

      {/* Topic Progress Card */}
      {progress && progress.topics.length > 0 && (
        <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Topic Mastery
            </h2>
            <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              {progress.topics.length} {progress.topics.length === 1 ? "topic" : "topics"}
            </span>
          </div>
          <div className="mt-4 divide-y divide-[var(--border-default)]">
            {progress.topics.slice(0, 5).map((topic) => {
              const pct = Math.max(0, Math.min(100, Math.round(topic.average_percentage)));
              const tone =
                pct >= 75
                  ? {
                      bar: "bg-[var(--brand-pine)]",
                      badge:
                        "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]",
                    }
                  : pct >= 50
                    ? {
                        bar: "bg-[var(--brand-gold)]",
                        badge:
                          "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]",
                      }
                    : {
                        bar: "bg-[var(--status-danger-text)]",
                        badge:
                          "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]",
                      };

              return (
                <div
                  key={topic.topic}
                  className="space-y-2 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {topic.topic}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums ${tone.badge}`}
                    >
                      {pct}% &middot; {topic.mastery}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${tone.bar}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <LessonFlashcardModal
        open={lessonModalOpen}
        onClose={() => setLessonModalOpen(false)}
        onGenerated={(created) => {
          setDueItems((current) => [...created, ...current]);
          setPracticeItems((current) => [...created, ...current]);
          setMode("due");
          setIndex(0);
          resetCardState();
          void fetchStudentProgress()
            .then((fresh) => setProgress(fresh))
            .catch(() => {});
        }}
      />
    </div>
  );
}