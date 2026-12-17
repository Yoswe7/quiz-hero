"use client";

import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { useState } from "react";
import { IconChevronDown, IconCvSU } from "@/components/icons";
const altheaPhoto = "/team/althea.jpg";
const andreiPhoto = "/team/andrei.jpg";
const joshPhoto = "/team/joshua.jpg";

function DeveloperPhoto({
  name,
  initials,
  photo,
}: {
  name: string;
  initials: string;
  photo?: string;
}) {
  const [hasError, setHasError] = useState(false);

  return (
    <div className="relative flex h-22 w-22 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--border-default)] bg-[var(--brand-pine-tint)] text-2xl font-bold text-[var(--brand-forest)]">
      {!photo || hasError ? (
        initials
      ) : (
        <Image
          src={photo}
          alt={`${name} profile`}
          fill
          sizes="96px"
          className="object-cover"
          onError={() => setHasError(true)}
        />
      )}
    </div>
  );
}

const developers = [
  {
    initials: "AN",
    name: "Althea Nicole Kabigting",
    photo: altheaPhoto,
    role: "UI/UX & Frontend Developer",
    description:
      "Shapes the interface and makes each part of Quiz Hero feel simple to use, from the first click to the final result.",
  },
  {
    initials: "SE",
    name: "Sean Andrei Emralino",
    photo: andreiPhoto,
    role: "Documentation",
    description:
      "Helps turn the team’s ideas into a clear, consistent experience that feels natural for students and faculty.",
  },
  {
    initials: "JG",
    name: "Joshua Gabriel Tejada",
    photo: joshPhoto,
    role: "Backend Developer",
    description:
      "Works behind the scenes on the systems that keep quiz generation, grading, and academic records running smoothly.",
  },
];

export default function Developers() {
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-[100] flex h-20 w-full items-center justify-between border-b border-white/10 bg-[var(--brand-forest)]/95 px-6 shadow-sm backdrop-blur-md sm:px-8">
        <Link href="/" className="group flex items-center gap-3">
          <IconCvSU size={52} className="shrink-0 object-contain" />
          <p className="text-xs font-medium text-white/85">
            Cavite State University – Imus City Campus
          </p>
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium text-white/80 md:flex lg:gap-8">
          {[
            ["Assessments", "/#assessments"],
            ["AI Generator", "/#ai-generator"],
            ["Faculty Studio", "/login"],
            ["Question Bank", "/login"],
            ["Gradebook", "/#gradebook"],
          ].map(([label, href]) => (
            <Link
              key={label}
              href={href}
              className="relative py-1 text-white/85 transition-colors hover:text-white"
            >
              {label}
            </Link>
          ))}
          <div className="relative">
            <button
              type="button"
              aria-expanded={isMoreMenuOpen}
              aria-haspopup="true"
              onClick={() => setIsMoreMenuOpen((open) => !open)}
              className="flex min-h-[44px] items-center gap-1.5 py-1 text-white/85 transition-colors hover:text-white cursor-pointer"
            >
              More
              <IconChevronDown
                size={14}
                className={`transition-transform ${isMoreMenuOpen ? "rotate-180" : ""}`}
              />
            </button>
            {isMoreMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-48 rounded-xl border border-white/15 bg-[var(--brand-forest)] p-2 text-white shadow-lg">
                <Link
                  href="/developers"
                  onClick={() => setIsMoreMenuOpen(false)}
                  className="block rounded-lg px-3 py-2.5 text-sm text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                >
                  Developers
                </Link>
                <Link
                  href="/#footer"
                  onClick={() => setIsMoreMenuOpen(false)}
                  className="block rounded-lg px-3 py-2.5 text-sm text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                >
                  Contact &amp; support
                </Link>
              </div>
            )}
          </div>
        </nav>

        <div className="flex items-center gap-3">
          <div className="relative md:hidden">
            <button
              type="button"
              aria-expanded={isMoreMenuOpen}
              aria-haspopup="true"
              onClick={() => setIsMoreMenuOpen((open) => !open)}
              className="flex min-h-[44px] items-center gap-1 px-2 py-2 text-xs font-semibold text-white/85 transition-colors hover:text-white cursor-pointer"
            >
              More
              <IconChevronDown
                size={14}
                className={`transition-transform ${isMoreMenuOpen ? "rotate-180" : ""}`}
              />
            </button>
            {isMoreMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-44 rounded-xl border border-white/15 bg-[var(--brand-forest)] p-2 shadow-lg">
                <Link href="/developers" onClick={() => setIsMoreMenuOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm text-white/85 hover:bg-white/10 hover:text-white">
                  Developers
                </Link>
                <Link href="/#footer" onClick={() => setIsMoreMenuOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm text-white/85 hover:bg-white/10 hover:text-white">
                  Contact &amp; support
                </Link>
              </div>
            )}
          </div>
          <Link href="/login" className="hidden min-h-[44px] items-center rounded-lg px-3.5 py-2 text-xs font-semibold text-white/85 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex">
            Faculty Login
          </Link>
          <Link href="/login" className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-pine)] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--brand-pine-hover)]">
            Sign In
          </Link>
        </div>
      </header>

      <main className="min-h-screen bg-[var(--bg-canvas)] pt-20 text-[var(--text-primary)]">
        <section className="px-6 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mx-auto max-w-2xl space-y-3 text-center"
          >
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              The people behind it
            </p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
              The team behind{" "}
              <span className="text-[var(--brand-pine)]">Quiz Hero</span>
            </h1>
            <p className="mx-auto max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Students who designed, built, and continue to improve a more thoughtful way to create and take assessments.
            </p>
          </motion.div>

          <div className="mt-8 flex items-end justify-between border-b border-[var(--border-default)] pb-3">
            <div />
            <p className="text-sm font-medium text-[var(--text-secondary)] tabular-nums">
              <strong className="text-[var(--text-primary)]">{developers.length}</strong> Members
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {developers.map((developer, index) => (
              <motion.article
                key={developer.name}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: index * 0.1 }}
                whileHover={{ y: -3 }}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-6 text-center shadow-sm transition-transform"
              >
                <div className="flex flex-col items-center">
                  <DeveloperPhoto {...developer} />
                  <h2 className="mt-4 text-lg font-semibold leading-snug text-[var(--text-primary)]">{developer.name}</h2>
                  <p className="mt-1 text-xs font-semibold text-[var(--brand-pine)]">{developer.role}</p>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {developer.description}
                </p>
              </motion.article>
            ))}
          </div>
        </div>
        </section>
      </main>
    </>
  );
}
