"use client";

import React, { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Question, QuizType } from "@/types/quiz";
import { fetchQuizAnswers, fetchQuizDetail, updateQuiz } from "@/lib/api";
import { toDateTimeLocalInput } from "@/lib/dateUtils";
import { validateQuestionTimeLimitSeconds } from "@/lib/quizValidation";
import { IconTrash, IconPlus, IconCheckCircle, IconEdit } from "@/components/icons";

interface Props {
  quizId: string;
  initialTopic: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

export default function AssessmentEditorModal({
  quizId,
  initialTopic,
  onClose,
  onSaved,
}: Props) {
  const queryClient = useQueryClient();
  const [topic, setTopic] = useState(initialTopic);
  const [availableFrom, setAvailableFrom] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [questionTimeLimitSeconds, setQuestionTimeLimitSeconds] = useState("");
  const [timerError, setTimerError] = useState<string | null>(null);
  const timerInputRef = useRef<HTMLInputElement>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [detailError, setDetailError] = useState("");

  // Load full quiz details with answer keys
  useEffect(() => {
    let mounted = true;
    async function loadData() {
      setIsLoading(true);
      setError("");
      setDetailError("");
      try {
        const [data, detail] = await Promise.all([
          fetchQuizAnswers(quizId),
          fetchQuizDetail(quizId).catch((err) => {
            if (mounted) setDetailError(err instanceof Error ? err.message : "Failed to load assessment details.");
            return null;
          }),
        ]);
        if (mounted) {
          if (data.topic) setTopic(data.topic);
          setQuestions(
            data.questions.map((q) => ({
              ...q,
              options: Array.isArray(q.options) ? [...q.options] : [],
              quiz_type: q.quiz_type || "Multiple Choice",
            }))
          );
          if (detail?.question_time_limit_seconds !== undefined) {
            setQuestionTimeLimitSeconds(detail.question_time_limit_seconds === null ? "" : String(detail.question_time_limit_seconds));
          }
          if (detail?.available_from) {
            setAvailableFrom(toDateTimeLocalInput(detail.available_from));
          }
          if (detail?.due_at) {
            setDueAt(toDateTimeLocalInput(detail.due_at));
          }
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Failed to load assessment data.");
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    loadData();
    return () => {
      mounted = false;
    };
  }, [quizId]);

  // Handlers for question mutations
  const handleUpdateQuestionText = (index: number, text: string) => {
    setQuestions((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], question: text };
      return next;
    });
  };

  const handleUpdateQuestionType = (index: number, type: QuizType) => {
    setQuestions((prev) => {
      const next = [...prev];
      const current = next[index];
      let newOptions = current.options;
      let newAnswer = current.answer;

      if (type === "True or False") {
        newOptions = ["True", "False"];
        if (newAnswer !== "True" && newAnswer !== "False") {
          newAnswer = "True";
        }
      } else if (type === "Multiple Choice" && newOptions.length < 2) {
        newOptions = ["Option A", "Option B", "Option C", "Option D"];
        newAnswer = newOptions[0];
      } else if (type === "Identification" || type === "Open Ended") {
        newOptions = [];
      }

      next[index] = {
        ...current,
        quiz_type: type,
        options: newOptions,
        answer: newAnswer,
      };
      return next;
    });
  };

  const handleUpdateOption = (qIndex: number, optIndex: number, text: string) => {
    setQuestions((prev) => {
      const next = [...prev];
      const q = next[qIndex];
      const oldOptText = q.options[optIndex];
      const updatedOpts = [...q.options];
      updatedOpts[optIndex] = text;

      // If the edited option was the current correct answer, update the answer reference too
      let updatedAnswer = q.answer;
      if (q.answer === oldOptText) {
        updatedAnswer = text;
      }

      next[qIndex] = { ...q, options: updatedOpts, answer: updatedAnswer };
      return next;
    });
  };

  const handleSetCorrectAnswer = (qIndex: number, answerText: string) => {
    setQuestions((prev) => {
      const next = [...prev];
      next[qIndex] = { ...next[qIndex], answer: answerText };
      return next;
    });
  };

  const handleAddOption = (qIndex: number) => {
    setQuestions((prev) => {
      const next = [...prev];
      const q = next[qIndex];
      const newOptionName = `Option ${String.fromCharCode(65 + q.options.length)}`;
      next[qIndex] = {
        ...q,
        options: [...q.options, newOptionName],
      };
      return next;
    });
  };

  const handleRemoveOption = (qIndex: number, optIndex: number) => {
    setQuestions((prev) => {
      const next = [...prev];
      const q = next[qIndex];
      const removedText = q.options[optIndex];
      const updatedOpts = q.options.filter((_, i) => i !== optIndex);
      let updatedAnswer = q.answer;
      if (updatedAnswer === removedText && updatedOpts.length > 0) {
        updatedAnswer = updatedOpts[0];
      }
      next[qIndex] = { ...q, options: updatedOpts, answer: updatedAnswer };
      return next;
    });
  };

  const handleDeleteQuestion = (qIndex: number) => {
    if (questions.length <= 1) {
      setError("An assessment must contain at least 1 question.");
      return;
    }
    setQuestions((prev) => prev.filter((_, i) => i !== qIndex));
    setError("");
  };

  const handleAddNewQuestion = () => {
    const newQ: Question = {
      question: "New question prompt here...",
      quiz_type: "Multiple Choice",
      options: ["Option A", "Option B", "Option C", "Option D"],
      answer: "Option A",
    };
    setQuestions((prev) => [...prev, newQ]);
  };

  const handleSave = async () => {
    if (!topic.trim()) {
      setError("Assessment topic title cannot be empty.");
      return;
    }

    if (questions.length === 0) {
      setError("Assessment must contain at least 1 question.");
      return;
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question.trim()) {
        setError(`Question #${i + 1} prompt cannot be empty.`);
        return;
      }
      if (!q.answer.trim()) {
        setError(`Question #${i + 1} must have a designated correct answer.`);
        return;
      }
      if (q.quiz_type === "Multiple Choice" && q.options.length < 2) {
        setError(`Question #${i + 1} must have at least 2 options.`);
        return;
      }
    }

    if (availableFrom && dueAt) {
      if (new Date(availableFrom).getTime() >= new Date(dueAt).getTime()) {
        setError("Available From must be earlier than the Deadline.");
        return;
      }
    }

    const timerValidation = validateQuestionTimeLimitSeconds(
      questionTimeLimitSeconds,
      Boolean(timerInputRef.current?.validity.badInput)
    );
    if (!timerValidation.valid) {
      setTimerError(timerValidation.error);
      setError(timerValidation.error || "Please enter a valid positive whole number for the question time limit.");
      timerInputRef.current?.focus();
      return;
    }

    setIsSaving(true);
    setError("");
    setTimerError(null);

    try {
      await updateQuiz(quizId, {
        topic: topic.trim(),
        questions,
        available_from: availableFrom ? new Date(availableFrom).toISOString() : null,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        question_time_limit_seconds: timerValidation.value,
      });

      // Instantly invalidate TanStack Query caches so previews and student views reflect changes immediately
      await queryClient.invalidateQueries({ queryKey: ["quiz", quizId] });
      await queryClient.invalidateQueries({ queryKey: ["quiz-answers", quizId] });
      await queryClient.invalidateQueries({ queryKey: ["quizzes"] });

      setSuccess("Assessment changes saved successfully!");
      setTimeout(async () => {
        await onSaved();
        onClose();
      }, 700);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update assessment.");
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-sm overflow-hidden modal-backdrop-anim">
      {/* Modal Surface */}
      <div className="relative w-full max-w-4xl max-h-[92vh] bg-[var(--bg-surface)] rounded-xl shadow-lg border border-[var(--border-default)] flex flex-col overflow-hidden text-[var(--text-primary)] modal-box-anim">

        {/* Modal Header */}
        <div className="px-6 py-4 bg-[var(--brand-forest)] text-white flex items-center justify-between gap-4 border-b border-white/15 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/10 text-white flex items-center justify-center shrink-0">
              <IconEdit size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white flex items-center gap-2 truncate">
                <span>Edit Assessment</span>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--brand-gold)] text-[#18181B]">
                  Faculty Studio
                </span>
              </h2>
              <p className="text-xs text-white/75 truncate">
                Update topic, questions, options, and verified answer keys
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 text-xs font-semibold"
          >
            Close
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1 bg-[var(--bg-canvas)]">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center space-y-3">
              <div className="w-8 h-8 border-2 border-[var(--border-default)] border-t-[var(--brand-pine)] rounded-full animate-spin" />
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Loading assessment details and curriculum questions...
              </p>
            </div>
          ) : (
            <>
              {/* Feedback Banners */}
              {error && (
                <div className="p-4 bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-lg text-[var(--status-danger-text)] text-xs font-medium flex items-start gap-2.5">
                  <div className="flex-1">
                    <p className="font-semibold">Cannot Save Assessment</p>
                    <p className="mt-0.5">{error}</p>
                  </div>
                </div>
              )}

              {success && (
                <div className="p-4 bg-[var(--brand-pine-tint)] border border-[var(--status-success-border)] rounded-lg text-[var(--brand-pine-hover)] text-xs font-semibold flex items-center gap-2.5">
                  <IconCheckCircle size={18} className="text-[var(--brand-pine)] shrink-0" />
                  <p>{success}</p>
                </div>
              )}

              {detailError && (
                <div className="p-4 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-lg text-[var(--status-warning-text)] text-xs font-medium flex items-start gap-2.5">
                  <div className="flex-1">
                    <p className="font-semibold">Assessment details failed to load</p>
                    <p className="mt-0.5">{detailError}</p>
                  </div>
                </div>
              )}

              {/* Assessment Topic Input */}
              <div className="p-5 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-default)] space-y-2">
                <label className="text-xs font-semibold text-[var(--text-primary)] block">
                  Assessment Topic / Title
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. Philippine History, Object Oriented Programming"
                  className="min-h-[44px] w-full px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg focus:outline-none focus:border-[var(--brand-pine)]"
                />
              </div>

              {/* Time Limit */}
              <div className="p-5 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-default)] space-y-2">
                <label
                  htmlFor="edit-question-time-limit"
                  className="text-xs font-semibold text-[var(--text-primary)] block"
                >
                  Time Limit per Question (Seconds)
                </label>
                <p id="edit-question-time-limit-hint" className="text-xs text-[var(--text-secondary)]">
                  Enter a positive whole number of seconds (1 or more), or leave blank for untimed.
                </p>
                <input
                  ref={timerInputRef}
                  id="edit-question-time-limit"
                  name="question_time_limit_seconds"
                  type="text"
                  inputMode="numeric"
                  value={questionTimeLimitSeconds}
                  onChange={(e) => {
                    const next = e.target.value;
                    setQuestionTimeLimitSeconds(next);
                    const check = validateQuestionTimeLimitSeconds(next, e.target.validity.badInput);
                    setTimerError(check.valid ? null : check.error);
                    if (
                      check.valid &&
                      error &&
                      (error === timerError ||
                        error.startsWith("Error: Time limit") ||
                        error.startsWith("Error: Enter a whole number"))
                    ) {
                      setError("");
                    }
                  }}
                  onBlur={(e) => {
                    const check = validateQuestionTimeLimitSeconds(
                      e.currentTarget.value,
                      e.currentTarget.validity.badInput
                    );
                    setTimerError(check.valid ? null : check.error);
                    if (
                      check.valid &&
                      error &&
                      (error === timerError ||
                        error.startsWith("Error: Time limit") ||
                        error.startsWith("Error: Enter a whole number"))
                    ) {
                      setError("");
                    }
                  }}
                  aria-invalid={timerError ? "true" : "false"}
                  aria-describedby={
                    timerError
                      ? "edit-question-time-limit-hint edit-question-time-limit-error"
                      : "edit-question-time-limit-hint"
                  }
                  placeholder="No time limit"
                  className={`min-h-[44px] w-full px-3.5 py-2 font-mono text-sm font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] border rounded-lg focus:outline-none tabular-nums ${
                    timerError
                      ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/40 focus:border-[var(--status-danger-text)]"
                      : "border-[var(--border-default)] focus:border-[var(--brand-pine)]"
                  }`}
                />
                {timerError && (
                  <p id="edit-question-time-limit-error" className="text-xs font-semibold text-[var(--status-danger-text)]">
                    {timerError}
                  </p>
                )}
              </div>

              {/* Assessment Schedule & Deadlines */}
              <div className="p-5 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-default)] space-y-3">
                <div>
                  <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                    Assessment Schedule &amp; Deadlines
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Set the assessment availability window and submission deadline.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--text-secondary)] block">
                      Available From
                    </label>
                    <input
                      aria-label="Available From"
                      type="datetime-local"
                      value={availableFrom}
                      onChange={(e) => setAvailableFrom(e.target.value)}
                      className="min-h-[44px] w-full px-3.5 py-2 font-mono text-xs text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg focus:outline-none focus:border-[var(--brand-pine)]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--text-secondary)] block">
                      Deadline / Due Date
                    </label>
                    <input
                      aria-label="Deadline / Due Date"
                      type="datetime-local"
                      value={dueAt}
                      onChange={(e) => setDueAt(e.target.value)}
                      className="min-h-[44px] w-full px-3.5 py-2 font-mono text-xs text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg focus:outline-none focus:border-[var(--brand-pine)]"
                    />
                  </div>
                </div>
                {availableFrom && dueAt && new Date(availableFrom).getTime() >= new Date(dueAt).getTime() && (
                  <p className="text-xs font-semibold text-[var(--status-danger-text)]">
                    Available From must be earlier than the Deadline.
                  </p>
                )}
              </div>

