---
name: QuizHero
description: Institutional Academic Workbench — calm, high-trust, faculty-first clarity with zero AI-slop decoration.
colors:
  bg-canvas: "#FAF9F6"
  bg-surface: "#FFFFFF"
  bg-subtle: "#F3F2EE"
  border-default: "#E4E4E7"
  text-primary: "#18181B"
  text-secondary: "#52525B"
  brand-pine: "#1B651B"
  brand-pine-hover: "#124712"
  brand-pine-tint: "#EAF4EA"
  brand-forest: "#0D2818"
  brand-gold: "#F3B229"
  status-warning-text: "#92400E"
  status-warning-bg: "#FEF3C7"
  status-warning-border: "#F59E0B"
  status-danger-text: "#B91C1C"
  status-danger-bg: "#FEE2E2"
  status-danger-border: "#EF4444"
  dark-bg-canvas: "#0B0F14"
  dark-bg-surface: "#111827"
  dark-border-default: "#1F2937"
  dark-brand-pine: "#22C55E"
typography:
  page-title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.18
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  ui-label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  mono-data:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0em"
rounded:
  lg: "8px"
  xl: "12px"
  full: "9999px"
components:
  button-primary:
    backgroundColor: "{colors.brand-pine}"
    textColor: "{colors.bg-surface}"
    rounded: "{rounded.lg}"
    padding: "10px 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.brand-pine-hover}"
  button-secondary:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.lg}"
    padding: "10px 18px"
    height: "44px"
  card:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.xl}"
    padding: "24px"
  badge-success:
    backgroundColor: "{colors.brand-pine-tint}"
    textColor: "{colors.brand-pine-hover}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-warning:
    backgroundColor: "{colors.status-warning-bg}"
    textColor: "{colors.status-warning-text}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-danger:
    backgroundColor: "{colors.status-danger-bg}"
    textColor: "{colors.status-danger-text}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
---

# QuizHero — Design System & UI Guidelines (`DESIGN.md`)

**Product:** QuizHero (one word)  
**Institution:** Cavite State University – Imus Campus (`@cvsu.edu.ph`)  
**Visual Direction:** Institutional Academic Workbench — calm, high-trust, faculty-first clarity with zero "AI-slop" decoration.

---

## 1. Core Brand & Copy Standards

- **Official Naming:** Always use **QuizHero** (one word) and **Cavite State University – Imus Campus**.
- **Accurate AI Messaging:** Never write `"Groq-powered AI"`. Use accurate institutional phrasing such as *"Multi-provider AI drafting with mandatory faculty review"* or *"AI-assisted assessment workbench."*
- **Grounded Copy:** Replace generic hype phrases (`"Reimagined"`, `"Back in the Zone"`, `"Streamline Your Teaching"`) with direct, functional academic language.
- **CTA Hierarchy:** On landing and entry screens, **Faculty Studio** is the primary action (`Enter as Faculty` — solid Pine button) and **Student Studio** is the secondary action (`Enter as Student` — clean bordered button).

---

## 2. Unified Color Tokens (`globals.css`)

Operational dashboards and auth views use the unified Warm Paper + Pine tokens below. (The public landing page in `LandingPage.tsx` scopes the legacy `#0B3126` / `#89964A` / `#FCE8B2` / `#F1F4D6` institutional palette to its own root container.) All other stray hardcoded greens (`#0A3B2C`, `#06281E`, `#07241d`, `#6b8e4e`, `#5b7f2c`, `#00e699`, `#A3E6C2`) and neon cyan hover glows (`rgba(2, 228, 155, 0.3)`) are retired.

### Light Mode (Default — CvSU Warm Paper)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#FAF9F6` | Main page background (Warm Paper) |
| `--bg-surface` | `#FFFFFF` | Cards, modals, sidebar, topbar |
| `--bg-subtle` | `#F3F2EE` | Input fields, table headers, secondary wells |
| `--border-default` | `#E4E4E7` | Standard `1px` crisp card/input borders |
| `--text-primary` | `#18181B` | Primary headings and body copy |
| `--text-secondary` | `#52525B` | Subtitles, metadata, helper text |
| `--brand-pine` | `#1B651B` | Primary buttons, active nav, focus rings |
| `--brand-pine-hover` | `#124712` | Primary button hover, deep emphasis |
| `--brand-pine-tint` | `#EAF4EA` | Active nav fills, verified badges, answer keys |
| `--brand-forest` | `#0D2818` | Dark hero sections or institutional banners |
| `--brand-gold` | `#F3B229` | Institutional accent badges, HITL callouts |

### Semantic Status Tokens
| Role | Text | Background | Border |
| :--- | :--- | :--- | :--- |
| **Success / Published** | `#124712` | `#EAF4EA` | `#1B651B` (25%) |
| **Warning / Draft / Tab-Switch** | `#92400E` | `#FEF3C7` | `#F59E0B` (35%) |
| **Danger / Destructive** | `#B91C1C` | `#FEE2E2` | `#EF4444` (35%) |

### Dark Slate Mode (Optional Theme)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0B0F14` | Main dark background |
| `--bg-surface` | `#111827` | Elevated cards and navigation |
| `--border-default` | `#1F2937` | Subtle `1px` borders |
| `--brand-pine` | `#22C55E` | Accessible emerald accent on dark surfaces |

---

## 3. Typography System

