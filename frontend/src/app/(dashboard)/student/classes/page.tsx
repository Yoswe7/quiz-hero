"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { fetchClassrooms, fetchQuizzes } from "@/lib/api";
import { formatManilaDateTime } from "@/lib/dateUtils";
import { IconArrowRight, IconRefresh } from "@/components/icons";
import type { Classroom, PublishedQuiz } from "@/types/quiz";

function getClassDetails(classroom: Classroom): string[] {
  return [
    classroom.course_code,
    classroom.class_section ? `Section ${classroom.class_section}` : undefined,
  ].filter((detail): detail is string => Boolean(detail));
}

function belongsToClass(quiz: PublishedQuiz, classroom: Classroom): boolean {
  if (quiz.classroom_id) return quiz.classroom_id === classroom.id;

  const normalize = (value?: string) => value?.trim().toLowerCase() || "";
  const courseCode = normalize(classroom.course_code);
  const classSection = normalize(classroom.class_section);
  return Boolean(
    courseCode &&
      classSection &&
      normalize(quiz.course_code) === courseCode &&
      normalize(quiz.class_section) === classSection
  );
}

export default function StudentClassesPage() {
  const router = useRouter();
  const classroomsQuery = useQuery({
    queryKey: ["classrooms", "student"],
    queryFn: () => fetchClassrooms(),
  });
  const quizzesQuery = useQuery({
    queryKey: ["quizzes"],
    queryFn: fetchQuizzes,
  });
  const classrooms = classroomsQuery.data ?? [];
  const isFetching = classroomsQuery.isFetching || quizzesQuery.isFetching;

  return (
    <div className="view-transition space-y-6">
      <div className="flex items-end justify-between gap-4 border-b border-[var(--border-default)] pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">My Classes</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            View the classes you have joined and their assigned assessments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void Promise.all([classroomsQuery.refetch(), quizzesQuery.refetch()]);
          }}
          disabled={isFetching}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
        >
          <IconRefresh size={13} className={isFetching ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {classroomsQuery.isLoading ? (
        <div className="space-y-4" aria-label="Loading joined classes">
          {[1, 2].map((item) => (
            <div key={item} className="skeleton h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : classroomsQuery.error ? (
        <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-5 text-sm text-[var(--status-danger-text)]" role="alert">
          <p>
            {classroomsQuery.error instanceof Error
              ? classroomsQuery.error.message
              : "Could not load your classes."}
          </p>
          <button
            type="button"
            onClick={() => void classroomsQuery.refetch()}
            className="mt-3 font-semibold underline underline-offset-2 cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : classrooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">No joined classes yet</h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
            Join a class with the <span className="font-semibold">Join Class</span> button in the top bar.
          </p>
        </div>
      ) : (
        <>
          {quizzesQuery.error && (
            <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger-text)]" role="alert">
              Could not load assigned assessments:{" "}
              {quizzesQuery.error instanceof Error
                ? quizzesQuery.error.message
                : "Please try again."}
              <button
                type="button"
                onClick={() => void quizzesQuery.refetch()}
                className="ml-2 font-semibold underline underline-offset-2 cursor-pointer"
              >
                Try again
              </button>
            </div>
          )}
          <div className="space-y-4">
            {classrooms.map((classroom) => {
              const details = getClassDetails(classroom);
              const assignedQuizzes = (quizzesQuery.data ?? []).filter((quiz) =>
                belongsToClass(quiz, classroom)
              );
              return (
                <article
                  key={classroom.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6"
                >
                  <h3 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                    {classroom.name}
                  </h3>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {details.length > 0 ? (
                      details.map((detail) => (
                        <span
                          key={detail}
                          className="rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-2.5 py-0.5 text-xs font-medium text-[var(--brand-pine-hover)]"
                        >
                          {detail}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[var(--text-secondary)]">No course details provided</span>
                    )}
                  </div>
                  <p className="mt-4 border-t border-[var(--border-default)] pt-3 font-mono text-xs text-[var(--text-secondary)]">
                    Instructor: {classroom.created_by_email}
                  </p>

                  <section className="mt-4 border-t border-[var(--border-default)] pt-4">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                        Assigned Assessments
                      </h4>
                      {!quizzesQuery.error && !quizzesQuery.isLoading && (
                        <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                          {assignedQuizzes.length}
                        </span>
                      )}
                    </div>
                    {quizzesQuery.isLoading ? (
                      <p className="mt-3 text-xs text-[var(--text-secondary)]">Loading assessments...</p>
                    ) : quizzesQuery.error ? (
                      <p className="mt-3 text-xs text-[var(--text-secondary)]">
                        Assessment list unavailable.
                      </p>
                    ) : assignedQuizzes.length === 0 ? (
                      <p className="mt-3 text-xs text-[var(--text-secondary)]">
                        No assessments have been assigned to this class or section yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {assignedQuizzes.map((quiz) => {
                          const status = quiz.availability_status ?? "available";
                          const locked =
                            status !== "available" || Boolean(quiz.retake_locked);
                          return (
                            <button
                              key={quiz.id}
                              type="button"
                              disabled={locked}
                              onClick={() => router.push(`/quiz/${quiz.id}`)}
                              className={`flex min-h-[48px] w-full items-center justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-colors ${
                                locked
                                  ? "cursor-not-allowed border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                                  : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--brand-pine)] hover:bg-[var(--brand-pine-tint)]/40 cursor-pointer"
                              }`}
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                                  {quiz.topic}
                                </span>
                                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                                  <span>
                                    {quiz.question_count} question
                                    {quiz.question_count === 1 ? "" : "s"}
                                  </span>
                                  {status === "upcoming" && (
                                    <span>
                                      Available {formatManilaDateTime(quiz.available_from)}
                                    </span>
                                  )}
                                  {status === "closed" && <span>Deadline passed</span>}
                                  {quiz.due_at && status !== "closed" && (
                                    <span>Due {formatManilaDateTime(quiz.due_at)}</span>
                                  )}
                                  {quiz.retake_locked && <span>Attempt limit reached</span>}
                                </span>
                              </span>
                              <IconArrowRight size={16} className="shrink-0 text-[var(--text-secondary)]" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
