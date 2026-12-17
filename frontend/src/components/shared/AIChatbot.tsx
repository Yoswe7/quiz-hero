"use client";

import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CvSUUser } from "@/types/quiz";
import { sendChatMessage } from "@/lib/api";
import {
  IconCvSU,
  IconMessage,
  IconRefresh,
  IconSend,
  IconTrash,
  IconX,
} from "@/components/icons";

interface Props {
  currentUser?: CvSUUser | null;
  activeTopic?: string;
}

interface Message {
  id: string;
  role: "user" | "model";
  content: string;
  timestamp: string;
}

const DEFAULT_SUGGESTIONS = [
  "Explain Data Structures & Algorithms simply",
  "Give me a practice quiz question for my exam",
  "Best study strategies for CvSU Imus midterms",
  "How do I generate a quiz from my lecture notes?",
];

export default function AIChatbot({ currentUser, activeTopic }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome-msg",
      role: "model",
      content: `Kamusta ${currentUser ? currentUser.full_name.split(" ")[0] : "there"}! I am **Hero Bot**, your AI Study & Assessment Partner at **CvSU – Imus Campus**.\n\nAsk me anything about your lessons, review difficult topics, practice with flash quiz questions, or get study tips for your exams!`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestControllerRef = useRef<AbortController | null>(null);

  // Auto-scroll to bottom on new message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isLoading]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  const messageSeqRef = useRef(0);
  const nextMessageId = (prefix: string) => {
    messageSeqRef.current += 1;
    return `${prefix}-${messageSeqRef.current}`;
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text || isLoading) return;

    const userMsg: Message = {
      id: nextMessageId("user"),
      role: "user",
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);
    const requestController = new AbortController();
    requestControllerRef.current = requestController;

    try {
      const payload = newMessages
        .filter((m) => m.id !== "welcome-msg")
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      if (payload.length === 0) {
        payload.push({ role: "user", content: text });
      }

      const replyText = await sendChatMessage(
        payload,
        currentUser?.full_name,
        currentUser?.role,
        activeTopic,
        requestController.signal
      );

      const aiMsg: Message = {
        id: nextMessageId("ai"),
        role: "model",
        content: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }

      const errorMessage = err instanceof Error
        ? err.message
        : "I encountered an issue connecting to the AI service. Please try again.";
      const errorMsg: Message = {
        id: nextMessageId("err"),
        role: "model",
        content: errorMessage,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
      requestControllerRef.current = null;
    }
  };

  const handleStopResponse = () => {
    requestControllerRef.current?.abort();
    setIsLoading(false);
    setMessages((prev) => [
      ...prev,
      {
        id: nextMessageId("stopped"),
        role: "model",
        content: "Response stopped.",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
    ]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: nextMessageId("welcome"),
        role: "model",
        content: `Chat history cleared. How can I help you with your subjects at CvSU Imus today?`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
    ]);
  };

  const renderInlineMarkdown = (input: string) => {
    const tokenPattern =
      /(`[^`\n]+`|\[[^\]\n]+\]\((?:https?:\/\/[^\s)]+|\/[^\s)]*)\)|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
    const parts = input.split(tokenPattern);

    return parts.map((part, idx) => {
      if (!part) return null;
      if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
        return (
          <code
            key={idx}
            className="rounded bg-slate-500/15 px-1 py-0.5 font-mono text-[11px]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith("[")) {
        const linkMatch = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)$/.exec(part);
        if (linkMatch) {
          const [, label, href] = linkMatch;
          const isExternal = !href.startsWith("/");
          return (
            <a
              key={idx}
              href={href}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              className="font-semibold underline decoration-current/40 hover:decoration-current"
            >
              {label}
            </a>
          );
        }
      }
      if (part.startsWith("***") && part.endsWith("***") && part.length > 6) {
        return (
          <strong key={idx} className="font-bold italic">
            {part.slice(3, -3)}
          </strong>
        );
      }
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return (
          <strong key={idx} className="font-bold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        return <em key={idx}>{part.slice(1, -1)}</em>;
      }
      return <span key={idx}>{part}</span>;
    });
  };

  const renderFormattedText = (text: string) => {
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    type MarkdownBlock = ReturnType<typeof renderInlineMarkdown>[number];
    const nodes: MarkdownBlock[] = [];

    const isTableSeparator = (line: string) =>
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

    const parseTableCells = (line: string) => {
      const stripped = line.trim().replace(/^\|/, "").replace(/\|$/, "");
      return stripped.split("|").map((cell) => cell.trim());
    };

    const unorderedRe = /^(\s*)[-*+]\s+(.*)$/;
    const orderedRe = /^(\s*)\d+[.)]\s+(.*)$/;
    const headingRe = /^(#{1,4})\s+(.*)$/;
    const hrRe = /^(?:---+|___+|\*\*\*+)$/;

    let i = 0;
    while (i < lines.length) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      if (trimmed.startsWith("```")) {
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        nodes.push(
          <pre
            key={`code-${i}`}
            className="my-1.5 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100"
          >
            <code>{codeLines.join("\n")}</code>
          </pre>
        );
        continue;
      }

      const headingMatch = headingRe.exec(trimmed);
      if (headingMatch) {
        const level = headingMatch[1].length;
        nodes.push(
          <div
            key={`h-${i}`}
            className={
              level <= 2
                ? "mt-2 text-[13px] font-bold leading-snug"
                : "mt-1.5 text-xs font-bold leading-snug"
            }
          >
            {renderInlineMarkdown(headingMatch[2])}
          </div>
        );
        i += 1;
        continue;
      }

      if (hrRe.test(trimmed)) {
        nodes.push(<hr key={`hr-${i}`} className="my-2 border-current/15" />);
        i += 1;
        continue;
      }

      if (trimmed.startsWith(">")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i += 1;
        }
        nodes.push(
          <blockquote
            key={`q-${i}`}
            className="my-1.5 space-y-1 border-l-2 border-current/35 pl-2.5 italic opacity-85"
          >
            {quoteLines.map((qLine, qIdx) => (
              <p key={qIdx} className="leading-relaxed">
                {renderInlineMarkdown(qLine)}
              </p>
            ))}
          </blockquote>
        );
        continue;
      }

      if (rawLine.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headers = parseTableCells(rawLine);
        const startIdx = i;
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          rows.push(parseTableCells(lines[i]));
          i += 1;
        }
        nodes.push(
          <div
            key={`tbl-${startIdx}`}
            className="my-1.5 overflow-x-auto rounded-lg border border-current/20"
          >
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="bg-slate-500/10 font-bold">
                <tr>
                  {headers.map((header, hIdx) => (
                    <th key={hIdx} className="border-b border-current/20 px-2 py-1">
                      {renderInlineMarkdown(header)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rIdx) => (
                  <tr key={rIdx} className="border-b border-current/10 last:border-b-0">
                    {headers.map((_, cIdx) => (
                      <td key={cIdx} className="px-2 py-1 align-top">
                        {renderInlineMarkdown(row[cIdx] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      if (unorderedRe.test(rawLine)) {
        const listStart = i;
        const items: { indent: number; content: string }[] = [];
        while (i < lines.length) {
          const match = unorderedRe.exec(lines[i]);
          if (!match) break;
          items.push({ indent: match[1].length, content: match[2] });
          i += 1;
        }
        nodes.push(
          <ul key={`ul-${listStart}`} className="my-1 list-disc space-y-1 pl-4">
            {items.map((item, itemIdx) => (
              <li
                key={itemIdx}
                className={item.indent >= 2 ? "ml-3 leading-relaxed" : "leading-relaxed"}
              >
                {renderInlineMarkdown(item.content)}
              </li>
            ))}
          </ul>
        );
        continue;
      }

      if (orderedRe.test(rawLine)) {
        const listStart = i;
        const items: { indent: number; content: string }[] = [];
        while (i < lines.length) {
          const match = orderedRe.exec(lines[i]);
          if (!match) break;
          items.push({ indent: match[1].length, content: match[2] });
          i += 1;
        }
        nodes.push(
          <ol key={`ol-${listStart}`} className="my-1 list-decimal space-y-1 pl-4">
            {items.map((item, itemIdx) => (
              <li
                key={itemIdx}
                className={item.indent >= 2 ? "ml-3 leading-relaxed" : "leading-relaxed"}
              >
                {renderInlineMarkdown(item.content)}
              </li>
            ))}
          </ol>
        );
        continue;
      }

      const paraStart = i;
      const paraLines: string[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        const curTrimmed = cur.trim();
        if (
          !curTrimmed ||
          curTrimmed.startsWith("```") ||
          headingRe.test(curTrimmed) ||
          hrRe.test(curTrimmed) ||
          curTrimmed.startsWith(">") ||
          unorderedRe.test(cur) ||
          orderedRe.test(cur) ||
          (cur.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
        ) {
          break;
        }
        paraLines.push(cur);
        i += 1;
      }
      nodes.push(
        <p key={`p-${paraStart}`} className="leading-relaxed">
          {paraLines.map((pLine, pIdx) => (
            <span key={pIdx} className={pIdx > 0 ? "block mt-0.5" : undefined}>
              {renderInlineMarkdown(pLine)}
            </span>
          ))}
        </p>
      );
    }

    return <div className="space-y-1.5">{nodes}</div>;
  };

  return (
    <div className={`fixed bottom-5 right-5 ${isOpen ? "z-50" : "z-30"}`}>

      {/* Floating Toggle Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="flex min-h-[44px] items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--brand-forest)] px-4 py-2.5 text-white shadow-sm transition-colors duration-150 hover:bg-[var(--brand-pine-hover)] cursor-pointer"
          aria-label="Open Hero Bot AI Study Assistant"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white">
            <IconMessage size={17} />
          </span>

          <div className="text-left hidden sm:block">
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold text-white leading-none">Hero Bot</p>
              <span className="rounded-full bg-[var(--brand-gold)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#18181B]">
                CvSU Imus
              </span>
            </div>
            <p className="mt-1 text-[11px] text-white/75 leading-none">AI Study Assistant</p>
          </div>
        </button>
      )}

      {/* Expanded Chatbot Modal Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-[calc(100vw-2.5rem)] max-w-[360px] sm:w-[420px] sm:max-w-[420px] h-[560px] max-h-[85vh] bg-[var(--bg-surface)] rounded-xl shadow-md border border-[var(--border-default)] overflow-hidden flex flex-col text-[var(--text-primary)]"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-[var(--brand-forest)] text-white flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center overflow-hidden shrink-0">
                  <IconCvSU size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold tracking-tight text-white">Hero Bot</h3>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/15 text-white">
                      Imus Campus
                    </span>
                  </div>
                  <p className="text-[11px] text-white/75">
                    {currentUser
                      ? `${currentUser.full_name} (${currentUser.role?.toLowerCase() === "teacher" ? "Faculty" : "Student"})`
                      : "Cavite State University – Imus Campus"}
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1 text-white/80">
                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Clear chat history"
                  aria-label="Clear chat history"
                  className="flex h-9 w-9 items-center justify-center hover:text-white hover:bg-white/10 rounded-lg transition-colors duration-150 cursor-pointer"
                >
                  <IconTrash size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title="Minimize chat"
                  aria-label="Minimize chat"
                  className="flex h-9 w-9 items-center justify-center hover:text-white hover:bg-white/10 rounded-lg transition-colors duration-150 cursor-pointer"
                >
                  <IconX size={16} />
                </button>
              </div>
            </div>

            {/* Scrollable Message History */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-[var(--bg-canvas)] text-xs sm:text-sm">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const isError = msg.id.startsWith("err-");
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] p-3 rounded-xl leading-relaxed ${
                        isUser
                          ? "bg-[var(--brand-pine)] text-white"
                          : isError
                          ? "bg-[var(--status-danger-bg)] text-[var(--status-danger-text)] border border-[var(--status-danger-border)]"
                          : "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-default)]"
                      }`}
                    >
                      <div className="break-words font-normal">
                        {renderFormattedText(msg.content)}
                      </div>
                      {isError && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
                              if (lastUserMsg) handleSendMessage(lastUserMsg.content);
                            }}
                            className="text-xs font-semibold text-[var(--status-danger-text)] underline inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <IconRefresh size={13} />
                            <span>Retry query</span>
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] text-[var(--text-secondary)] mt-1 px-1 font-mono tabular-nums">
                      {msg.timestamp}
                    </span>
                  </div>
                );
              })}

              {/* Typing / Loading Bubble */}
              {isLoading && (
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] bg-[var(--bg-surface)] px-3 py-2.5 rounded-xl border border-[var(--border-default)] w-fit">
                  <div className="flex gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-pine)] animate-pulse" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-pine)] animate-pulse [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-pine)] animate-pulse [animation-delay:300ms]" />
                  </div>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Hero Bot is analyzing...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Suggestion Chips */}
            {messages.length <= 3 && !isLoading && (
              <div className="px-4 py-2 bg-[var(--bg-surface)] border-t border-[var(--border-default)] flex gap-1.5 overflow-x-auto">
                {DEFAULT_SUGGESTIONS.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(s)}
                    className="text-xs font-medium bg-[var(--bg-subtle)] hover:bg-[var(--brand-pine-tint)] hover:text-[var(--brand-pine-hover)] border border-[var(--border-default)] px-3 py-1.5 rounded-lg shrink-0 transition-colors duration-150 cursor-pointer text-[var(--text-primary)]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {/* Input Bar */}
            <div className="p-3 bg-[var(--bg-surface)] border-t border-[var(--border-default)]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  placeholder="Ask Hero Bot a question or prompt..."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={isLoading}
                  className="min-h-[44px] flex-1 px-3.5 py-2 text-xs sm:text-sm bg-[var(--bg-subtle)] rounded-lg border border-[var(--border-default)] focus:outline-none focus:border-[var(--brand-pine)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                />
                {isLoading ? (
                  <button
                    type="button"
                    onClick={handleStopResponse}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--text-secondary)] text-white transition-colors duration-150 hover:bg-[var(--brand-pine)] cursor-pointer"
                    aria-label="Stop Hero Bot response"
                    title="Stop Hero Bot response"
                  >
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <rect x="6" y="6" width="12" height="12" rx="1.5" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="h-11 w-11 rounded-lg bg-[var(--brand-pine)] hover:bg-[var(--brand-pine-hover)] text-white disabled:opacity-40 flex items-center justify-center transition-colors duration-150 shrink-0 cursor-pointer"
                    aria-label="Send Message to Hero Bot"
                  >
                    <IconSend size={16} />
                  </button>
                )}
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
