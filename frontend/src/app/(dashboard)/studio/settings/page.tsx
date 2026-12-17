"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { compressAvatarImage } from "@/lib/compress-avatar-image";

const INITIALS_PRESETS = [
  {
    id: "sage",
    label: "Sage",
    circleClass: "border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]",
  },
  {
    id: "forest",
    label: "Forest",
    circleClass: "border-[var(--brand-forest)] bg-[var(--brand-forest)] text-white",
  },
  {
    id: "moss",
    label: "Pine",
    circleClass: "border-[var(--brand-pine)] bg-[var(--brand-pine)] text-white",
  },
  {
    id: "cream",
    label: "Paper",
    circleClass: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)]",
  },
] as const;

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "F";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function FacultySettingsPage() {
  const { user } = useAuth();

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [selectedPreset, setSelectedPreset] = useState<string>("sage");
  const [customAvatarDataUrl, setCustomAvatarDataUrl] = useState<string>("");
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string>("");

  useEffect(() => {
    if (!user) return;
    const emailKey = user.email || "default";
    const storageKey = `quizhero_profile_${emailKey}`;
    const legacyStudentKey = `quizhero_student_profile_${emailKey}`;
    const savedRaw =
      typeof window !== "undefined"
        ? localStorage.getItem(storageKey) || localStorage.getItem(legacyStudentKey)
        : null;
    const saved = savedRaw ? JSON.parse(savedRaw) : null;

    setFullName(saved?.fullName || user.full_name || user.name || "");
    setUsername(
      saved?.username ||
        (user as { username?: string }).username ||
        (user.email ? user.email.split("@")[0] : "faculty")
    );
    setSelectedPreset(saved?.selectedPreset || "sage");
    setCustomAvatarDataUrl(saved?.customAvatarDataUrl || "");
    setAvatarRemoved(saved?.avatarRemoved === true);
  }, [user]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setIsProcessingImage(true);
    setSavedMessage("Processing photo...");
    try {
      const dataUrl = await compressAvatarImage(file);
      setCustomAvatarDataUrl(dataUrl);
      setSelectedPreset("custom");
      setAvatarRemoved(false);
      setSavedMessage("");
    } catch (error) {
      setSavedMessage(
        error instanceof Error ? error.message : "Could not process this image."
      );
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isProcessingImage) return;

    const cleanName = fullName.trim() || user.full_name || user.name || "Faculty";
    const cleanUsername = username
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");

    const emailKey = user.email || "default";
    const storageKey = `quizhero_profile_${emailKey}`;
    const profilePayload = {
      fullName: cleanName,
      username: cleanUsername || "faculty",
      selectedPreset,
      customAvatarDataUrl: selectedPreset === "custom" ? customAvatarDataUrl : "",
      avatarRemoved: selectedPreset !== "custom" && avatarRemoved,
    };

    localStorage.setItem(storageKey, JSON.stringify(profilePayload));

    for (const key of Object.keys(localStorage)) {
      if (key.includes("user") || key.includes("auth")) {
        try {
          const parsed = JSON.parse(localStorage.getItem(key) || "null");
          if (parsed && typeof parsed === "object" && parsed.email === user.email) {
            parsed.full_name = cleanName;
            parsed.name = cleanName;
            parsed.username = profilePayload.username;
            if (profilePayload.customAvatarDataUrl) {
              parsed.avatar_url = profilePayload.customAvatarDataUrl;
            } else {
              if (
                typeof parsed.avatar_url === "string" &&
                parsed.avatar_url.startsWith("data:image/")
              ) {
                delete parsed.avatar_url;
              }
              if (
                typeof parsed.avatar === "string" &&
                parsed.avatar.startsWith("data:image/")
              ) {
                delete parsed.avatar;
              }
            }
            localStorage.setItem(key, JSON.stringify(parsed));
          }
        } catch {
          // Ignore non-JSON storage keys
        }
      }
    }

    window.dispatchEvent(new Event("quizhero:profile-updated"));
    setSavedMessage("Faculty profile settings saved.");
  };

  const initials = getInitials(
    fullName || user?.full_name || user?.name || user?.email || "Faculty"
  );
  const activePresetObj =
    INITIALS_PRESETS.find((p) => p.id === selectedPreset) || INITIALS_PRESETS[0];

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-[var(--border-default)] pb-4">
        <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">
          Faculty Profile &amp; Settings
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Customize your display name, username handle, and monogram or avatar for Faculty Studio.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 sm:p-8"
      >
        {/* Monogram Avatar Presets + Custom Photo Upload */}
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-[var(--text-primary)]">
            Avatar Monogram
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <div
              className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 text-lg font-semibold ${activePresetObj.circleClass}`}
            >
              {selectedPreset === "custom" && customAvatarDataUrl ? (
                <img
                  src={customAvatarDataUrl}
                  alt="Custom avatar preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {INITIALS_PRESETS.map((preset) => {
                const isSelected = selectedPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isProcessingImage}
                    onClick={() => {
                      setSelectedPreset(preset.id);
                      setCustomAvatarDataUrl("");
                      setAvatarRemoved(true);
                      setSavedMessage("");
                    }}
                    className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? "border-[var(--brand-pine)] bg-[var(--brand-pine-tint)] text-[var(--brand-pine-hover)]"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-semibold ${preset.circleClass}`}
                    >
                      {initials}
                    </span>
                    <span>{preset.label}</span>
                  </button>
                );
              })}

              <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-dashed border-[var(--brand-pine)] bg-[var(--brand-pine-tint)]/40 px-3.5 text-xs font-semibold text-[var(--brand-pine-hover)] transition-colors hover:bg-[var(--brand-pine-tint)]">
                {isProcessingImage ? "Processing..." : "Upload Photo"}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                  disabled={isProcessingImage}
                />
              </label>
              {selectedPreset === "custom" && customAvatarDataUrl && (
                <button
                  type="button"
                  disabled={isProcessingImage}
                  onClick={() => {
                    setCustomAvatarDataUrl("");
                    setSelectedPreset("sage");
                    setAvatarRemoved(true);
                    setSavedMessage("Photo removed. Save changes to use your initials.");
                  }}
                  className="min-h-[44px] cursor-pointer rounded-lg border border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--status-danger-text)] transition-colors hover:bg-[var(--status-danger-bg)]"
                >
                  Remove Photo
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Display Name */}
        <div className="space-y-1.5">
          <label
            htmlFor="faculty-fullname"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Display Name
          </label>
          <input
            id="faculty-fullname"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g., Prof. Juan Dela Cruz"
            className="min-h-[44px] w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--brand-pine)] focus:outline-none"
          />
        </div>

        {/* Username */}
        <div className="space-y-1.5">
          <label
            htmlFor="faculty-username"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Username
          </label>
          <div className="flex min-h-[44px] items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 focus-within:border-[var(--brand-pine)]">
            <span className="font-mono text-sm text-[var(--brand-pine)]">@</span>
            <input
              id="faculty-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="your.username"
              className="w-full bg-transparent px-2 py-2 font-mono text-sm text-[var(--text-primary)] focus:outline-none"
            />
          </div>
        </div>

        {/* Institutional Email (Read-only) */}
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Institutional Email
          </label>
          <input
            type="text"
            value={user?.email || ""}
            disabled
            className="min-h-[44px] w-full cursor-not-allowed rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-2 font-mono text-xs text-[var(--text-secondary)]"
          />
        </div>

        {savedMessage && (
          <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--brand-pine-tint)] px-4 py-3 text-xs font-semibold text-[var(--brand-pine-hover)]">
            {savedMessage}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isProcessingImage}
            className="min-h-[44px] rounded-lg bg-[var(--brand-pine)] px-5 text-xs font-semibold text-white transition-colors hover:bg-[var(--brand-pine-hover)] cursor-pointer disabled:opacity-50"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}