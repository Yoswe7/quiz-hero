"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth/AuthContext";
import { fetchClassrooms, fetchClassroomMembers } from "@/lib/api";
import { IconRefresh } from "@/components/icons";

export default function EnrolledStudentsPage() {
  const { user, isLoaded } = useAuth();
  const [selectedClassId, setSelectedClassId] = useState("");
  const { data: classrooms = [] } = useQuery({
    queryKey: ["classrooms", "teacher"],
    queryFn: () => fetchClassrooms(),
    enabled: isLoaded && user?.role?.toUpperCase() === "TEACHER",
  });
  const selectedClass = selectedClassId || classrooms[0]?.id || "";
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["classroom-members", selectedClass],
    queryFn: () => fetchClassroomMembers(selectedClass),
    enabled: Boolean(selectedClass),
  });

  if (!isLoaded || !user || user.role?.toUpperCase() !== "TEACHER") return null;

  return (
    <div className="view-transition space-y-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border-default)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">Enrolled Students</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">View students who joined through your class invite code and their assessment status.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={selectedClass} onChange={(event) => setSelectedClassId(event.target.value)} className="min-h-[44px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--brand-pine)] focus:outline-none">
            {classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
          </select>
          <button type="button" onClick={() => refetch()} disabled={isLoading || !selectedClass} aria-label="Refresh roster" className="inline-flex min-h-[44px] w-11 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer">
            <IconRefresh size={14} className={isLoading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>
      {!selectedClass ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center text-xs text-[var(--text-secondary)]">Create a class and share its invite code to enroll students.</div>
      ) : isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map((item) => <div key={item} className="skeleton h-24 rounded-xl" />)}</div>
      ) : data?.members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center text-xs text-[var(--text-secondary)]">No students have joined this class yet.</div>
      ) : (
        <div className="divide-y divide-[var(--border-default)] overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          {data?.members.map((member) => (
            <div key={member.student_email} className="p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-mono text-sm font-semibold text-[var(--text-primary)]">{member.student_email}</p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">Joined {new Date(member.joined_at).toLocaleDateString()}</p>
                </div>
                <span className="self-start sm:self-auto rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--brand-pine-hover)] tabular-nums">{member.assigned_assessments.length} assigned</span>
              </div>
              {member.assigned_assessments.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {member.assigned_assessments.map((assessment) => (
                    <span key={assessment.id} className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${assessment.completed ? "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]" : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]"}`}>
                      {assessment.topic} &middot; {assessment.completed ? "Completed" : "Pending"}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
