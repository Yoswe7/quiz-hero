"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { StudentQuestion, QuizType } from "@/types/quiz";
import { IconArrowRight, IconCheck, IconClock, IconShieldCheck } from "@/components/icons";
import { clearDraft, readDraft, writeDraft } from "@/lib/draftRecovery";

export interface StudentQuizAnswerInput {
  question: string;
  user_answer: string;
}

interface Props {
  quizId: string;
  studentEmail: string;
  questions: StudentQuestion[];
  quizType: QuizType;
  onComplete: (answers: StudentQuizAnswerInput[], tabSwitchEvents: string[]) => void;
  questionTimeLimitSeconds?: number | null;
}

const TAB_SWITCH_PENALTY_PERCENTAGE_POINTS = 5;

interface QuizDraft {
  currentIndex: number;
  textInput: string;
  recordedAnswers: StudentQuizAnswerInput[];
}

interface TimerSnapshot {
  index: number;
  limitSeconds: number;
  remainingMs: number;
}

function resolveRestoredDraft(
  draft: QuizDraft | null,
  questionCount: number
): { initialIndex: number; initialAnswers: StudentQuizAnswerInput[]; initialText: string } {
  if (!draft || questionCount <= 0) {
    return { initialIndex: 0, initialAnswers: [], initialText: "" };
  }
  const rawAnswers = Array.isArray(draft.recordedAnswers) ? draft.recordedAnswers : [];
  const maxIndex = Math.max(questionCount - 1, 0);
  // Keep recordedAnswers.length === currentIndex so restored drafts never lock the active question.
  const safeIndex = Math.min(Math.max(draft.currentIndex ?? 0, 0), rawAnswers.length, maxIndex);
  return {
    initialIndex: safeIndex,
    initialAnswers: rawAnswers.slice(0, safeIndex),
    initialText: typeof draft.textInput === "string" ? draft.textInput : "",
  };
}

