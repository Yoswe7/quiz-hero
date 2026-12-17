"use client";

import { QuizType } from "@/types/quiz";
import { fetchQuizzes } from "@/lib/api";
import { formatManilaDateTime } from "@/lib/dateUtils";
import { useQuery } from "@tanstack/react-query";
import {
  IconBarChart,
  IconRefresh,
  IconArrowRight,
  IconList,
  IconToggle,
  IconEdit,
  IconMessage,
  IconSparkles,
  IconAssessmentIllustration,
  IconClock,
} from "@/components/icons";

interface Props {
  onSelectQuiz: (quizId: string) => void;
  onViewGrades: () => void;
}

const FORMAT_ICONS: Record<QuizType, React.ReactNode> = {
  "Multiple Choice": <IconList size={14} className="text-[var(--brand-pine)]" />,
  "True or False": <IconToggle size={14} className="text-[var(--brand-pine)]" />,
  "Identification": <IconEdit size={14} className="text-[var(--brand-pine)]" />,
  "Open Ended": <IconMessage size={14} className="text-[var(--brand-pine)]" />,
  "Mixed Assessment": <IconSparkles size={14} className="text-[var(--brand-pine)]" />,
};

export default function QuizBrowser({ onSelectQuiz, onViewGrades }: Props) {
  const { data: quizzes = [], isLoading, refetch } = useQuery({
    queryKey: ["quizzes"],
    queryFn: fetchQuizzes,
  });

  const loadQuizzes = () => {
    refetch();
  };

  return (
    <div className="view-transition space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-default)] pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.01em] text-[var(--text-primary)] sm:text-xl">
            Assigned Assessments
          </h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
            Select an assessment to begin. Review your answers and explanations after submitting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={loadQuizzes}
            disabled={isLoading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <IconRefresh size={14} className={isLoading ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onViewGrades}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--brand-pine)] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer"
          >
            <IconBarChart size={14} />
            <span>View Gradebook</span>
          </button>
        </div>
      </div>

      {/* List / Skeletons / Empty State */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center space-y-3 view-transition">
          <div className="flex justify-center">
            <IconAssessmentIllustration size={72} />
          </div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            No assessments assigned yet
          </h3>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-[var(--text-secondary)]">
            When an instructor publishes an assessment for your class, it will appear here.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={loadQuizzes}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--brand-pine)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <IconRefresh size={14} />
              <span>Check again</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {quizzes.map((quiz) => {
            const availabilityStatus = quiz.availability_status ?? "available";
            const isNotAvailable = availabilityStatus !== "available";
            const isLocked = Boolean(quiz.retake_locked) || isNotAvailable;
            const courseParts = [
              quiz.course_code,
              quiz.class_section ? `Section ${quiz.class_section}` : null,
            ].filter(Boolean);

            return (
              <button
                key={quiz.id}
                type="button"
                disabled={isLocked}
                aria-disabled={isLocked}
                onClick={() => {
                  if (!isLocked) onSelectQuiz(quiz.id);
                }}
                className={`group flex min-h-[44px] w-full items-center justify-between gap-4 rounded-xl border p-4 text-left transition-colors duration-150 sm:p-5 ${
                  isLocked
                    ? "cursor-not-allowed border-[var(--border-default)] bg-[var(--bg-subtle)]/70 opacity-80"
                    : "cursor-pointer border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--brand-pine)] hover:bg-[var(--bg-subtle)]/40"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={`truncate text-base font-semibold tracking-[-0.01em] text-[var(--text-primary)] transition-colors duration-150 ${
                        isLocked ? "" : "group-hover:text-[var(--brand-pine-hover)]"
                      }`}
                    >
                      {quiz.topic}
                    </p>
                  </div>

                  {/* Primary Status & Format Pills */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-2.5 py-0.5 font-medium text-[var(--brand-pine-hover)]">
                      {FORMAT_ICONS[quiz.quiz_type]}
                      <span>{quiz.quiz_type}</span>
                    </span>

                    {availabilityStatus === "upcoming" && (
                      <span className="inline-flex items-center rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 font-medium text-[var(--status-warning-text)] tabular-nums">
                        Opens {formatManilaDateTime(quiz.available_from)}
                      </span>
                    )}

                    {availabilityStatus === "closed" && (
                      <span className="inline-flex items-center rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-0.5 font-medium text-[var(--status-danger-text)]">
                        Closed
                      </span>
                    )}

                    {quiz.is_completed && (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium tabular-nums ${
                          isLocked
                            ? "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                            : "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]"
                        }`}
                      >
                        {isLocked
                          ? "Completed · Locked"
                          : `Completed · Retake Available (${quiz.attempts_used ?? 1} attempt${(quiz.attempts_used ?? 1) === 1 ? "" : "s"})`}
                      </span>
                    )}
                  </div>

                  {/* Clean Tabular Metadata Row */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                    <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                      {quiz.question_count} {quiz.question_count === 1 ? "question" : "questions"}
                    </span>
                    <span aria-hidden="true">&bull;</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <IconClock size={13} />
                      {quiz.question_time_limit_seconds
                        ? `${quiz.question_time_limit_seconds}s / question`
                        : "Untimed"}
                    </span>
                    {courseParts.length > 0 && (
                      <>
                        <span aria-hidden="true">&bull;</span>
                        <span>{courseParts.join(" · ")}</span>
                      </>
                    )}
                    {quiz.due_at && (
                      <>
                        <span aria-hidden="true">&bull;</span>
                        <span className="font-medium text-[var(--status-warning-text)] tabular-nums">
                          Due {formatManilaDateTime(quiz.due_at)}
                        </span>
                      </>
                    )}
                    {quiz.created_by_email && (
                      <>
                        <span className="hidden sm:inline" aria-hidden="true">
                          &bull;
                        </span>
                        <span className="hidden font-mono text-[11px] sm:inline">
                          {quiz.created_by_email}
                        </span>
                      </>
                    )}
                  </div>

                  {isLocked && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {availabilityStatus === "upcoming"
                        ? "This assigned assessment will unlock at the scheduled time."
                        : availabilityStatus === "closed"
                        ? "This assigned assessment is closed."
                        : !quiz.allow_retakes
                        ? "Already submitted. Retakes are disabled by your instructor."
                        : "Maximum number of attempts reached."}
                    </p>
                  )}
                </div>

                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 ${
                    isLocked
                      ? "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]/50"
                      : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] group-hover:border-[var(--brand-pine)] group-hover:bg-[var(--brand-pine)] group-hover:text-white"
                  }`}
                >
                  <IconArrowRight size={16} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
