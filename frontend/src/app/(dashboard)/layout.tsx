"use client";

import { useAuth } from "@/lib/auth/AuthContext";
import {
  QuizGenerationProvider,
  useQuizGeneration,
} from "@/lib/quizGeneration/QuizGenerationContext";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  IconBarChart,
  IconClipboardCheck,
  IconCvSU,
  IconFaculty,
  IconFilePlus,
  IconFiles,
  IconLayoutGrid,
  IconLogOut,
  IconMenu,
  IconPanelLeftClose,
  IconPanelLeftOpen,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconX,
} from "@/components/icons";
import AIChatbot from "@/components/shared/AIChatbot";
import JoinClassModal from "@/components/JoinClassModal";
import Link from "next/link";

const FACULTY_NAV_ITEMS = [
  { href: "/studio", icon: IconFilePlus, label: "Generate" },
  { href: "/studio/published", icon: IconFiles, label: "Published Assessments" },
  { href: "/studio/assigned", icon: IconClipboardCheck, label: "Assigned" },
  { href: "/studio/classes", icon: IconLayoutGrid, label: "Classes" },
  { href: "/studio/students", icon: IconFaculty, label: "Enrolled Students" },
  { href: "/grades", icon: IconBarChart, label: "Gradebook" },
  { href: "/studio/settings", icon: IconSettings, label: "Settings" },
] as const;