export default function QuizPlayer({ quizId, studentEmail, questions, quizType, onComplete, questionTimeLimitSeconds = null }: Props) {
  const draftKey = `quiz-hero:draft:quiz:${studentEmail.toLowerCase()}:${quizId}`;
  const [restoredState] = useState(() => {
    const rawDraft = readDraft<QuizDraft>(draftKey);
    return {
      hasDraft: Boolean(rawDraft),
      ...resolveRestoredDraft(rawDraft, questions.length),
    };
  });
  const [currentIndex, setCurrentIndex] = useState(restoredState.initialIndex);
  const [textInput, setTextInput] = useState(restoredState.initialText);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [recordedAnswers, setRecordedAnswers] = useState<StudentQuizAnswerInput[]>(
    restoredState.initialAnswers
  );
  const [tabSwitchEvents, setTabSwitchEvents] = useState<string[]>([]);
  const [showRestoredDraft, setShowRestoredDraft] = useState(restoredState.hasDraft);
  const [timerSnapshot, setTimerSnapshot] = useState<TimerSnapshot | null>(() =>
    questionTimeLimitSeconds
      ? {
          index: restoredState.initialIndex,
          limitSeconds: questionTimeLimitSeconds,
          remainingMs: questionTimeLimitSeconds * 1000,
        }
      : null
  );
  const hasCompletedRef = useRef(false);
  const hasTimedOutRef = useRef(false);
  const recordedAnswersRef = useRef(recordedAnswers);
  const tabSwitchEventsRef = useRef(tabSwitchEvents);
  const textInputRef = useRef(textInput);
  const answerInputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const handleTimeUpRef = useRef<() => void>(() => {});

  const question = questions[currentIndex];
  const itemQuizType = question?.quiz_type || quizType;
  const isTextInput = itemQuizType === "Identification" || itemQuizType === "Open Ended";
  const progressPercent = questions.length > 0 ? ((currentIndex + 1) / questions.length) * 100 : 0;

  const remainingMs = !questionTimeLimitSeconds
    ? null
    : timerSnapshot &&
        timerSnapshot.index === currentIndex &&
        timerSnapshot.limitSeconds === questionTimeLimitSeconds
      ? timerSnapshot.remainingMs
      : questionTimeLimitSeconds * 1000;

  const isTimedOut = remainingMs !== null && remainingMs <= 0;
  const isAnswerLocked = isSubmitting || Boolean(questionTimeLimitSeconds && isTimedOut);

  const formatTimer = (ms: number) => {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
      : `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  };

  useEffect(() => {
    recordedAnswersRef.current = recordedAnswers;
  }, [recordedAnswers]);

  useEffect(() => {
    if (!questionTimeLimitSeconds) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "hidden" || hasCompletedRef.current) return;
      const updatedEvents = [...tabSwitchEventsRef.current, new Date().toISOString()];
      tabSwitchEventsRef.current = updatedEvents;
      setTabSwitchEvents(updatedEvents);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [questionTimeLimitSeconds]);

  useEffect(() => {
    if (!question || hasCompletedRef.current) return;
    const timeout = window.setTimeout(() => {
      writeDraft(draftKey, { currentIndex, textInput, recordedAnswers });
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [currentIndex, draftKey, question, recordedAnswers, textInput]);

  // Advance to the next question (or finish) when the per-question timer expires.
  // Auto-submits any trimmed text typed so far (or a blank string if empty) so
  // submitted answers stay index-aligned with the server's question order.
  const handleTimeUp = useCallback(() => {
    if (hasCompletedRef.current) return;
    const currentQuestion = questions[currentIndex];
    if (!currentQuestion) return;

    const recorded = recordedAnswersRef.current;
    // A click already answered this question (won the race) — do nothing.
    if (recorded.length > currentIndex) return;

    const currentType = currentQuestion.quiz_type || quizType;
    const currentIsText = currentType === "Identification" || currentType === "Open Ended";
    const timedOutAnswer = currentIsText ? textInputRef.current.trim() : "";

    const updated = [...recorded, { question: currentQuestion.question, user_answer: timedOutAnswer }];
    recordedAnswersRef.current = updated;
    setRecordedAnswers(updated);
    textInputRef.current = "";
    setTextInput("");

    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      hasCompletedRef.current = true;
      setIsSubmitting(true);
      clearDraft(draftKey);
      onComplete(updated, tabSwitchEventsRef.current);
    }
  }, [currentIndex, questions, quizType, draftKey, onComplete]);

  // Keep the timer's expiry handler fresh without restarting the countdown
  // when the parent re-renders with a new onComplete identity.
  useEffect(() => {
    handleTimeUpRef.current = handleTimeUp;
  });

  // Per-question countdown: resets on every question, auto-advances on expiry.
  useEffect(() => {
    if (!questionTimeLimitSeconds || hasCompletedRef.current || !question) return;
    hasTimedOutRef.current = false;
    const deadline = Date.now() + questionTimeLimitSeconds * 1000;
    const interval = window.setInterval(() => {
      if (hasCompletedRef.current) return;
      const remaining = Math.max(0, deadline - Date.now());
      setTimerSnapshot({
        index: currentIndex,
        limitSeconds: questionTimeLimitSeconds,
        remainingMs: remaining,
      });
      if (remaining <= 0 && !hasTimedOutRef.current) {
        window.clearInterval(interval);
        hasTimedOutRef.current = true;
        handleTimeUpRef.current();
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [currentIndex, questionTimeLimitSeconds, question]);

  const processAnswer = useCallback(
    (userAnswer: string) => {
      if (isAnswerLocked || hasCompletedRef.current || !question) return;
      const cleanAnswer = userAnswer.trim();
      if (!cleanAnswer) return;

      // The per-question timer already expired for this question — the answer
      // was recorded and the quiz advanced; ignore the late click.
      if (recordedAnswersRef.current.length > currentIndex) return;

      const currentRecord: StudentQuizAnswerInput = {
        question: question.question,
        user_answer: cleanAnswer,
      };

      const updated = [...recordedAnswersRef.current, currentRecord];
      recordedAnswersRef.current = updated;
      setRecordedAnswers(updated);
      textInputRef.current = "";
      setTextInput("");

      if (currentIndex + 1 < questions.length) {
        setCurrentIndex((prev) => prev + 1);
      } else if (!hasCompletedRef.current) {
        hasCompletedRef.current = true;
        setIsSubmitting(true);
        clearDraft(draftKey);
        onComplete(updated, tabSwitchEventsRef.current);
      }
    },
    [isAnswerLocked, currentIndex, question, questions.length, onComplete, draftKey]
  );

  // Keyboard shortcut listener for Multiple Choice / True or False (Keys 1-4 or A-D)
  useEffect(() => {
    if (!question || isTextInput || isAnswerLocked) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }

      const key = e.key.toUpperCase();
      let selectedIdx = -1;

      if (key >= "A" && key <= "D") {
        selectedIdx = key.charCodeAt(0) - 65;
      } else if (key >= "1" && key <= "4") {
        selectedIdx = parseInt(key, 10) - 1;
      }

      if (selectedIdx >= 0 && selectedIdx < question.options.length) {
        e.preventDefault();
        e.stopPropagation();
        processAnswer(question.options[selectedIdx]);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTextInput, isAnswerLocked, question, processAnswer]);

  // Delay programmatic focus slightly so MCQ shortcut keystrokes cannot bleed into a newly mounted input
  useEffect(() => {
    if (!isTextInput || isAnswerLocked) return;
    const focusTimer = window.setTimeout(() => {
      answerInputRef.current?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(focusTimer);
  }, [currentIndex, isTextInput, isAnswerLocked]);

  if (!question) {
    return (
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center text-sm font-medium text-[var(--text-secondary)]">
        No questions are available in this assessment.
      </div>
    );
  }

  return (
    <div className="view-transition space-y-6">
      {/* Sticky Runner Status Bar: Progress, Autosave, Tab-Switch & Countdown */}
      <div className="sticky top-16 z-20 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]/95 p-4 backdrop-blur-sm space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <span className="font-mono tabular-nums">
              Question {currentIndex + 1} / {questions.length}
            </span>
            <span className="rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-2.5 py-0.5 text-xs font-medium text-[var(--brand-pine-hover)]">
              {question.section_name || itemQuizType}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <IconCheck size={14} className="text-[var(--brand-pine)]" />
              <span>Answers saved</span>
            </span>

            {questionTimeLimitSeconds && remainingMs !== null && (
              <div
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums transition-colors duration-150 ${
                  isTimedOut
                    ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]"
                    : remainingMs <= 10000
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]"
                    : "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                }`}
              >
                <IconClock size={14} />
                <span>{formatTimer(remainingMs)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Linear Progress Bar */}
        <div className="flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full bg-[var(--brand-pine)] transition-[width] duration-200 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="font-mono text-xs font-medium text-[var(--text-secondary)] tabular-nums">
            {Math.round(progressPercent)}%
          </span>
        </div>

        {/* Compact Tab-Switch Monitoring Status */}
        {questionTimeLimitSeconds && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
              tabSwitchEvents.length > 0
                ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]"
                : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]"
            }`}
            role="status"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <IconShieldCheck size={14} className="shrink-0" />
              <span>
                Tab-switch monitoring active (−{TAB_SWITCH_PENALTY_PERCENTAGE_POINTS}% per hidden event)
              </span>
            </span>
            <span className="font-mono font-semibold tabular-nums">
              {tabSwitchEvents.length} {tabSwitchEvents.length === 1 ? "switch" : "switches"} logged
            </span>
          </div>
        )}
      </div>

      {showRestoredDraft && (
        <div
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-4 py-3 text-xs font-medium text-[var(--brand-pine-hover)]"
          role="status"
        >
          <span>Your previous session was restored.</span>
          <button
            type="button"
            onClick={() => setShowRestoredDraft(false)}
            className="min-h-[36px] px-2 font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Question Card */}
      <div key={currentIndex} className="question-transition rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-7 space-y-6">
        <div>
          <h2 className="max-w-3xl text-lg font-semibold leading-relaxed tracking-[-0.01em] text-[var(--text-primary)] sm:text-xl">
            {question.question}
          </h2>
        </div>

        {/* Multiple Choice / True or False Options (48px+ touch target) */}
        {!isTextInput && (
          <div className="space-y-2.5">
            {question.options.map((option, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => processAnswer(option)}
                disabled={isAnswerLocked}
                className="group flex min-h-[48px] w-full items-center justify-between gap-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-left text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--brand-pine)] hover:bg-[var(--brand-pine-tint)]/50 disabled:pointer-events-none disabled:opacity-60 sm:text-base cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] font-mono text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 group-hover:border-[var(--brand-pine)] group-hover:bg-[var(--brand-pine)] group-hover:text-white tabular-nums">
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <span className="leading-snug">{option}</span>
                </div>

                <IconArrowRight
                  size={16}
                  className="shrink-0 text-[var(--text-secondary)]/50 transition-colors duration-150 group-hover:text-[var(--brand-pine)]"
                />
              </button>
            ))}
          </div>
        )}

        {/* Direct Input (Identification / Open Ended) */}
        {isTextInput && (
          <div className="space-y-4">
            {itemQuizType === "Open Ended" ? (
              <textarea
                ref={(el) => {
                  answerInputRef.current = el;
                }}
                placeholder="Write a clear academic response based on course concepts..."
                className="min-h-[150px] w-full resize-y rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--brand-pine)] focus:outline-none"
                value={textInput}
                onChange={(e) => {
                  textInputRef.current = e.target.value;
                  setTextInput(e.target.value);
                }}
                disabled={isAnswerLocked}
              />
            ) : (
              <input
                ref={(el) => {
                  answerInputRef.current = el;
                }}
                type="text"
                placeholder="Type your answer..."
                className="min-h-[48px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--brand-pine)] focus:outline-none"
                value={textInput}
                onChange={(e) => {
                  textInputRef.current = e.target.value;
                  setTextInput(e.target.value);
                }}
                disabled={isAnswerLocked}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && textInput.trim()) {
                    processAnswer(textInput.trim());
                  }
                }}
              />
            )}

            <button
              type="button"
              onClick={() => textInput.trim() && processAnswer(textInput.trim())}
              disabled={!textInput.trim() || isAnswerLocked}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-lg bg-[var(--brand-pine)] px-6 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <div className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  <span>Submitting for evaluation...</span>
                </>
              ) : (
                <>
                  <span>
                    {currentIndex + 1 < questions.length ? "Save & Next Question" : "Submit Assessment"}
                  </span>
                  <IconArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        )}

        {/* Keyboard Hint Footer */}
        {!isTextInput && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3 text-xs text-[var(--text-secondary)]">
            <span>
              Shortcuts: press{" "}
              <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                A
              </kbd>
              –
              <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                D
              </kbd>{" "}
              or{" "}
              <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                1
              </kbd>
              –
              <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                4
              </kbd>
            </span>
            <span className="text-[var(--text-secondary)]">Selecting an option advances automatically</span>
          </div>
        )}
      </div>
    </div>
  );
}
