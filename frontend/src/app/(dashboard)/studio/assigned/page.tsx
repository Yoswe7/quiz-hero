"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth/AuthContext";
import { fetchFacultyAssignedAssessments } from "@/lib/api";
import { IconRefresh } from "@/components/icons";

export default function AssignedAssessmentsPage() {
  const { user, isLoaded } = useAuth();
  const { data: assessments = [], isLoading, refetch } = useQuery({
    queryKey: ["faculty-assigned-assessments"],
    queryFn: fetchFacultyAssignedAssessments,
    enabled: isLoaded && user?.role?.toLowerCase() === "teacher",
  });

  if (!isLoaded || !user || user.role?.toLowerCase() !== "teacher") return null;

  return (
    <div className="view-transition space-y-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-default)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">Assigned Assessments</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Students listed here have been assigned an assessment but have not completed it yet.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isLoading}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 self-start rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] sm:self-auto cursor-pointer"
        >
          <IconRefresh size={13} className={isLoading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => (
            <div key={item} className="skeleton h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : assessments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center text-xs text-[var(--text-secondary)]">
          No students are currently waiting on an assigned assessment.
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-default)] overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {assessments.map((assessment) => (
            <section key={assessment.id} className="p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">{assessment.topic}</h3>
                  <p className="mt-1 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    {assessment.quiz_type} &middot; {assessment.question_count} questions
                  </p>
                </div>
                <span className="self-start rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-warning-text)] tabular-nums">
                  {assessment.pending_student_emails.length} pending
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {assessment.pending_student_emails.map((email) => (
                  <span
                    key={email}
                    className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)]"
                  >
                    {email}
                  </span>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}