- **Primary UI Font (`Inter`):** Used for all headings, navigation, body text, buttons, and form labels.
- **Monospace Font (`JetBrains Mono`):** Used strictly for tabular data (`font-variant-numeric: tabular-nums`)—exam timers, question counts, invite codes (`SE2-884`), scores, SM-2 intervals, and `@cvsu.edu.ph` badges.
- **Retired:** Remove `Syne` from body text, labels, and bullet lists. Never combine 3+ font families in a single header or greeting.

| Role | Size / Line Height | Weight | Tracking |
| :--- | :--- | :--- | :--- |
| **Page Title (`h1`)** | `28px / 1.18` | `700` (Bold) | `-0.025em` |
| **Section Title (`h2`)** | `16px–18px / 1.3` | `600` (SemiBold) | `-0.01em` |
| **Body / Question Text** | `14px–16px / 1.5` | `400` (Regular) | `0` |
| **UI Label / Metadata** | `12px–13px / 1.4` | `500` (Medium) | `0` |
| **Mono Data / Timers** | `12px–14px / 1.3` | `500–600` | `0` |

---

## 4. Layout, Surfaces, Browser Chrome & Motion Rules

- **Single-Layer Elevation:** Declare elevation once—use `1px solid var(--border-default)` with no shadow for flat cards and inputs, and reserve soft shadow (`shadow-lg`) for floating popovers and modals without stacking heavy borders underneath.
- **Radius Scale:** `rounded-xl` (`12px`) for cards/modals, `rounded-lg` (`8px`) for buttons/inputs, `rounded-full` strictly for small status pills. Avoid oversized `rounded-[32px]` containers.
- **Clean Backgrounds:** Remove decorative dot-grid backgrounds behind operational dashboards and remove ambient `blur-[120px]` glow blobs.
- **Iconography:** Replace all raw Unicode dingbats (`✦`, `▤`, `☑`, `▣`, `♙`, `▥`, `⚙`, `↻`) with uniform `16px–20px` SVG icons (`stroke-width: 1.75`).
- **Browser Surfaces:** Theme `::selection` (`--brand-pine-tint` / `--text-primary`), `caret-color` (`--brand-pine`), `underline-offset` (`2px–4px`), `2px` `--brand-pine` focus rings, and `prefers-reduced-motion: reduce`.
- **Motion & Easing:** Never use bounce or elastic easing or tilted spring-bouncy hero cards. Use exponential ease-out (`cubic-bezier(0.22, 1, 0.36, 1)`) over `150ms–200ms` for hover, focus, and modal states.
- **Touch Targets:** All student exam options and primary action buttons must be at least `44px` tall (`min-h-[44px]`).

---

## 5. Slice-by-Slice Scope

### Slice A: Landing & Auth (`LandingPage.tsx`, `AuthView.tsx`)
- **Landing:** Preserves the institutional dark-forest (`#0B3126`) + sage (`#89964A`) + cream-gold (`#FCE8B2`) palette via CSS variables scoped to `LandingPage.tsx`, with interactive assessment preview and gradebook showcase.
- **Auth:** Single clean card (`rounded-xl`, `max-w-md`) on Warm Paper (`#FAF9F6`) with `Inter` typography, `@cvsu.edu.ph` Google OAuth sign-in button, local dev test-account shortcuts, and clear role-routing—removing double-stacked green pills and neon `#00e699` accents.

### Slice B: Student Workspace (`QuizBrowser.tsx`, `QuizPlayer.tsx`, `ResultsScreen.tsx`)
- **Pre-Quiz Briefing Modal:** Clear summary of Time Limit, Retakes Allowed, Question Count, and Tab-Switch Monitoring before starting.
- **Timed Quiz Runner:** Sticky top bar with live `Answers saved` autosave indicator, `tabular-nums` countdown timer, `48px` touch-friendly choices, and zero mid-exam correctness leaks.
- **Results & Retention:** Instant score breakdown with AI explanations, SM-2 Due Reviews with clear interval previews, and a calm Hero Bot panel (no bounce motion).

### Slice C: Faculty Studio (`TeacherDashboard.tsx`, `Gradebook.tsx`, Classes)
- **Authoring Workbench:** Decluttered generator (Topic vs. File upload, accurate format selector, smooth question-count slider, collapsible optional settings) outputting private **Drafts** first.
- **HITL Review & Preview:** Working Preview modal for both Draft and Published assessments with inline draft editing before publishing.
- **Classes & Gradebook:** Active/Archived class tabs, safe soft-delete confirmation, `Tab Switches` audit column, `Faculty Score Override` modal, and `Export CSV`.

---

## Components

- **Buttons:** `min-h-[44px]`, `rounded-lg` (`8px`), `150ms–200ms cubic-bezier(0.22, 1, 0.36, 1)` transitions. Primary actions use `--brand-pine` (`#1B651B`) with `--brand-pine-hover` (`#124712`); secondary actions use `--bg-surface` (`#FFFFFF`) with `1px solid var(--border-default)`.
- **Cards & Modals:** `rounded-xl` (`12px`), `bg-surface` (`#FFFFFF`). Flat cards use `1px solid var(--border-default)` (`#E4E4E7`) with no shadow; floating popovers and modals use `shadow-lg` as their single elevation layer.
- **Inputs & Selectors:** `rounded-lg` (`8px`), `min-h-[44px]` for interactive controls, `--bg-subtle` (`#F3F2EE`) or `--bg-surface` with `1px solid var(--border-default)` and `--brand-pine` focus rings.
- **Status Badges:** `rounded-full` strictly for compact pills using the semantic Success (`#EAF4EA` / `#124712`), Warning (`#FEF3C7` / `#92400E`), and Danger (`#FEE2E2` / `#B91C1C`) tokens.
