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
    <div className="view-transition space-y-8">
      <div className="flex items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <p className="text-sm font-semibold text-cvsu-green">Student Studio</p>
          <h2 className="mt-2 font-syne text-2xl tracking-tight text-[#1C1C1C]">My Classes</h2>
          <p className="mt-1 text-sm text-stone-600">
            View the classes you have joined and their course details.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void Promise.all([classroomsQuery.refetch(), quizzesQuery.refetch()]);
          }}
          disabled={isFetching}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-stone-300 bg-[#F7F7F2] px-3 py-1.5 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-200 disabled:opacity-50"
        >
          <IconRefresh size={13} className={isFetching ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {classroomsQuery.isLoading ? (
        <div className="space-y-4" aria-label="Loading joined classes">
          {[1, 2].map((item) => (
            <div key={item} className="skeleton h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : classroomsQuery.error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800" role="alert">
          <p>
            {classroomsQuery.error instanceof Error
              ? classroomsQuery.error.message
              : "Could not load your classes."}
          </p>
          <button
            type="button"
            onClick={() => void classroomsQuery.refetch()}
            className="mt-3 font-semibold underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      ) : classrooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 px-6 py-12 text-center">
          <h3 className="font-syne text-lg font-semibold text-[#1C1C1C]">No joined classes yet</h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
            Join a class with the <span className="font-semibold">+</span> button in the top bar.
            Your classes will appear here.
          </p>
        </div>
      ) : (
        <>
          {quizzesQuery.error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
              Could not load assigned assessments:{" "}
              {quizzesQuery.error instanceof Error
                ? quizzesQuery.error.message
                : "Please try again."}
              <button
                type="button"
                onClick={() => void quizzesQuery.refetch()}
                className="ml-2 font-semibold underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          )}
          <div className="space-y-5">
            {classrooms.map((classroom) => {
              const details = getClassDetails(classroom);
              const assignedQuizzes = (quizzesQuery.data ?? []).filter((quiz) =>
                belongsToClass(quiz, classroom)
              );
              return (
                <article
                  key={classroom.id}
                  className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6"
                >
                  <h3 className="font-syne text-lg font-semibold tracking-tight text-[#1C1C1C]">
                    {classroom.name}
                  </h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {details.length > 0 ? (
                      details.map((detail) => (
                        <span
                          key={detail}
                          className="rounded-full border border-cvsu-green/20 bg-cvsu-light px-3 py-1 text-xs font-semibold text-cvsu-green"
                        >
                          {detail}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-stone-500">No course details provided</span>
                    )}
                  </div>
                  <p className="mt-4 border-t border-stone-100 pt-3 text-xs text-stone-500">
                    Instructor: {classroom.created_by_email}
                  </p>

                  <section className="mt-5 border-t border-stone-100 pt-4">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-sm font-semibold text-[#1C1C1C]">
                        Assigned assessments
                      </h4>
                      {!quizzesQuery.error && !quizzesQuery.isLoading && (
                        <span className="text-xs text-stone-500">
                          {assignedQuizzes.length}
                        </span>
                      )}
                    </div>
                    {quizzesQuery.isLoading ? (
                      <p className="mt-3 text-xs text-stone-500">Loading assessments...</p>
                    ) : quizzesQuery.error ? (
                      <p className="mt-3 text-xs text-stone-500">
                        Assessment list unavailable.
                      </p>
                    ) : assignedQuizzes.length === 0 ? (
                      <p className="mt-3 text-xs text-stone-500">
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
                              className={`flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition ${
                                locked
                                  ? "cursor-not-allowed border-stone-200 bg-stone-50 text-stone-500"
                                  : "border-stone-200 bg-white hover:border-cvsu-green hover:bg-cvsu-light/30"
                              }`}
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold">
                                  {quiz.topic}
                                </span>
                                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500">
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
                              <IconArrowRight size={16} className="shrink-0" />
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
