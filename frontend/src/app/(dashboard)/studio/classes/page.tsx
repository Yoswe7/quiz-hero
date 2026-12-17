"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { archiveClassroom, createClassroom, fetchClassrooms } from "@/lib/api";
import { Classroom } from "@/types/quiz";
import { IconRefresh } from "@/components/icons";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { clearDraft, readDraft, writeDraft } from "@/lib/draftRecovery";

export default function ClassesPage() {
  const { user, isLoaded } = useAuth();
  const queryClient = useQueryClient();
  const isTeacher = isLoaded && user?.role?.toLowerCase() === "teacher";
  const draftKey = `quiz-hero:draft:class:${user?.email?.toLowerCase() || "anonymous"}`;
  const [savedDraft] = useState<{
    className: string;
    courseCode: string;
    classSection: string;
  } | null>(() => readDraft(draftKey));

  const { data: classrooms = [], isLoading, refetch } = useQuery({
    queryKey: ["classrooms", "teacher", { includeArchived: true }],
    queryFn: () => fetchClassrooms(true),
    enabled: isTeacher,
  });

  const [className, setClassName] = useState(savedDraft?.className || "");
  const [courseCode, setCourseCode] = useState(savedDraft?.courseCode || "");
  const [classSection, setClassSection] = useState(savedDraft?.classSection || "");
  const [classError, setClassError] = useState("");
  const [actionError, setActionError] = useState("");
  const [creatingClass, setCreatingClass] = useState(false);
  const [showDraftNotice, setShowDraftNotice] = useState(Boolean(savedDraft));
  const [classFilter, setClassFilter] = useState<"active" | "archived">("active");
  const [archiveTarget, setArchiveTarget] = useState<Classroom | null>(null);
  const [archivePendingId, setArchivePendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!className && !courseCode && !classSection) return;
    const timeout = window.setTimeout(() => {
      writeDraft(draftKey, { className, courseCode, classSection });
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [className, classSection, courseCode, draftKey]);

  const handleSetArchived = async (classroom: Classroom, isArchived: boolean) => {
    setArchivePendingId(classroom.id);
    setActionError("");
    try {
      await archiveClassroom(classroom.id, isArchived);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["classrooms", "teacher"] }),
        queryClient.invalidateQueries({ queryKey: ["quizzes", "teacher"] }),
      ]);
      setArchiveTarget(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update the class.");
    } finally {
      setArchivePendingId(null);
    }
  };

  if (!isLoaded || !user || !isTeacher) return null;
  const visibleClassrooms = classrooms.filter((classroom) =>
    classFilter === "archived" ? classroom.is_archived : !classroom.is_archived
  );

  const handleCreateClass = async () => {
    if (!className.trim()) {
      setClassError("Enter a class name.");
      return;
    }
    setCreatingClass(true);
    setClassError("");
    try {
      await createClassroom({
        name: className,
        course_code: courseCode,
        class_section: classSection,
      });
      clearDraft(draftKey);
      setShowDraftNotice(false);
      setClassName("");
      setCourseCode("");
      setClassSection("");
      refetch();
    } catch (error) {
      setClassError(error instanceof Error ? error.message : "Failed to create class.");
    } finally {
      setCreatingClass(false);
    }
  };

  return (
    <div className="view-transition space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">
            Classes
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Manage your sections and share invite codes with students.
          </p>
        </div>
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

      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
        <h3 className="text-base font-semibold text-[var(--text-primary)]">Create a Class Section</h3>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Create a class once and share its invite code. Students who join later inherit existing assigned assessments.
        </p>
        {showDraftNotice && (
          <div
            className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-3.5 py-2.5 text-xs font-medium text-[var(--brand-pine-hover)]"
            role="status"
          >
            <span>Your unfinished class setup was restored.</span>
            <button
              type="button"
              onClick={() => {
                clearDraft(draftKey);
                setClassName("");
                setCourseCode("");
                setClassSection("");
                setShowDraftNotice(false);
              }}
              className="font-semibold underline cursor-pointer"
            >
              Discard draft
            </button>
          </div>
        )}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
          <input
            value={className}
            onChange={(event) => setClassName(event.target.value)}
            placeholder="Class name"
            className="min-h-[44px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)]"
          />
          <input
            value={courseCode}
            onChange={(event) => setCourseCode(event.target.value)}
            placeholder="Course code"
            className="min-h-[44px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)]"
          />
          <input
            value={classSection}
            onChange={(event) => setClassSection(event.target.value)}
            placeholder="Section"
            className="min-h-[44px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)]"
          />
          <button
            type="button"
            onClick={handleCreateClass}
            disabled={creatingClass}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--brand-pine)] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] disabled:opacity-50 cursor-pointer"
          >
            {creatingClass ? "Creating..." : "Create Class"}
          </button>
        </div>
        {classError && (
          <p className="mt-2 text-xs font-semibold text-[var(--status-danger-text)]" role="alert">
            {classError}
          </p>
        )}
      </section>

      <div className="flex items-center gap-2 border-b border-[var(--border-default)]">
        {(["active", "archived"] as const).map((filter) => (
          <button
            key={filter}
            type="button"
            onClick={() => setClassFilter(filter)}
            aria-pressed={classFilter === filter}
            className={`min-h-[44px] border-b-2 px-4 text-xs font-semibold capitalize transition-colors duration-150 cursor-pointer ${
              classFilter === filter
                ? "border-[var(--brand-pine)] text-[var(--brand-pine-hover)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {filter}
          </button>
        ))}
      </div>
      {actionError && (
        <p className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-semibold text-[var(--status-danger-text)]" role="alert">
          {actionError}
        </p>
      )}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((item) => (
            <div key={item} className="skeleton h-24 rounded-xl" />
          ))}
        </div>
      ) : visibleClassrooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center text-xs text-[var(--text-secondary)]">
          {classFilter === "archived"
            ? "No archived classes."
            : classrooms.length === 0
              ? "No classes yet. Create one above to generate a class invite code."
              : "No active classes."}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleClassrooms.map((classroom) => (
            <div
              key={classroom.id}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">{classroom.name}</h3>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    classroom.is_archived
                      ? "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      : "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]"
                  }`}
                >
                  {classroom.is_archived ? "Archived" : "Active"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {classroom.course_code || "No course code"}
                {classroom.class_section ? ` · Section ${classroom.class_section}` : ""}
              </p>
              <div className="mt-4 flex items-center justify-between rounded-lg border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-4 py-3">
                <span className="text-xs font-medium text-[var(--brand-pine-hover)]">Invite code</span>
                <span className="font-mono text-sm font-semibold tracking-wider text-[var(--brand-pine-hover)] tabular-nums">
                  {classroom.invite_code}
                </span>
              </div>
              <div className="mt-4 flex justify-end">
                {classroom.is_archived ? (
                  <button
                    type="button"
                    onClick={() => void handleSetArchived(classroom, false)}
                    disabled={archivePendingId !== null}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-4 text-xs font-semibold text-[var(--brand-pine-hover)] transition-colors duration-150 hover:bg-[var(--brand-pine)] hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    {archivePendingId === classroom.id ? "Restoring..." : "Unarchive / Restore"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(classroom)}
                    disabled={archivePendingId !== null}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--status-warning-border)] hover:bg-[var(--status-warning-bg)] hover:text-[var(--status-warning-text)] disabled:opacity-50 cursor-pointer"
                  >
                    Archive
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={archiveTarget !== null}
        title={`Archive ${archiveTarget?.name ?? "class"}?`}
        description="New student joins will be paused while this class is archived. Existing quizzes, memberships, attempts, submissions, and grade history will stay intact."
        confirmLabel="Archive class"
        isPending={archivePendingId !== null}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) void handleSetArchived(archiveTarget, true);
        }}
      />
    </div>
  );
}