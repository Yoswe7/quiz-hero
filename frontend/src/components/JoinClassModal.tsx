"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { joinClassroom } from "@/lib/api";
import { clearDraft, readDraft, writeDraft } from "@/lib/draftRecovery";

interface JoinClassModalProps {
  open: boolean;
  onClose: () => void;
  userName: string;
  userEmail: string;
}

export default function JoinClassModal({
  open,
  onClose,
  userName,
  userEmail,
}: JoinClassModalProps) {
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const draftKey = `quiz-hero:draft:join-class:${userEmail.toLowerCase() || "anonymous"}`;
  const [inviteCode, setInviteCode] = useState(() => readDraft<string>(draftKey) || "");
  const [joinMessage, setJoinMessage] = useState("");
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (inviteCode) writeDraft(draftKey, inviteCode);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [draftKey, inviteCode]);

  const joinClass = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = inviteCode.trim().toUpperCase();
    if (!code || joining) return;

    setJoining(true);
    setJoinMessage("");
    try {
      const classroom = await joinClassroom(code);
      setJoinMessage(`Joined ${classroom.name}.`);
      setInviteCode("");
      clearDraft(draftKey);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["quizzes"] }),
        queryClient.invalidateQueries({ queryKey: ["classrooms", "student"] }),
      ]);
    } catch (error) {
      setJoinMessage(error instanceof Error ? error.message : "Unable to join class.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        if (!joining) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !joining) onClose();
      }}
      aria-labelledby="join-class-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-md backdrop:bg-black/50 backdrop:backdrop-blur-xs"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="join-class-title" className="text-lg font-semibold text-[var(--text-primary)]">
              Join Class
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">Signed in as</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={joining}
            aria-label="Close join class dialog"
            className="flex h-9 px-2.5 shrink-0 items-center justify-center rounded-lg text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-xs font-semibold text-[var(--brand-pine-hover)]">
            {userName
              .trim()
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toUpperCase() || "U"}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{userName}</p>
            <p className="truncate font-mono text-xs text-[var(--text-secondary)]">{userEmail}</p>
          </div>
        </div>

        <form onSubmit={joinClass} className="mt-6">
          <label htmlFor="class-invite-code" className="text-sm font-semibold text-[var(--text-primary)]">
            Class Code
          </label>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Ask your instructor for the class code, then enter it here.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              id="class-invite-code"
              autoFocus
              autoComplete="off"
              value={inviteCode}
              onChange={(event) => {
                setInviteCode(event.target.value.toUpperCase());
                setJoinMessage("");
              }}
              placeholder="Class code"
              maxLength={8}
              aria-describedby="class-code-help"
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 font-mono text-sm uppercase text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--brand-pine)] tabular-nums"
            />
            <button
              type="submit"
              disabled={joining || !inviteCode.trim()}
              className="min-h-[44px] rounded-lg bg-[var(--brand-pine)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--brand-pine-hover)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {joining ? "Joining..." : "Join"}
            </button>
          </div>
          <div id="class-code-help" className="mt-4 text-xs text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">To join a class:</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>Use an authorized student account.</li>
              <li>Enter the 8-character code exactly as provided.</li>
            </ul>
          </div>
          {joinMessage && (
            <p
              className={`mt-4 text-xs font-semibold ${
                joinMessage.startsWith("Joined ")
                  ? "text-[var(--brand-pine-hover)]"
                  : "text-[var(--status-danger-text)]"
              }`}
              role="status"
            >
              {joinMessage}
            </p>
          )}
        </form>
      </div>
    </dialog>
  );
}
