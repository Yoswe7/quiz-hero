"use client";

import { AnswerDetail } from "@/types/quiz";
import { IconCheckCircle, IconXCircle, IconArrowRight, IconShieldCheck } from "@/components/icons";

interface Props {
  topic: string;
  score: number;
  percentage: number;
  tabSwitchCount: number;
  integrityPenaltyPoints: number;
  totalQuestions: number;
  answers: AnswerDetail[];
  onSubmitAndContinue: () => void;
}

export default function ResultsScreen({
  topic,
  score,
  percentage,
  tabSwitchCount,
  integrityPenaltyPoints,
  totalQuestions,
  answers,
  onSubmitAndContinue,
}: Props) {
  const isPassed = percentage >= 70;

  const getLetterGrade = (p: number) => {
    if (p >= 95) return "1.00 (Excellent)";
    if (p >= 90) return "1.25 (Very Good)";
    if (p >= 85) return "1.50 (Very Good)";
    if (p >= 80) return "1.75 (Good)";
    if (p >= 75) return "2.00 (Good)";
    if (p >= 70) return "2.25 (Satisfactory)";
    if (p >= 65) return "2.50 (Passed)";
    if (p >= 60) return "2.75 (Passed)";
    if (p >= 50) return "3.00 (Conditional)";
    return "5.00 (Needs Improvement)";
  };

  return (
    <div className="view-transition space-y-6">
      {/* Assessment Summary Card */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--brand-forest)] p-6 sm:p-8 text-white space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white/75">
              CvSU Assessment Evaluation
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em] text-white sm:text-2xl">
              {topic}
            </h2>
          </div>

          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-xs font-semibold tabular-nums ${
              isPassed
                ? "border-[var(--brand-gold)]/50 bg-[var(--brand-gold)] text-[#18181B]"
                : "border-red-300/40 bg-red-500/20 text-red-100"
            }`}
          >
            {getLetterGrade(percentage)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-white/15 pt-5 sm:grid-cols-3">
          <div>
            <div className="font-mono text-3xl font-semibold text-[var(--brand-gold)] tabular-nums sm:text-4xl">
              {percentage}%
            </div>
            <p className="mt-1 text-xs text-white/75">Calculated Score</p>
          </div>

          <div>
            <div className="font-mono text-3xl font-semibold text-white tabular-nums sm:text-4xl">
              {score} / {totalQuestions}
            </div>
            <p className="mt-1 text-xs text-white/75">Score After Deductions</p>
          </div>

          <div className="col-span-2 sm:col-span-1">
            <div className="font-mono text-3xl font-semibold text-white tabular-nums sm:text-4xl">
              {tabSwitchCount}
            </div>
            <p className="mt-1 text-xs text-white/75">Tab Switches Logged</p>
          </div>
        </div>
      </div>

      {tabSwitchCount > 0 && (
        <div
          className="flex items-start gap-3 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3.5 text-sm text-[var(--status-danger-text)]"
          role="status"
        >
          <IconShieldCheck size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold tabular-nums">
              Score deducted due to tab switching: {integrityPenaltyPoints} percentage points.
            </p>
            <p className="mt-0.5 text-xs tabular-nums">
              {tabSwitchCount} browser visibility event{tabSwitchCount === 1 ? "" : "s"} recorded during this timed assessment.
            </p>
          </div>
        </div>
      )}

      {/* Question-by-Question Review */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Detailed Item Review
          </h3>
          <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
            {answers.length} {answers.length === 1 ? "item" : "items"}
          </span>
        </div>

        <div className="space-y-3">
          {answers.map((a, idx) => (
            <div
              key={idx}
              className={`rounded-xl border p-4 sm:p-5 text-sm leading-relaxed transition-colors duration-150 ${
                a.is_correct
                  ? "border-[var(--border-default)] bg-[var(--bg-surface)]"
                  : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/45"
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0">
                  {a.is_correct ? (
                    <IconCheckCircle size={18} className="text-[var(--brand-pine)]" />
                  ) : (
                    <IconXCircle size={18} className="text-[var(--status-danger-text)]" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                    <span className="font-mono text-[var(--text-secondary)] tabular-nums">
                      {idx + 1}.{" "}
                    </span>
                    {a.question}
                  </p>

                  <div className="space-y-1 text-xs sm:text-sm">
                    {!a.is_correct && (
                      <p className="text-[var(--status-danger-text)]">
                        <span className="font-medium">Your response: </span>
                        <span className="font-semibold">{a.user_answer || "No answer recorded"}</span>
                      </p>
                    )}

                    <p className="text-[var(--brand-pine-hover)]">
                      <span className="font-medium">Verified answer: </span>
                      <span className="font-semibold">{a.correct_answer}</span>
                    </p>
                  </div>

                  {a.ai_feedback && !a.ai_feedback.startsWith("Correct") && (
                    <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--text-primary)]">Evaluation note: </span>
                      {a.ai_feedback}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Confirmation CTA */}
      <button
        type="button"
        onClick={onSubmitAndContinue}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-lg bg-[var(--brand-pine)] px-6 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer sm:text-base"
      >
        <span>Save to Academic Record &amp; Return</span>
        <IconArrowRight size={16} />
      </button>
    </div>
  );
}
