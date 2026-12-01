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
    <div className="view-transition space-y-8">
      <div className="flex items-end justify-between border-b border-stone-200 pb-6">
        <div>
          <p className="text-sm font-semibold text-cvsu-green">Faculty Studio</p>
          <h2 className="mt-2 font-syne text-2xl tracking-tight text-[#1C1C1C]">Classes</h2>
          <p className="mt-1 text-xs text-stone-500">
            View the classes and sections currently handled by you.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isLoading}
          className="flex items-center gap-1.5 rounded-full border border-stone-300 bg-[#F7F7F2] px-3 py-1.5 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-200"
        >
          <IconRefresh size={13} className={isLoading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      <section className="rounded-3xl border border-cvsu-green/20 bg-cvsu-light/40 p-5">
        <h3 className="font-syne text-base text-[#1C1C1C]">Class access codes</h3>
        <p className="mt-1 text-xs text-stone-600">
          Create a class once, then share its code. Students who join later inherit its existing assigned assessments.
        </p>
        {showDraftNotice && (
          <div
            className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-cvsu-green/30 bg-white px-3 py-2 text-xs font-semibold text-cvsu-green"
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
              className="font-bold underline"
            >
              Discard draft
            </button>
          </div>
        )}
        <div className="mt-4 grid gap-2 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
          <input
            value={className}
            onChange={(event) => setClassName(event.target.value)}
            placeholder="Class name"
            className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs text-[#1C1C1C]"
          />
          <input
            value={courseCode}
            onChange={(event) => setCourseCode(event.target.value)}
            placeholder="Course code"
            className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs text-[#1C1C1C]"
          />
          <input
            value={classSection}
            onChange={(event) => setClassSection(event.target.value)}
            placeholder="Section"
            className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs text-[#1C1C1C]"
          />
          <button
            type="button"
            onClick={handleCreateClass}
            disabled={creatingClass}
            className="rounded-xl bg-cvsu-green px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
          >
            {creatingClass ? "Creating..." : "Create class"}
          </button>
        </div>
        {classError && (
          <p className="mt-2 text-xs font-semibold text-red-700" role="alert">
            {classError}
          </p>
        )}
      </section>

      <div className="flex items-center gap-2 border-b border-stone-200">
        {(["active", "archived"] as const).map((filter) => (
          <button
            key={filter}
            type="button"
            onClick={() => setClassFilter(filter)}
            aria-pressed={classFilter === filter}
            className={`border-b-2 px-4 py-2 text-xs font-bold capitalize transition ${
              classFilter === filter
                ? "border-cvsu-green text-cvsu-green"
                : "border-transparent text-stone-500 hover:text-stone-800"
            }`}
          >
            {filter}
          </button>
        ))}
      </div>
      {actionError && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700" role="alert">
          {actionError}
        </p>
      )}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((item) => (
            <div key={item} className="skeleton h-24 rounded-3xl" />
          ))}
        </div>
      ) : visibleClassrooms.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 p-10 text-center text-xs text-stone-500">
          {classFilter === "archived"
            ? "No archived classes."
            : classrooms.length === 0
              ? "No classes yet. Create one above to generate a class access code."
              : "No active classes."}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleClassrooms.map((classroom) => (
            <div
              key={classroom.id}
              className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-bold text-[#1C1C1C]">{classroom.name}</h3>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  classroom.is_archived
                    ? "bg-stone-100 text-stone-600"
                    : "bg-cvsu-light text-cvsu-green"
                }`}>
                  {classroom.is_archived ? "Archived" : "Active"}
                </span>
              </div>
              <p className="mt-1 text-xs text-stone-500">
                {classroom.course_code || "No course code"}
                {classroom.class_section ? ` · Section ${classroom.class_section}` : ""}
              </p>
              <div className="mt-4 flex items-center justify-between rounded-2xl bg-cvsu-light px-4 py-3">
                <span className="text-xs font-semibold text-cvsu-green">Invite code</span>
                <span className="font-mono text-sm font-bold tracking-widest text-cvsu-dark">
                  {classroom.invite_code}
                </span>
              </div>
              <div className="mt-4 flex justify-end">
                {classroom.is_archived ? (
                  <button
                    type="button"
                    onClick={() => void handleSetArchived(classroom, false)}
                    disabled={archivePendingId !== null}
                    className="rounded-full border border-cvsu-green/40 bg-cvsu-light px-4 py-2 text-xs font-bold text-cvsu-green hover:bg-cvsu-green hover:text-white disabled:opacity-50"
                  >
                    {archivePendingId === classroom.id ? "Restoring..." : "Unarchive / Restore"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(classroom)}
                    disabled={archivePendingId !== null}
                    className="rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:border-amber-500 hover:text-amber-800 disabled:opacity-50"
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