              {/* Questions Section */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                      Curriculum Questions ({questions.length})
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Configure question prompts, choices, and verified answer keys.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddNewQuestion}
                    className="min-h-[44px] px-4 bg-[var(--brand-pine)] hover:bg-[var(--brand-pine-hover)] text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <IconPlus size={14} />
                    <span>Add Question</span>
                  </button>
                </div>

                {/* Question Cards */}
                <div className="space-y-4">
                  {questions.map((q, qIdx) => {
                    const isMC = q.quiz_type === "Multiple Choice";
                    const isTF = q.quiz_type === "True or False";
                    const isIdent = q.quiz_type === "Identification";
                    const isOpen = q.quiz_type === "Open Ended";

                    return (
                      <div
                        key={qIdx}
                        className="p-5 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-default)] space-y-4"
                      >
                        {/* Question Card Header */}
                        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
                          <div className="flex items-center gap-2">
                            <span className="w-7 h-7 rounded-lg bg-[var(--brand-pine)] text-white font-mono font-semibold text-xs flex items-center justify-center tabular-nums">
                              {qIdx + 1}
                            </span>
                            <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">Question #{qIdx + 1}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              value={q.quiz_type || "Multiple Choice"}
                              onChange={(e) =>
                                handleUpdateQuestionType(qIdx, e.target.value as QuizType)
                              }
                              className="min-h-[36px] text-xs font-medium px-2.5 py-1 bg-[var(--bg-subtle)] border border-[var(--border-default)] rounded-lg text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand-pine)] cursor-pointer"
                            >
                              <option value="Multiple Choice">Multiple Choice</option>
                              <option value="True or False">True or False</option>
                              <option value="Identification">Identification</option>
                              <option value="Open Ended">Open Ended</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(qIdx)}
                              aria-label={`Delete question ${qIdx + 1}`}
                              className="w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)] flex items-center justify-center transition-colors cursor-pointer"
                              title="Delete Question"
                            >
                              <IconTrash size={15} />
                            </button>
                          </div>
                        </div>

                        {/* Question Prompt */}
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-[var(--text-secondary)]">
                            Question Prompt
                          </label>
                          <textarea
                            rows={2}
                            value={q.question}
                            onChange={(e) => handleUpdateQuestionText(qIdx, e.target.value)}
                            className="w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg focus:outline-none focus:border-[var(--brand-pine)] resize-y"
                            placeholder="Enter question text..."
                          />
                        </div>

                        {/* Format: Multiple Choice */}
                        {isMC && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-medium text-[var(--text-secondary)]">
                                Answer Choices (Select radio button for the correct key)
                              </label>
                              <button
                                type="button"
                                onClick={() => handleAddOption(qIdx)}
                                className="text-xs font-semibold text-[var(--brand-pine)] hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <IconPlus size={12} />
                                <span>Add Choice</span>
                              </button>
                            </div>

                            <div className="space-y-2">
                              {q.options.map((opt, optIdx) => {
                                const isCorrect = q.answer === opt;
                                return (
                                  <div
                                    key={optIdx}
                                    className={`flex items-center gap-2 p-2.5 rounded-lg border transition-colors ${
                                      isCorrect
                                        ? "bg-[var(--brand-pine-tint)]/60 border-[var(--status-success-border)]"
                                        : "bg-[var(--bg-surface)] border-[var(--border-default)]"
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`correct-ans-${qIdx}`}
                                      checked={isCorrect}
                                      onChange={() => handleSetCorrectAnswer(qIdx, opt)}
                                      className="w-4 h-4 cursor-pointer accent-[var(--brand-pine)]"
                                      title="Mark as correct answer"
                                    />
                                    <input
                                      type="text"
                                      value={opt}
                                      onChange={(e) =>
                                        handleUpdateOption(qIdx, optIdx, e.target.value)
                                      }
                                      placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                                      className="flex-1 px-2.5 py-1 text-xs text-[var(--text-primary)] bg-transparent focus:outline-none font-medium"
                                    />
                                    {isCorrect && (
                                      <span className="text-[11px] font-semibold text-[var(--brand-pine-hover)] bg-[var(--brand-pine-tint)] border border-[var(--status-success-border)] px-2 py-0.5 rounded-full shrink-0">
                                        Correct Key
                                      </span>
                                    )}
                                    {q.options.length > 2 && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveOption(qIdx, optIdx)}
                                        aria-label={`Remove option ${optIdx + 1}`}
                                        className="text-[var(--text-secondary)] hover:text-[var(--status-danger-text)] px-2 py-1 text-xs font-semibold cursor-pointer"
                                        title="Remove option"
                                      >
                                        Remove
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Format: True or False */}
                        {isTF && (
                          <div className="space-y-1.5 pt-1">
                            <label className="text-xs font-medium text-[var(--text-secondary)]">
                              Correct Answer
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                              {["True", "False"].map((val) => (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => handleSetCorrectAnswer(qIdx, val)}
                                  className={`min-h-[44px] py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                                    q.answer.toLowerCase() === val.toLowerCase()
                                      ? "bg-[var(--brand-pine)] text-white border-[var(--brand-pine)]"
                                      : "bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--border-default)]/50"
                                  }`}
                                >
                                  {val}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Format: Identification & Open Ended */}
                        {(isIdent || isOpen) && (
                          <div className="space-y-1.5 pt-1">
                            <label className="text-xs font-medium text-[var(--text-secondary)]">
                              {isIdent ? "Target Identification Term" : "Model Reference Answer / Grading Key"}
                            </label>
                            <input
                              type="text"
                              value={q.answer}
                              onChange={(e) => handleSetCorrectAnswer(qIdx, e.target.value)}
                              placeholder="Enter official answer key..."
                              className="min-h-[44px] w-full px-3.5 py-2 text-xs font-mono text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg focus:outline-none focus:border-[var(--brand-pine)]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="px-6 py-4 bg-[var(--bg-surface)] border-t border-[var(--border-default)] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="min-h-[44px] px-5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isLoading || isSaving}
            className="min-h-[44px] px-5 bg-[var(--brand-pine)] hover:bg-[var(--brand-pine-hover)] text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Saving Changes...</span>
              </>
            ) : (
              <>
                <IconCheckCircle size={15} />
                <span>Save Assessment Changes</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