const STUDENT_NAV_ITEMS = [
  { href: "/dashboard", icon: IconClipboardCheck, label: "Assigned" },
  { href: "/student/classes", icon: IconLayoutGrid, label: "Classes" },
  { href: "/review", icon: IconRefresh, label: "Due Reviews" },
  { href: "/grades", icon: IconBarChart, label: "Gradebook" },
  { href: "/student/settings", icon: IconSettings, label: "Settings" },
] as const;

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function StudioGenerationBanner() {
  const { generation, clearGeneration } = useQuizGeneration();
  const pathname = usePathname();

  if (generation.status === "idle") return null;

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-4 py-3 text-xs font-medium text-[var(--brand-pine-hover)]">
      <div className="flex items-center gap-2.5">
        {generation.status === "generating" && (
          <span
            className="h-2 w-2 rounded-full bg-[var(--brand-pine)] animate-pulse"
            aria-hidden="true"
          />
        )}
        <span>
          {generation.status === "generating" &&
            `Generating assessment${generation.topic ? ` for "${generation.topic}"` : ""} in the background...`}
          {generation.status === "completed" &&
            `Assessment draft ready${generation.topic ? ` for "${generation.topic}"` : ""}.`}
          {generation.status === "error" &&
            (generation.error || "Quiz generation encountered an error.")}
        </span>
      </div>

      <div className="flex items-center gap-2">
        {pathname !== "/studio" && (
          <Link
            href="/studio"
            className="inline-flex min-h-[36px] items-center rounded-lg bg-[var(--brand-pine)] px-3 py-1.5 font-medium text-white transition-colors duration-150 hover:bg-[var(--brand-pine-hover)]"
          >
            Open Generate
          </Link>
        )}
        {generation.status !== "generating" && (
          <button
            type="button"
            onClick={clearGeneration}
            className="inline-flex min-h-[36px] items-center rounded-lg px-2.5 py-1 text-[var(--brand-pine-hover)] transition-colors duration-150 hover:bg-white/70 cursor-pointer"
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] text-sm font-medium">
          Loading workspace...
        </div>
      }
    >
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </Suspense>
  );
}

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, isLoaded, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isTeacher =
    user?.role?.toUpperCase() === "TEACHER" || user?.role?.toLowerCase() === "teacher";
  const isTeacherQuizPreview =
    isTeacher &&
    pathname.startsWith("/quiz/") &&
    searchParams.get("preview") === "teacher";
  const isStudentRoute =
    pathname === "/dashboard" ||
    pathname === "/student" ||
    pathname === "/review" ||
    (pathname.startsWith("/quiz") && !isTeacherQuizPreview) ||
    pathname.startsWith("/student/");
  const isTeacherRoute =
    pathname === "/studio" ||
    pathname === "/teacher" ||
    pathname.startsWith("/studio/") ||
    isTeacherQuizPreview;
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isJoinClassOpen, setIsJoinClassOpen] = useState(false);
  const [profileOverride, setProfileOverride] = useState<{
    fullName?: string;
    username?: string;
    selectedPreset?: string;
    customAvatarDataUrl?: string;
    avatarRemoved?: boolean;
  } | null>(null);
  const mobileDrawerRef = useRef<HTMLDialogElement>(null);
  const drawerSheetRef = useRef<HTMLDivElement>(null);

  const openMobileDrawer = () => {
    const dialog = mobileDrawerRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    setIsMobileNavOpen(true);
  };

  const closeMobileDrawer = () => {
    const dialog = mobileDrawerRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
    setIsMobileNavOpen(false);
  };

  useEffect(() => {
    if (isLoaded && !user) {
      router.push("/login");
    }
  }, [user, isLoaded, router]);

  useEffect(() => {
    if (!isLoaded || !user) return;

    if (isTeacher && isStudentRoute) {
      router.replace("/studio");
    } else if (!isTeacher && isTeacherRoute) {
      router.replace("/dashboard");
    }
  }, [isLoaded, isTeacher, isStudentRoute, isTeacherRoute, router, user]);

  useEffect(() => {
    if (!user?.email) return;
    const storageKey = `quizhero_profile_${user.email}`;
    const legacyStudentKey = `quizhero_student_profile_${user.email}`;

    const syncProfile = () => {
      try {
        const raw = localStorage.getItem(storageKey) || localStorage.getItem(legacyStudentKey);
        setProfileOverride(raw ? JSON.parse(raw) : null);
      } catch {
        setProfileOverride(null);
      }
    };

    syncProfile();
    window.addEventListener("quizhero:profile-updated", syncProfile);
    window.addEventListener("storage", syncProfile);
    return () => {
      window.removeEventListener("quizhero:profile-updated", syncProfile);
      window.removeEventListener("storage", syncProfile);
    };
  }, [user?.email]);

  if (!isLoaded || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] text-sm font-medium">
        Loading workspace...
      </div>
    );
  }

  if ((isTeacher && isStudentRoute) || (!isTeacher && isTeacherRoute)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] text-sm font-medium">
        Redirecting to your workspace...
      </div>
    );
  }

  const displayName =
    profileOverride?.fullName ||
    user.full_name ||
    user.name ||
    (isTeacher ? "Faculty" : "Student");
  const displayUsername =
    profileOverride?.username ||
    (user as { username?: string }).username ||
    user.email?.split("@")[0] ||
    (isTeacher ? "faculty" : "student");
  const userAvatar =
    (user as { avatar_url?: string; avatar?: string }).avatar_url ||
    (user as { avatar_url?: string; avatar?: string }).avatar ||
    "";
  const avatarImage = profileOverride?.avatarRemoved
    ? ""
    : profileOverride?.customAvatarDataUrl || userAvatar;
  const initials = getInitials(displayName);
  const settingsHref = isTeacher ? "/studio/settings" : "/student/settings";

  const showGreeting = isTeacher
    ? pathname === "/studio" || pathname === "/teacher"
    : pathname === "/dashboard" || pathname === "/student";

  const now = new Date();
  const hour = now.getHours();
  const timeGreeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const formattedDate = now.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const greetingBlock = showGreeting ? (
    <div className="mb-8 flex flex-col gap-2 border-b border-[var(--border-default)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-[28px] sm:leading-[1.2]">
          {timeGreeting}, {displayName}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          {isTeacher
            ? "Faculty Studio — Cavite State University – Imus Campus. Draft assessments, review answer keys, and monitor class grades."
            : "Student Studio — Cavite State University – Imus Campus. Complete assigned assessments and review due flashcards."}
        </p>
      </div>
      <p className="shrink-0 font-mono text-xs font-medium text-[var(--text-secondary)] tabular-nums">
        {formattedDate}
      </p>
    </div>
  ) : null;

  const navItems = isTeacher ? FACULTY_NAV_ITEMS : STUDENT_NAV_ITEMS;
  const studioLabel = isTeacher ? "Faculty Studio" : "Student Studio";
  const homeHref = isTeacher ? "/studio" : "/dashboard";
  const drawerId = isTeacher ? "faculty-mobile-drawer" : "student-mobile-drawer";

  const isNavItemActive = (href: string) => {
    if (!isTeacher && href === "/dashboard") {
      return pathname === "/dashboard" || pathname.startsWith("/quiz");
    }
    return pathname === href;
  };

  const shellContent = (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Institutional Header */}
      <header className="fixed inset-x-0 top-0 z-40 h-16 border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="flex h-full items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={openMobileDrawer}
              aria-label="Open navigation menu"
              aria-expanded={isMobileNavOpen}
              aria-controls={drawerId}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] md:hidden cursor-pointer"
            >
              <IconMenu size={20} />
            </button>

            <Link href={homeHref} className="flex items-center gap-3 shrink-0">
              <IconCvSU size={40} className="shrink-0 object-contain" />
              <div className="hidden sm:flex sm:items-center sm:gap-2">
                <span className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  QuizHero
                </span>
                <span className="text-[var(--border-default)]" aria-hidden="true">
                  /
                </span>
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {studioLabel}
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden text-right sm:block pr-1">
              <p className="text-xs font-semibold leading-none text-[var(--text-primary)]">
                {displayName}
              </p>
              <p className="mt-1 font-mono text-[11px] leading-none text-[var(--text-secondary)] tabular-nums">
                {user.email}
              </p>
            </div>

            {!isTeacher && (
              <button
                type="button"
                onClick={() => setIsJoinClassOpen(true)}
                aria-label="Join a class"
                title="Join a class"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <IconPlus size={16} />
                <span className="hidden sm:inline">Join Class</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                logout();
                router.push("/login");
              }}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-transparent text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <IconLogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      {!isTeacher && (
        <JoinClassModal
          open={isJoinClassOpen}
          onClose={() => setIsJoinClassOpen(false)}
          userName={displayName}
          userEmail={user.email || ""}
        />
      )}

      {/* Mobile Navigation Drawer */}
      <dialog
        ref={mobileDrawerRef}
        id={drawerId}
        aria-label={`${studioLabel} navigation`}
        onCancel={() => setIsMobileNavOpen(false)}
        onClose={() => setIsMobileNavOpen(false)}
        onClick={(event) => {
          if (drawerSheetRef.current && !drawerSheetRef.current.contains(event.target as Node)) {
            closeMobileDrawer();
          }
        }}
        className="inset-0 m-0 h-dvh w-screen max-h-none max-w-none border-0 bg-transparent p-0 backdrop:bg-black/40 md:hidden"
      >
        <div
          ref={drawerSheetRef}
          className="flex h-full w-[min(20rem,84vw)] flex-col justify-between border-r border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-4 text-[var(--text-primary)] shadow-md"
        >
          <div>
            <div className="mb-4 flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-default)]">
              <Link
                href={settingsHref}
                onClick={closeMobileDrawer}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] px-3 py-2.5 text-[var(--text-primary)]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-default)] bg-[var(--brand-pine-tint)] text-xs font-semibold text-[var(--brand-pine-hover)]">
                  {avatarImage ? (
                    <img
                      src={avatarImage}
                      alt={displayName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{initials}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold leading-tight text-[var(--text-primary)]">
                    {displayName}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                    @{displayUsername}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={closeMobileDrawer}
                aria-label="Close navigation menu"
                autoFocus
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <IconX size={18} />
              </button>
            </div>

            <nav className="space-y-1" aria-label={`${studioLabel} mobile navigation`}>
              {navItems.map((item) => {
                const isActive = isNavItemActive(item.href);
                const NavIcon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    onClick={closeMobileDrawer}
                    className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 ${
                      isActive
                        ? "bg-[var(--brand-pine-tint)] font-semibold text-[var(--brand-pine-hover)]"
                        : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <NavIcon size={18} className="shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <button
            type="button"
            onClick={() => {
              closeMobileDrawer();
              logout();
              router.push("/login");
            }}
            className="mt-auto flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <IconLogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </dialog>

      {/* Desktop Workbench Sidebar */}
      <aside
        className={`fixed bottom-0 left-0 top-16 z-30 hidden border-r border-[var(--border-default)] bg-[var(--bg-surface)] transition-[width] duration-200 ease-out md:block ${
          isSidebarCollapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div className="flex h-full flex-col px-3 py-4">
          <div className="mb-3 flex items-center justify-between px-1">
            {!isSidebarCollapsed && (
              <span className="px-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                Workspace
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed((collapsed) => !collapsed)}
              aria-label={isSidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
              aria-expanded={!isSidebarCollapsed}
              title={isSidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
              className={`flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer ${
                isSidebarCollapsed ? "mx-auto" : ""
              }`}
            >
              {isSidebarCollapsed ? <IconPanelLeftOpen size={18} /> : <IconPanelLeftClose size={18} />}
            </button>
          </div>

          {/* Profile Block */}
          <Link
            href={settingsHref}
            title="Account & Profile Settings"
            className={`mb-4 flex items-center gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--brand-pine)]/40 ${
              isSidebarCollapsed ? "justify-center px-1 py-2" : ""
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-default)] bg-[var(--brand-pine-tint)] text-xs font-semibold text-[var(--brand-pine-hover)]">
              {avatarImage ? (
                <img
                  src={avatarImage}
                  alt={displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            {!isSidebarCollapsed && (
              <div className="min-w-0 leading-tight">
                <p className="truncate text-sm font-semibold leading-tight text-[var(--text-primary)]">
                  {displayName}
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                  @{displayUsername}
                </p>
              </div>
            )}
          </Link>

          <nav className="space-y-1" aria-label={`${studioLabel} navigation`}>
            {navItems.map((item) => {
              const isActive = isNavItemActive(item.href);
              const NavIcon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={isSidebarCollapsed ? item.label : undefined}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 ${
                    isSidebarCollapsed ? "justify-center px-0" : ""
                  } ${
                    isActive
                      ? "bg-[var(--brand-pine-tint)] font-semibold text-[var(--brand-pine-hover)]"
                      : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <NavIcon size={18} className="shrink-0" aria-hidden="true" />
                  {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Main Content Area */}
      <main
        className={`min-h-screen pt-16 transition-[padding] duration-200 ease-out ${
          isSidebarCollapsed ? "md:pl-[72px]" : "md:pl-64"
        }`}
      >
        <div className="mx-auto max-w-7xl px-4 pt-8 pb-28 sm:px-8 sm:pt-10">
          {isTeacher && <StudioGenerationBanner />}
          {greetingBlock}
          {children}
        </div>
      </main>

      <AIChatbot currentUser={user} />
    </div>
  );

  if (isTeacher) {
    return <QuizGenerationProvider>{shellContent}</QuizGenerationProvider>;
  }

  return shellContent;
}
