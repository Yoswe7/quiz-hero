"use client";

import React, { ReactNode } from "react";
import Link from "next/link";
import { IconArrowLeft, IconCvSU } from "@/components/icons";

interface AuthViewProps {
  mode: "signin" | "signup";
  role: "STUDENT" | "TEACHER";
  onRoleChange?: (role: "STUDENT" | "TEACHER") => void;
  onModeChange?: (mode: "signin" | "signup") => void;
  children: ReactNode;
}

export function AuthView({
  mode,
  role,
  onRoleChange,
  onModeChange,
  children,
}: AuthViewProps) {
  const isLogin = mode === "signin";

  const handleRoleToggle = (newRole: "STUDENT" | "TEACHER") => {
    if (onRoleChange) onRoleChange(newRole);
  };

  const handleModeToggle = (newMode: "signin" | "signup") => {
    if (onModeChange) onModeChange(newMode);
  };

  return (
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans flex flex-col justify-between">
      {/* Institutional Topbar */}
      <header className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3 shrink-0">
            <IconCvSU size={38} className="shrink-0 object-contain" />
            <div>
              <p className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)] leading-none">
                QuizHero
              </p>
              <p className="mt-1 text-[11px] font-medium text-[var(--text-secondary)] leading-none">
                Cavite State University – Imus Campus
              </p>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]"
          >
            <IconArrowLeft size={14} />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      {/* Centered Single Auth Card */}
      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
          {/* Clean Underline Tab Bar */}
          <div className="mb-6 grid grid-cols-2 border-b border-[var(--border-default)]" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={isLogin}
              onClick={() => handleModeToggle("signin")}
              className={`min-h-[44px] border-b-2 px-3 text-sm font-medium transition-colors duration-150 cursor-pointer ${
                isLogin
                  ? "border-[var(--brand-pine)] text-[var(--brand-pine-hover)] font-semibold"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isLogin}
              onClick={() => handleModeToggle("signup")}
              className={`min-h-[44px] border-b-2 px-3 text-sm font-medium transition-colors duration-150 cursor-pointer ${
                !isLogin
                  ? "border-[var(--brand-pine)] text-[var(--brand-pine-hover)] font-semibold"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Card Heading */}
          <div className="mb-6 space-y-1.5">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">
              {isLogin ? "Sign in to QuizHero" : "Create your QuizHero account"}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              {isLogin ? (
                <>
                  Use your institutional{" "}
                  <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                    @cvsu.edu.ph
                  </span>{" "}
                  Google account. Existing accounts route automatically to Faculty Studio or Student Studio.
                </>
              ) : (
                <>
                  Select your workspace role and register with your{" "}
                  <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                    @cvsu.edu.ph
                  </span>{" "}
                  Google account.
                </>
              )}
            </p>
          </div>

          {/* Role Selector during Create Account (Faculty first per DESIGN.md) */}
          {!isLogin && (
            <div className="mb-5 space-y-1.5">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Workspace Role
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleRoleToggle("TEACHER")}
                  aria-pressed={role === "TEACHER"}
                  className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    role === "TEACHER"
                      ? "border-[var(--brand-pine)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Faculty Studio
                </button>
                <button
                  type="button"
                  onClick={() => handleRoleToggle("STUDENT")}
                  aria-pressed={role === "STUDENT"}
                  className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    role === "STUDENT"
                      ? "border-[var(--brand-pine)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Student Studio
                </button>
              </div>
            </div>
          )}

          {children}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] py-4 text-center text-xs text-[var(--text-secondary)]">
        &copy; {new Date().getFullYear()} Cavite State University – Imus Campus &bull; QuizHero
      </footer>
    </div>
  );
}
