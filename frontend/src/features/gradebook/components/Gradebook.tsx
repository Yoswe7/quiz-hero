"use client";

import { useState } from "react";
import { GradeSubmission } from "@/types/quiz";
import { fetchGrades, fetchStudentProgress, StudentProgress } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import {
  IconArrowLeft,
  IconRefresh,
  IconBarChart,
  IconCheckCircle,
  IconXCircle,
} from "@/components/icons";

interface Props {
  role: "teacher" | "student";
  studentName?: string;
  studentEmail?: string;
  onBack: () => void;
}

export default function Gradebook({ role, studentName, studentEmail, onBack }: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubmission, setSelectedSubmission] = useState<GradeSubmission | null>(null);

  const { data: grades = [], isLoading, refetch } = useQuery({
    queryKey: ["grades", role, studentEmail],
    queryFn: () => fetchGrades(),
  });
  const { data: progress, isLoading: isProgressLoading, error: progressError } = useQuery<StudentProgress>({
    queryKey: ["student-progress", studentEmail],
    queryFn: fetchStudentProgress,
    enabled: role === "student",
  });

  const filteredGrades = grades.filter((g) => {
    const q = searchQuery.toLowerCase();
    return (
      g.topic.toLowerCase().includes(q) ||
      g.student_name.toLowerCase().includes(q) ||
      (g.student_email && g.student_email.toLowerCase().includes(q))
    );
  });

  const getFinalScore = (g: GradeSubmission) =>
    g.final_score ?? g.adjusted_score ?? g.raw_score ?? g.score;

  const exportToCSV = () => {
    if (grades.length === 0) return;

    const sanitizeField = (val: string) => `"${val.replace(/[\r\n]+/g, " ").replace(/"/g, '""').trim()}"`;

    const headers = ["Student Name", "Student Email", "Assessment Topic", "Score", "Total Questions", "Percentage (%)", "Date"];
    const rows = grades.map((g) => [
      sanitizeField(g.student_name || "Student"),
      sanitizeField(g.student_email || ""),
      sanitizeField(g.topic || "Assessment"),
      getFinalScore(g),
      g.total_questions,
      g.percentage,
      sanitizeField(g.created_at || new Date().toISOString()),
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((e) => e.join(","))].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement("a");
    link.href = url;
    link.download = `CvSU_Imus_Gradebook_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="view-transition space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-default)] pb-5 sm:flex-row sm:items-center">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)] cursor-pointer"
          >
            <IconArrowLeft size={14} />
            <span>Return to Dashboard</span>
          </button>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">
            {role === "teacher" ? "Institutional Gradebook" : "Academic Assessment Record"}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {role === "teacher"
              ? "All recorded student submissions across active curriculum assessments"
              : `Logged submissions for ${studentEmail || studentName}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {role === "teacher" && grades.length > 0 && (
            <button
              type="button"
              onClick={exportToCSV}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--brand-pine)] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer"
            >
              <span>Export CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isLoading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <IconRefresh size={14} className={isLoading ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Search Filter */}
      {role === "student" && (
        <StudentProgressPanel
          progress={progress}
          isLoading={isProgressLoading}
          error={progressError}
        />
      )}

      {grades.length > 0 && (
        <div>
          <input
            type="text"
            placeholder={role === "teacher" ? "Filter by student name, email, or topic..." : "Filter by topic..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--brand-pine)] focus:outline-none"
          />
        </div>
      )}

      {/* Table / Cards */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : filteredGrades.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center space-y-2 view-transition">
          <div className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--brand-pine)]">
            <IconBarChart size={22} />
          </div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {searchQuery ? "No matching records found" : "No Submissions Recorded"}
          </p>
          <p className="mx-auto max-w-sm text-xs text-[var(--text-secondary)]">
            {role === "teacher"
              ? "Completed assessments from enrolled students will appear here in real-time."
              : "Complete an assessment from the portal to view your permanent score record."}
          </p>
        </div>
      ) : role === "teacher" ? (
        <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="gradebook-table-caption"
            className="overflow-x-auto focus:outline-none"
          >
            <table className="w-full border-separate border-spacing-0 text-left text-xs">
              <caption id="gradebook-table-caption" className="sr-only">
                Faculty gradebook student submissions
              </caption>
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-semibold uppercase tracking-wider">
                <tr>
                  <th scope="col" className="sticky left-0 z-10 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-3.5">Student</th>
                  <th scope="col" className="border-b border-[var(--border-default)] px-4 py-3.5">Institutional Email</th>
                  <th scope="col" className="border-b border-[var(--border-default)] px-4 py-3.5">Topic</th>
                  <th scope="col" className="border-b border-[var(--border-default)] px-4 py-3.5 text-center">Score</th>
                  <th scope="col" className="border-b border-[var(--border-default)] px-4 py-3.5 text-center">Tab Switches</th>
                  <th scope="col" className="border-b border-[var(--border-default)] px-4 py-3.5 text-center">Status</th>
                  <th scope="col" className="border-b border-[var(--border-default)] px-4 py-3.5 text-right">Rating</th>
                  <th scope="col" className="border-b border-[var(--border-default)] px-4 py-3.5 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] text-[var(--text-primary)]">
                {filteredGrades.map((g, idx) => {
                  const tabSwitches = g.tab_switch_events?.length ?? 0;
                  return (
                    <tr key={g.id ?? idx} className="group transition-colors hover:bg-[var(--bg-subtle)]/50">
                      <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-[var(--bg-surface)] px-4 py-3.5 text-left font-semibold text-[var(--text-primary)] transition-colors group-hover:bg-[var(--bg-subtle)]/50">
                        {g.student_name}
                      </th>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        {g.student_email || "—"}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3.5 font-medium text-[var(--text-primary)]">{g.topic}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {getFinalScore(g)} / {g.total_questions}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center font-mono tabular-nums">
                        {tabSwitches > 0 ? (
                          <span className="inline-flex items-center rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-warning-text)]">
                            {tabSwitches}
                          </span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">0</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        {g.is_verified ? (
                          <span className="inline-flex items-center rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-pine-hover)]">
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-warning-text)]">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                            g.percentage >= 75
                              ? "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]"
                              : g.percentage >= 50
                              ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]"
                              : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]"
                          }`}
                        >
                          {g.percentage}%
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedSubmission(g)}
                          className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--brand-pine)] hover:bg-[var(--brand-pine-tint)] hover:text-[var(--brand-pine-hover)] cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGrades.map((g, idx) => (
            <div
              key={g.id ?? idx}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5"
            >
              <div className="space-y-1">
                <p className="text-base font-semibold text-[var(--text-primary)]">{g.topic}</p>
                <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                  Score: <span className="font-mono font-semibold text-[var(--text-primary)]">{g.score}</span> of{" "}
                  <span className="font-mono">{g.total_questions}</span> points
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={`rounded-full border px-3 py-1 font-mono text-xs font-semibold tabular-nums ${
                    g.percentage >= 75
                      ? "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]"
                      : g.percentage >= 50
                      ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]"
                      : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]"
                  }`}
                >
                  {g.percentage}%
                </span>

                {g.answers && g.answers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSubmission(g)}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--border-default)]/50 cursor-pointer"
                  >
                    View Details
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Submission Deep-Dive Inspection Modal */}
      {selectedSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs modal-backdrop-anim sm:p-6">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-lg modal-box-anim">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-white/15 bg-[var(--brand-forest)] p-6 text-white">
              <div>
                <h3 className="text-lg font-semibold text-white">{selectedSubmission.topic}</h3>
                <p className="mt-0.5 text-xs text-white/80">
                  Student: <span className="font-semibold text-white">{selectedSubmission.student_name}</span>
                  {selectedSubmission.student_email && ` (${selectedSubmission.student_email})`}
                </p>
                {selectedSubmission.faculty_remarks && (
                  <p className="mt-1 text-xs text-white/80">
                    Faculty remarks: <span className="font-medium text-white">{selectedSubmission.faculty_remarks}</span>
                  </p>
                )}
                {selectedSubmission.is_verified ? (
                  <p className="mt-1 text-xs text-[var(--brand-gold)]">
                    Verified by Faculty
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[var(--brand-gold)]">
                    Pending Verification
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="rounded-full bg-[var(--brand-gold)] px-3 py-1 font-mono text-xs font-semibold text-[#18181B] tabular-nums">
                  {getFinalScore(selectedSubmission)}/{selectedSubmission.total_questions} ({selectedSubmission.percentage}%)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSubmission(null)}
                  aria-label="Close inspection modal"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-xs font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Modal Body: Answer-by-Answer Review */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[var(--bg-canvas)] p-6">
              {(selectedSubmission.tab_switch_events?.length ?? 0) > 0 && (
                <section className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 text-xs text-[var(--status-warning-text)]">
                  <h4 className="font-semibold tabular-nums">
                    Tab-switch events: {selectedSubmission.tab_switch_events?.length} &middot; penalty: {selectedSubmission.integrity_penalty_points ?? 0} percentage points
                  </h4>
                  <ul className="mt-2 space-y-1 font-mono tabular-nums">
                    {selectedSubmission.tab_switch_events?.map((event, index) => (
                      <li key={`${event}-${index}`}>{new Date(event).toLocaleString()}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs opacity-90">
                    These are browser visibility events and do not prove why the page became hidden.
                  </p>
                </section>
              )}
              {!selectedSubmission.answers || selectedSubmission.answers.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                  No itemized answer breakdown recorded for this submission.
                </p>
              ) : (
                selectedSubmission.answers.map((item, idx) => (
                  <div
                    key={idx}
                    className={`space-y-2 rounded-xl border p-4 text-xs ${
                      item.is_correct
                        ? "border-[var(--border-default)] bg-[var(--bg-surface)]"
                        : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/45"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 font-semibold text-[var(--text-primary)]">
                      {item.is_correct ? (
                        <IconCheckCircle size={18} className="mt-0.5 shrink-0 text-[var(--brand-pine)]" />
                      ) : (
                        <IconXCircle size={18} className="mt-0.5 shrink-0 text-[var(--status-danger-text)]" />
                      )}
                      <span>
                        <span className="font-mono text-[var(--text-secondary)] tabular-nums">{idx + 1}. </span>
                        {item.question}
                      </span>
                    </div>

                    <div className="space-y-1 pl-6">
                      <p className="text-[var(--text-secondary)]">
                        Submitted answer: <span className="font-semibold text-[var(--text-primary)]">{item.user_answer || "—"}</span>
                      </p>
                      {!item.is_correct && (
                        <p className="font-medium text-[var(--brand-pine-hover)]">
                          Verified answer: <span className="font-semibold">{item.correct_answer}</span>
                        </p>
                      )}
                      {item.ai_feedback && (
                        <p className="border-t border-[var(--border-default)] pt-1.5 text-[var(--text-secondary)]">
                          Evaluation note: {item.ai_feedback}
                        </p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-4 text-right">
              <button
                type="button"
                onClick={() => setSelectedSubmission(null)}
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-pine)] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer"
              >
                Close Inspection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StudentProgressPanel({
  progress,
  isLoading,
  error,
}: {
  progress?: StudentProgress;
  isLoading: boolean;
  error: Error | null;
}) {
  if (isLoading) {
    return (
      <div className="grid gap-3 sm:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="skeleton h-24 rounded-xl" />
        ))}
      </div>
    );
  }
  if (error || !progress) {
    return (
      <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-xs font-semibold text-[var(--status-danger-text)]">
        Progress could not be loaded. Your assessment records are still available below.
      </div>
    );
  }

  const cards = [
    ["Average Score", `${progress.summary.average_percentage}%`],
    ["Assessments Completed", progress.summary.assessments_completed],
    ["Study Streak", `${progress.summary.study_streak_days} days`],
    ["Due Reviews", progress.srs.due_reviews],
  ];

  return (
    <section className="space-y-4" aria-labelledby="progress-heading">
      <div>
        <h3 id="progress-heading" className="text-lg font-semibold text-[var(--text-primary)]">
          Learning Progress
        </h3>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Scores show assessment performance; retention grows as you complete review sessions.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[var(--brand-pine)] tabular-nums">
              {value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
          <h4 className="text-sm font-semibold text-[var(--text-primary)]">Topic Mastery</h4>
          {progress.topics.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--text-secondary)]">
              Complete an assessment to start tracking topic progress.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {progress.topics.map((topic) => (
                <div key={topic.topic}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-semibold text-[var(--text-primary)]">{topic.topic}</span>
                    <span className="shrink-0 font-mono font-semibold text-[var(--brand-pine)] tabular-nums">
                      {topic.average_percentage}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full bg-[var(--brand-pine)]"
                      style={{ width: `${Math.min(topic.average_percentage, 100)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {topic.mastery} &middot; {topic.attempts} attempt{topic.attempts === 1 ? "" : "s"} &middot; best {topic.best_percentage}%
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/60 p-5">
          <h4 className="text-sm font-semibold text-[var(--status-warning-text)]">Recommended Topics</h4>
          {progress.recommendations.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--status-warning-text)]">
              No topics need extra attention yet. Keep practicing to maintain your progress.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {progress.recommendations.map((recommendation) => (
                <li key={recommendation.topic} className="text-xs text-[var(--status-warning-text)]">
                  <p className="font-semibold">{recommendation.topic}</p>
                  <p className="mt-0.5 opacity-90">{recommendation.reason}</p>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 border-t border-[var(--status-warning-border)] pt-4 text-xs text-[var(--status-warning-text)] tabular-nums">
            <span className="font-semibold">{progress.srs.retention_percentage}% retention</span>
            <span className="opacity-85">
              {" "}&middot; {progress.srs.reviewed_items}/{progress.srs.total_items} review items practiced
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
