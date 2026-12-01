"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { compressAvatarImage } from "@/lib/compress-avatar-image";

const INITIALS_PRESETS = [
  {
    id: "sage",
    label: "Sage",
    circleClass: "border-cvsu-dark bg-[#eef5e9] text-cvsu-dark",
  },
  {
    id: "forest",
    label: "Forest",
    circleClass: "border-cvsu-dark bg-cvsu-dark text-white",
  },
  {
    id: "moss",
    label: "Moss",
    circleClass: "border-[#5b7f2c] bg-[#5b7f2c] text-white",
  },
  {
    id: "cream",
    label: "Ivory",
    circleClass: "border-[#5b7f2c] bg-[#F7F7F2] text-cvsu-dark",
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
      <div className="border-b border-[#dce8dd] pb-4">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#5b7f2c]">
          FACULTY ACCOUNT PREFERENCES
        </p>
        <h2 className="mt-1 font-syne text-xl font-bold text-cvsu-dark">
          Faculty Profile &amp; Settings
        </h2>
        <p className="mt-1 text-xs text-stone-600">
          Customize your display name, username handle, and monogram or avatar for Faculty Studio.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-3xl border border-[#dce8dd] bg-white p-6 shadow-2xs sm:p-8"
      >
        {/* Monogram Avatar Presets + Custom Photo Upload */}
        <div className="space-y-3">
          <label className="block font-mono text-xs font-bold uppercase tracking-wider text-cvsu-dark">
            Avatar Monogram
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <div
              className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 font-syne text-lg font-bold ${activePresetObj.circleClass}`}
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
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      isSelected
                        ? "border-[#5b7f2c] bg-[#eef5e9] text-cvsu-dark ring-1 ring-[#5b7f2c]"
                        : "border-[#dce8dd] bg-white text-stone-700 hover:bg-[#eef5e9]/50"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full border font-syne text-[10px] font-bold ${preset.circleClass}`}
                    >
                      {initials}
                    </span>
                    <span>{preset.label}</span>
                  </button>
                );
              })}

              <label className="cursor-pointer rounded-xl border border-dashed border-[#5b7f2c] bg-[#eef5e9]/40 px-3.5 py-2.5 text-xs font-semibold text-cvsu-dark transition hover:bg-[#eef5e9]">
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
                  className="cursor-pointer rounded-xl border border-red-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-red-700 transition hover:bg-red-50"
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
            className="block font-mono text-xs font-bold uppercase tracking-wider text-cvsu-dark"
          >
            Display Name
          </label>
          <input
            id="faculty-fullname"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g., Prof. Juan Dela Cruz"
            className="w-full rounded-xl border border-[#dce8dd] bg-[#FAFBF9] px-4 py-2.5 text-sm text-cvsu-dark focus:border-[#5b7f2c] focus:outline-none"
          />
        </div>

        {/* Username */}
        <div className="space-y-1.5">
          <label
            htmlFor="faculty-username"
            className="block font-mono text-xs font-bold uppercase tracking-wider text-cvsu-dark"
          >
            Username
          </label>
          <div className="flex items-center rounded-xl border border-[#dce8dd] bg-[#FAFBF9] px-3.5">
            <span className="font-mono text-sm text-[#5b7f2c]">@</span>
            <input
              id="faculty-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="your.username"
              className="w-full bg-transparent px-2 py-2.5 font-mono text-sm text-cvsu-dark focus:outline-none"
            />
          </div>
        </div>

        {/* Institutional Email (Read-only) */}
        <div className="space-y-1.5">
          <label className="block font-mono text-xs font-bold uppercase tracking-wider text-stone-500">
            Institutional Email
          </label>
          <input
            type="text"
            value={user?.email || ""}
            disabled
            className="w-full cursor-not-allowed rounded-xl border border-stone-200 bg-stone-100 px-4 py-2.5 font-mono text-xs text-stone-500"
          />
        </div>

        {savedMessage && (
          <div className="rounded-2xl border border-[#dce8dd] bg-[#eef5e9] px-4 py-3 text-xs font-semibold text-cvsu-dark">
            {savedMessage}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isProcessingImage}
            className="rounded-xl bg-[#5b7f2c] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-2xs transition hover:bg-cvsu-dark cursor-pointer"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}