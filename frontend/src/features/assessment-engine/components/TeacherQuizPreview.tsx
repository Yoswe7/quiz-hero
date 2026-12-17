"use client";

import Link from "next/link";
import { Question } from "@/types/quiz";
import { IconArrowLeft } from "@/components/icons";

interface Props {
  topic: string;
  questions: Question[];
  quizType: string;
  onBack?: () => void;
}

export default function TeacherQuizPreview({ topic, questions, quizType, onBack }: Props) {
  return (
    <div className="space-y-6 print:space-y-0">
      <div className="flex flex-col gap-4 border-b border-[var(--border-default)] pb-5 sm:flex-row sm:items-start sm:justify-between print:hidden">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">{topic}</h2>
          <p className="mt-1 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
            {questions.length} {questions.length === 1 ? "question" : "questions"} &middot; {quizType}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <IconArrowLeft size={15} />
              <span>Back to Studio</span>
            </button>
          ) : (
            <Link
              href="/studio"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <IconArrowLeft size={15} />
              <span>Back to Studio</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            Print Test Paper
          </button>
        </div>
      </div>

      <article className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-6 text-[var(--text-primary)] sm:px-8 print:border-0 print:px-0 print:py-0">
        <header className="border-b-2 border-[var(--text-primary)] pb-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.16em]">Cavite State University – Imus Campus</p>
          <h1 className="mt-2 text-xl font-bold uppercase tracking-wide">{topic}</h1>
          <p className="mt-1 text-sm text-stone-600">{quizType} Assessment</p>
          <div className="mt-6 grid grid-cols-2 gap-6 text-left text-sm sm:grid-cols-3">
            <span>Name: ______________________________</span>
            <span>Section: __________________</span>
            <span className="col-span-2 sm:col-span-1">Date: __________________</span>
          </div>
        </header>

        <section className="mt-7 space-y-7">
          {questions.map((question, index) => (
            <div key={`${question.question}-${index}`} className="break-inside-avoid space-y-3">
              <p className="text-base font-semibold leading-relaxed">
                {index + 1}. {question.question}
              </p>

              {question.options && question.options.length > 0 ? (
                <div className="grid gap-2 pl-5 text-sm sm:grid-cols-2">
                  {question.options.map((option, optionIndex) => (
                    <p key={option}>
                      {String.fromCharCode(65 + optionIndex)}. {option}
                    </p>
                  ))}
                </div>
              ) : (
                <div className="space-y-2 pl-5 text-sm text-stone-500">
                  <p>Answer: ____________________________________________________</p>
                  {question.quiz_type === "Open Ended" && <p>________________________________________________________________</p>}
                </div>
              )}
            </div>
          ))}
        </section>
      </article>

      <section className="break-before-page border-t border-[var(--border-default)] pt-6 print:mt-12">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Answer Key (Faculty Reference)</h2>
        </div>
        <ol className="grid gap-3 text-sm sm:grid-cols-2">
          {questions.map((question, index) => (
            <li key={`answer-${question.question}-${index}`} className="break-inside-avoid rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5">
              <span className="font-mono font-semibold text-[var(--text-secondary)] tabular-nums">{index + 1}. </span>
              <span className="font-semibold text-[var(--brand-pine-hover)]">Answer:</span> {question.answer}
              {question.explanation && (
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">Explanation:</span> {question.explanation}
                </p>
              )}
              {question.grading_rubric && (
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">Grading rubric:</span> {question.grading_rubric}
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
