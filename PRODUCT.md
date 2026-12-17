# QuizHero — Product Context (`PRODUCT.md`)

<!-- impeccable:product-schema 1 -->

**Product Name:** QuizHero (one word)  
**Institution:** Cavite State University – Imus Campus (`@cvsu.edu.ph`)  
**Course Context:** Software Engineering II (BS Computer Science)  
**Developers:** Althea Nicole Kabigting, Joshua Tejada, Sean Andrei Emralino  

## Platform

web

---

## Positioning

QuizHero is a **faculty-first, AI-assisted assessment and study platform** built for Cavite State University – Imus Campus. Unlike stateless student flashcard apps, QuizHero pairs rapid AI exam drafting with **mandatory Human-in-the-Loop (HITL) faculty approval**, institutional `@cvsu.edu.ph` role-based access control, persistent PostgreSQL gradebooks, and evidence-based student retention tools.

**Core Principle:** *AI drafts the exam. Faculty keeps the authority.*

---

## Operating Context

### Target Users & Roles (RBAC)

Access is restricted to verified `@cvsu.edu.ph` Google OAuth 2.0 accounts, automatically routing users into their respective workspaces:

1. **Faculty (`Faculty Studio`)**
   * **Primary Goal:** Cut down quiz drafting and open-ended grading time without sacrificing academic rigor or control.
   * **Key Needs:** Syllabus-grounded drafting from PDFs/scans/Word files, private draft editing before publishing, class lifecycle management, exam fairness monitoring, and exportable gradebooks.
2. **Students (`Student Studio`)**
   * **Primary Goal:** Take fair, reliable online assessments and retain course concepts long-term.
   * **Key Needs:** Clear pre-quiz rules, autosaved exam progress, instant post-submit explanations, SM-2 spaced-repetition flashcards, and guided concept tutoring via Hero Bot.

### Core Product Capabilities

#### Faculty Studio
* **Multi-Format Ingestion:** Generate assessments from digital PDFs, scanned PDFs (via Vision OCR), `.docx` handouts, lecture photos, or course topic prompts.
* **Supported Formats:** Multiple-Choice, Open-Ended, Mixed Exams, and Flashcards.
* **Human-in-the-Loop (HITL) Draft Review:** All AI outputs land in an unpublished **Draft** state. Faculty must review, edit question stems/answer keys, preview read-only, configure timers/retakes, and explicitly click **Approve & Publish**.
* **Class Lifecycle Management:** Create sections with join invite codes (e.g., `BSCS 3A`), archive completed sections (pausing new joins while preserving history), and soft-delete old classes/quizzes without losing student grade records.
* **Integrity & Grading Governance:** Server-Side Answer Protection (answer keys stripped from client payloads until submission), tab-switch event logging, semantic AI grading for open-ended responses, one-click **Faculty Score Override**, and **CSV Gradebook Export**.

#### Student Studio
* **Pre-Quiz Briefing:** Displays time limit, retakes remaining, question count, and tab-switch policy before starting.
* **Timed Assessment Runner:** Live countdown timer, automatic answer saving on every selection, touch-friendly controls, and zero mid-exam answer leaks.
* **Post-Submit Evaluation:** Instant objective scoring, AI-assisted open-ended feedback, and item-by-item explanations.
* **Long-Term Retention:** Lesson flashcards powered by **SuperMemo-2 (SM-2)** spaced repetition (`Again`, `Hard`, `Good`, `Easy` recalculating easiness factor and next review intervals).
* **Hero Bot:** Course-aware AI study tutor available outside active exams for guided explanations (supporting natural English/Taglish clarifications).

### Technical Architecture

* **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS
* **Backend:** Python FastAPI, SQLAlchemy
* **Database & Persistence:** PostgreSQL (users, classes, quiz drafts, submissions, tab-switch logs, SM-2 schedules, cached OCR/question pools)
* **Authentication & Security:** Institutional `@cvsu.edu.ph` Google OAuth 2.0, Role-Based Access Control (RBAC), Server-Side Answer Protection
* **Multi-Provider AI Router (`llm_router.py`):**
  * Fault-tolerant routing with rate-limit cooldowns across **Cerebras**, **Gemini**, **Groq** (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, with Llama fallbacks), **OpenRouter**, **NVIDIA**, and **TokenRouter/GonkaRouter**.
  * **PDF & OCR Pipeline:** Native PDF reading via Gemini (and OpenRouter `cloudflare-ai` for digital PDFs), with a local `pypdfium2` + Qwen Vision-OCR fallback pipeline for scanned documents.

---

## Evidence on Hand

### Empirical Evaluation Benchmarks (ISO/IEC 25010:2011)

Evaluated on campus at Cavite State University – Imus Campus with **N = 52** participants (**39 Students**, **13 Faculty**):

* **Overall Weighted Mean:** `4.55 / 5.00`
* **Bug-Free Sessions:** `84.85%`
* **Characteristic Breakdown:**
  * Functional Suitability: `4.69 / 5.00`
  * Security: `4.62 / 5.00`
  * Compatibility: `4.56 / 5.00`
  * Reliability: `4.50 / 5.00`
  * Usability: `4.47 / 5.00`
  * Performance Efficiency: `4.46 / 5.00`

---

## Product Principles

* Always write **QuizHero** (one word) and **Cavite State University – Imus Campus**.
* Never describe the AI layer as `"Groq-powered AI"`; reference the **Multi-Provider AI Router** with **Human-in-the-Loop faculty review**.
* Keep **Faculty Studio** as the primary CTA and **Student Studio** as the secondary CTA on entry screens.
* Never expose answer keys or correctness indicators during an active timed student attempt.
