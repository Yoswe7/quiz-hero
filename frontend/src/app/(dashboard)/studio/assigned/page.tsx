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
    <div className="view-transition space-y-8">
      <div className="flex flex-col gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-cvsu-green">Faculty assignment tracking</p>
          <h2 className="mt-2 font-syne text-2xl tracking-tight text-[#1C1C1C]">Assigned Assessments</h2>
          <p className="mt-1 text-xs text-stone-500">
            Students listed here have been assigned an assessment but have not completed it yet.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isLoading}
          className="flex items-center justify-center gap-1.5 self-start rounded-full border border-stone-300 bg-[#F7F7F2] px-3 py-1.5 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-200 sm:self-auto"
        >
          <IconRefresh size={13} className={isLoading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => (
            <div key={item} className="skeleton h-28 w-full rounded-3xl" />
          ))}
        </div>
      ) : assessments.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-[#F7F7F2]/60 p-10 text-center text-xs text-stone-500">
          No students are currently waiting on an assigned assessment.
        </div>
      ) : (
        <div className="divide-y divide-stone-200 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xs">
          {assessments.map((assessment) => (
            <section key={assessment.id} className="p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#1C1C1C]">{assessment.topic}</h3>
                  <p className="mt-1 text-xs text-stone-500">
                    {assessment.quiz_type} · {assessment.question_count} questions
                  </p>
                </div>
                <span className="self-start rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700">
                  {assessment.pending_student_emails.length} pending
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {assessment.pending_student_emails.map((email) => (
                  <span
                    key={email}
                    className="rounded-full border border-stone-200 bg-[#F7F7F2] px-3 py-1.5 font-mono text-xs text-stone-700"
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