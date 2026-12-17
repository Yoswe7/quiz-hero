"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GoogleLogin, CredentialResponse } from "@react-oauth/google";
import { useAuth } from "@/lib/auth/AuthContext";
import { authenticateCvSUGoogle, authenticateLocalTestStudent, authenticateLocalTestTeacher, ApiError } from "@/lib/api";
import { AuthMode } from "@/types/quiz";
import { AuthView } from "@/components/auth/AuthView";

interface LoginPageProps {
  showDevBypass?: boolean;
}

function parseInitialRole(roleParam: string | null): "STUDENT" | "TEACHER" {
  const normalized = roleParam?.toLowerCase();
  return normalized === "faculty" || normalized === "teacher" ? "TEACHER" : "STUDENT";
}

function parseInitialMode(modeParam: string | null): AuthMode {
  return modeParam === "signup" ? "signup" : "signin";
}

export default function LoginPage({ showDevBypass = false }: LoginPageProps) {
  // Wrap the client content in a Suspense boundary so useSearchParams() does not
  // de-opt prerendering of the /login and /login/developers routes.
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[var(--bg-canvas)]" aria-hidden="true" />
      }
    >
      <LoginPageContent showDevBypass={showDevBypass} />
    </Suspense>
  );
}

function LoginPageContent({ showDevBypass = false }: LoginPageProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, login, isLoaded } = useAuth();

  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    parseInitialMode(searchParams.get("mode"))
  );
  const [selectedRole, setSelectedRole] = useState<"STUDENT" | "TEACHER">(() =>
    parseInitialRole(searchParams.get("role"))
  );
  const [facultyCode, setFacultyCode] = useState<string>("");
  const [cachedCredential, setCachedCredential] = useState<string | null>(null);

  const [error, setError] = useState<string>("");
  const [infoNotice, setInfoNotice] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [googleContainerEl, setGoogleContainerEl] = useState<HTMLDivElement | null>(null);
  const [googleBtnWidth, setGoogleBtnWidth] = useState<number>(276);

  useEffect(() => {
    if (!googleContainerEl) return;

    const updateWidth = () => {
      const measured = Math.floor(googleContainerEl.getBoundingClientRect().width);
      if (measured > 0) {
        setGoogleBtnWidth(Math.max(200, Math.min(360, measured)));
      }
    };

    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(googleContainerEl);
    return () => observer.disconnect();
  }, [googleContainerEl]);

  // If already logged in, route automatically
  useEffect(() => {
    if (isLoaded && user) {
      const isTeacher = user.role?.toLowerCase() === "teacher";
      router.replace(isTeacher ? "/studio" : "/dashboard");
    }
  }, [user, isLoaded, router]);

  const executeAuth = async (
    credential: string,
    mode: AuthMode,
    role?: "STUDENT" | "TEACHER",
    code?: string
  ) => {
    setIsLoading(true);
    setError("");

    try {
      const authUser = await authenticateCvSUGoogle({
        credential,
        auth_mode: mode,
        requested_role: role,
        faculty_code: code,
      });

      if (!authUser.token) {
        throw new Error("Missing session token from institutional authentication service.");
      }

      login(authUser, authUser.token);

      const isTeacher = authUser.role?.toLowerCase() === "teacher";
      router.push(isTeacher ? "/studio" : "/dashboard");
    } catch (err: unknown) {
      const status = (err as ApiError)?.status;
      const msg = err instanceof Error ? err.message : "Authentication failed.";

      if (mode === "signin" && status === 404) {
        setCachedCredential(credential);
        setAuthMode("signup");
        setInfoNotice(
          "Almost done! We verified your CvSU Google account—select your role below to complete registration."
        );
        setError("");
      } else {
        setError(msg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse: CredentialResponse) => {
    if (!credentialResponse.credential) {
      setError("No Google credential returned. Please try again.");
      return;
    }

    if (authMode === "signup" && selectedRole === "TEACHER" && !facultyCode.trim()) {
      setError("Please enter your official Faculty Verification Code before registering as faculty.");
      return;
    }

    await executeAuth(
      credentialResponse.credential,
      authMode,
      authMode === "signup" ? selectedRole : undefined,
      authMode === "signup" && selectedRole === "TEACHER" ? facultyCode.trim() : undefined
    );
  };

  const handleCompleteRegistration = async () => {
    if (!cachedCredential) return;

    if (selectedRole === "TEACHER" && !facultyCode.trim()) {
      setError("Please enter your official Faculty Verification Code before registering as faculty.");
      return;
    }

    await executeAuth(
      cachedCredential,
      "signup",
      selectedRole,
      selectedRole === "TEACHER" ? facultyCode.trim() : undefined
    );
  };

  const handleGoogleError = () => {
    setError("Google Sign-In failed or was cancelled. Please select your official @cvsu.edu.ph account.");
  };

  const isFacultyCodeMissing =
    authMode === "signup" && selectedRole === "TEACHER" && facultyCode.trim().length === 0;
  
  const localTestAuthEnabled =
    showDevBypass ||
    process.env.NEXT_PUBLIC_ENABLE_LOCAL_TEST_AUTH === "true" ||
    process.env.NODE_ENV !== "production";
    
  const handleLocalTestLogin = async (role: "STUDENT" | "TEACHER") => {
    setIsLoading(true);
    setError("");
    try {
      const authUser =
        role === "TEACHER"
          ? await authenticateLocalTestTeacher()
          : await authenticateLocalTestStudent();
      if (!authUser.token) {
        throw new Error("Missing local test session token.");
      }
      login(authUser, authUser.token);
      router.push(role === "TEACHER" ? "/studio" : "/dashboard");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Local test login failed.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthView
      mode={authMode}
      role={selectedRole}
      onRoleChange={(r) => {
        setSelectedRole(r);
        setError("");
      }}
      onModeChange={(m) => {
        setAuthMode(m);
        setError("");
        setInfoNotice("");
      }}
    >
      {/* Seamless 404 Transition Notice Banner */}
      {infoNotice && (
        <div className="mb-4 p-3 bg-[var(--brand-pine-tint)] border border-[var(--status-success-border)] rounded-lg text-[var(--brand-pine-hover)] text-xs font-medium space-y-1">
          <p className="font-semibold">Account Verified via Google</p>
          <p>{infoNotice}</p>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="mb-4 p-3 bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-lg text-[var(--status-danger-text)] text-xs font-medium flex items-start gap-2">
          <svg className="w-4 h-4 text-[var(--status-danger-text)] shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          <div className="flex-1">
            <p className="font-semibold">Authentication Notice</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {isLoading ? (
        <div className="py-8 flex flex-col items-center justify-center space-y-3">
          <div className="w-8 h-8 border-2 border-[var(--border-default)] border-t-[var(--brand-pine)] rounded-full animate-spin" />
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Verifying institutional credentials...
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Only rendered by /login/developers (showDevBypass) */}
          {localTestAuthEnabled && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleLocalTestLogin("STUDENT")}
                className="min-h-[44px] w-full rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--status-warning-text)] transition-colors duration-150 hover:opacity-90 cursor-pointer"
              >
                Use local student test account
              </button>
              <button
                type="button"
                onClick={() => handleLocalTestLogin("TEACHER")}
                className="min-h-[44px] w-full rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--status-warning-text)] transition-colors duration-150 hover:opacity-90 cursor-pointer"
              >
                Use local faculty test account
              </button>
            </div>
          )}

          {/* Teacher Code Input if Teacher is selected during Signup */}
          {authMode === "signup" && selectedRole === "TEACHER" && (
            <div className="space-y-2 p-3.5 bg-[var(--status-warning-bg)]/60 border border-[var(--status-warning-border)] rounded-lg text-left">
              <div className="flex items-center justify-between">
                <label htmlFor="faculty-code" className="text-xs font-semibold text-[var(--status-warning-text)]">
                  Faculty Verification Code
                </label>
                <span className="text-[10px] font-semibold text-[var(--status-warning-text)] uppercase tracking-wider bg-[var(--status-warning-bg)] px-2 py-0.5 rounded-full">
                  Required
                </span>
              </div>
              <input
                id="faculty-code"
                type="password"
                value={facultyCode}
                onChange={(e) => {
                  setFacultyCode(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Enter department verification code"
                className="min-h-[44px] w-full px-3 py-2 text-xs font-mono bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg focus:outline-none focus:border-[var(--brand-pine)] text-[var(--text-primary)]"
              />
            </div>
          )}

          {/* Google Login Trigger */}
          {cachedCredential && authMode === "signup" ? (
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleCompleteRegistration}
                disabled={isFacultyCodeMissing}
                className="min-h-[44px] w-full py-2.5 px-4 bg-[var(--brand-pine)] hover:bg-[var(--brand-pine-hover)] text-white font-semibold text-sm rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Complete Registration
              </button>
              {isFacultyCodeMissing && (
                <p className="text-center text-xs text-[var(--status-warning-text)] font-medium">
                  Please enter your Faculty Verification Code above to enable registration.
                </p>
              )}
            </div>
          ) : (
            <div>
              {isFacultyCodeMissing && (
                <p className="text-center text-xs text-[var(--status-warning-text)] font-medium mb-2">
                  Please enter your Faculty Verification Code above to enable Google registration.
                </p>
              )}
              <div
                ref={setGoogleContainerEl}
                className={`flex justify-center w-full max-w-full min-w-0 overflow-hidden transition-opacity ${
                  isFacultyCodeMissing ? "pointer-events-none opacity-50 select-none" : ""
                }`}
              >
                <GoogleLogin
                  onSuccess={handleGoogleSuccess}
                  onError={handleGoogleError}
                  hosted_domain="cvsu.edu.ph"
                  theme="outline"
                  size="large"
                  text={authMode === "signup" ? "signup_with" : "continue_with"}
                  shape="rectangular"
                  width={googleBtnWidth}
                  containerProps={{ className: "max-w-full overflow-hidden flex justify-center" }}
                />
              </div>
            </div>
          )}

          {/* Security Policy Reminder */}
          <div className="pt-3 text-center space-y-1 border-t border-[var(--border-default)]">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <svg className="w-3.5 h-3.5 text-[var(--brand-pine)]" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <span>Hosted Domain OAuth 2.0 Enforcement</span>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Personal Gmail accounts (@gmail.com) and unauthorized domains are rejected.
            </p>
          </div>
        </div>
      )}
    </AuthView>
  );
}