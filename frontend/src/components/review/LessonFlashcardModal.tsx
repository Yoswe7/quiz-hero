"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import {
  fetchSharedLessons,
  generateLessonFlashcards,
  LessonSection,
  parseLessonSections,
  ReviewItem,
  SharedLesson,
} from "@/lib/srs";

type SourceTab = "text" | "file" | "material";

interface LessonFlashcardModalProps {
  open: boolean;
  onClose: () => void;
  onGenerated: (created: ReviewItem[]) => void;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result);
    };
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, "").trim();
}

export default function LessonFlashcardModal({
  open,
  onClose,
  onGenerated,
}: LessonFlashcardModalProps) {
  const [tab, setTab] = useState<SourceTab>("text");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonText, setLessonText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sharedLessons, setSharedLessons] = useState<SharedLesson[]>([]);
  const [selectedMaterialId, setSelectedMaterialId] = useState<number | null>(null);

  const [sections, setSections] = useState<LessonSection[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [topic, setTopic] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [cardCount, setCardCount] = useState(8);

  const [parsing, setParsing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchSharedLessons()
      .then((list) => {
        if (!cancelled) setSharedLessons(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setSharedLessons([]);
      })
      .finally(() => {
        if (cancelled) return;
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleClose = () => {
    setError("");
    onClose();
  };


  if (!open) return null;

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setSections([]);
    setSelectedIndices([]);
    setError("");
  };

  const handleAnalyze = async () => {
    setError("");
    setParsing(true);
    try {
      let res;
      if (tab === "text") {
        if (!lessonText.trim()) {
          throw new Error("Paste your lesson notes first.");
        }
        res = await parseLessonSections({
          source_type: "text",
          text: lessonText,
          filename: lessonTitle.trim() || "Pasted Lesson",
        });
      } else if (tab === "file") {
        if (!selectedFile) {
          throw new Error("Choose a PDF, DOCX, TXT, or MD file first.");
        }
        const base64 = await fileToBase64(selectedFile);
        res = await parseLessonSections({
          source_type: "file",
          filename: selectedFile.name,
          file_base64: base64,
          file_mime_type: selectedFile.type || undefined,
        });
      } else {
        if (selectedMaterialId === null) {
          throw new Error("Select a teacher course material first.");
        }
        res = await parseLessonSections({
          source_type: "material",
          material_id: selectedMaterialId,
        });
      }

      setSections(res.sections);
      setSelectedIndices(res.sections.map((s) => s.index));
      setSourceName(res.source_name);
      setTopic((prev) => prev.trim() || stripExtension(res.source_name) || "Lesson Study");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to analyze lesson.");
    } finally {
      setParsing(false);
    }
  };

  const toggleSection = (idx: number) => {
    setSelectedIndices((current) =>
      current.includes(idx) ? current.filter((item) => item !== idx) : [...current, idx]
    );
  };

  const handleGenerate = async () => {
    const chosen = sections.filter((s) => selectedIndices.includes(s.index));
    if (chosen.length === 0) {
      setError("Select at least one part of the lesson.");
      return;
    }
    setError("");
    setGenerating(true);
    try {
      const created = await generateLessonFlashcards({
        topic: topic.trim() || "Lesson Study",
        source_name: sourceName || undefined,
        selected_sections: chosen.map((s) => ({ title: s.title, content: s.content })),
        card_count: cardCount,
      });
      onGenerated(created);
      setSections([]);
      setSelectedIndices([]);
      setLessonText("");
      setSelectedFile(null);
      setTopic("");
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to generate flashcards.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lesson-flashcard-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-md">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-6 py-4">
          <div>
            <h2 id="lesson-flashcard-title" className="text-base font-semibold text-[var(--text-primary)] sm:text-lg">
              Generate Flashcards from Lesson
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Select parts of a lesson to add to your SM-2 review deck.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex min-h-[40px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)] cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Source Tabs */}
          <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1">
            {[
              ["text", "Paste Notes"],
              ["file", "Upload File"],
              ["material", `Teacher Materials (${sharedLessons.length})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key as SourceTab);
                  setSections([]);
                  setSelectedIndices([]);
                  setError("");
                }}
                className={`min-h-[36px] rounded-md px-3.5 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                  tab === key
                    ? "bg-[var(--bg-surface)] text-[var(--brand-pine-hover)] shadow-2xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Source Inputs */}
          {tab === "text" && (
            <div className="space-y-3">
              <input
                type="text"
                value={lessonTitle}
                onChange={(e) => setLessonTitle(e.target.value)}
                placeholder="Lesson title (optional, e.g. Chapter 3: Data Structures)"
                className="min-h-[44px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)]"
              />
              <textarea
                value={lessonText}
                onChange={(e) => setLessonText(e.target.value)}
                placeholder="Paste your lesson notes, outline, or chapter text here..."
                className="min-h-36 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)]"
              />
            </div>
          )}

          {tab === "file" && (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/70 px-4 py-8 text-center transition-colors duration-150 hover:border-[var(--brand-pine)] hover:bg-[var(--brand-pine-tint)]/30">
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={handleFileChange}
                className="hidden"
              />
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {selectedFile ? selectedFile.name : "Click to choose a lesson file"}
              </span>
              <span className="mt-1 text-xs text-[var(--text-secondary)]">
                Supports PDF, DOCX, TXT, or Markdown
              </span>
            </label>
          )}

          {tab === "material" && (
            <div className="space-y-2">
              {sharedLessons.length === 0 ? (
                <p className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-xs text-[var(--text-secondary)]">
                  No prepared teacher course materials are available yet. Try pasting notes or uploading a file.
                </p>
              ) : (
                <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                  {sharedLessons.map((mat) => (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => {
                        setSelectedMaterialId(mat.id);
                        setSections([]);
                        setSelectedIndices([]);
                      }}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors duration-150 cursor-pointer ${
                        selectedMaterialId === mat.id
                          ? "border-[var(--brand-pine)] bg-[var(--brand-pine-tint)]/60"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{mat.filename}</p>
                        <p className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {mat.created_by_email} &middot; {Math.max(1, Math.round(mat.char_count / 1000))}k chars
                        </p>
                      </div>
                      <span className="ml-3 shrink-0 text-xs font-semibold text-[var(--brand-pine)]">
                        {selectedMaterialId === mat.id ? "Selected" : "Select"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={parsing || generating}
              onClick={() => void handleAnalyze()}
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-pine)] px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] disabled:opacity-50 cursor-pointer"
            >
              {parsing ? "Analyzing sections..." : sections.length > 0 ? "Re-analyze Lesson Parts" : "Analyze Lesson Parts"}
            </button>
          </div>

          {/* Selectable Sections */}
          {sections.length > 0 && (
            <div className="space-y-3 border-t border-[var(--border-default)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    Select Lesson Parts ({selectedIndices.length} of {sections.length})
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Only checked sections will be used to generate flashcards.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedIndices(sections.map((s) => s.index))}
                    className="min-h-[36px] rounded-lg border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--brand-pine)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIndices([])}
                    className="min-h-[36px] rounded-lg border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--brand-pine)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {sections.map((sec) => {
                  const checked = selectedIndices.includes(sec.index);
                  return (
                    <label
                      key={sec.index}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors duration-150 ${
                        checked
                          ? "border-[var(--brand-pine)] bg-[var(--brand-pine-tint)]/45"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSection(sec.index)}
                        className="mt-1 h-4 w-4 accent-[var(--brand-pine)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {sec.title}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                            {sec.char_count} chars
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">{sec.preview}</p>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="grid gap-3 pt-2 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Deck Topic Label
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g. Operating Systems - Deadlocks"
                    className="min-h-[44px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Flashcards
                  </label>
                  <select
                    value={cardCount}
                    onChange={(e) => setCardCount(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] outline-none focus:border-[var(--brand-pine)]"
                  >
                    {[5, 8, 12, 15, 20].map((n) => (
                      <option key={n} value={n}>
                        {n} cards
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {error && <p className="text-xs font-semibold text-[var(--status-danger-text)]">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-6 py-3.5">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={sections.length === 0 || selectedIndices.length === 0 || generating}
            onClick={() => void handleGenerate()}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-pine)] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] disabled:opacity-50 cursor-pointer"
          >
            {generating ? "Generating flashcards..." : `Generate ${cardCount} Flashcards`}
          </button>
        </div>
      </div>
    </div>
  );
}
