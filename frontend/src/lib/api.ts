import {
  Question,
  PublishedQuiz,
  QuizDetail,
  GradeSubmission,
  GradeResult,
  AnswerDetail,
  CvSUUser,
  GoogleAuthPayload,
  QuizPublishPayload,
  FacultyAssignedAssessment,
  Classroom,
  ClassroomMember,
} from "@/types/quiz";

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

// Helper to attach JWT token
export async function fetchWithAuth<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("cvsu_token") : null;
  const headers = new Headers(options.headers || {});
  
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, { cache: "no-store", ...options, headers });
  
  if (!response.ok) {
    // Clear stored auth on 401 so stale tokens don't linger.
    if (response.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("cvsu_token");
      localStorage.removeItem("cvsu_user");
    }
    let errorDetail = "An error occurred";
    try {
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const errorData = await response.json();
        errorDetail = errorData.detail || errorDetail;
      } else {
        const text = await response.text();
        errorDetail = text || response.statusText || errorDetail;
      }
    } catch {
      errorDetail = response.statusText || errorDetail;
    }
    throw new ApiError(errorDetail, response.status);
  }
  
  // Handle empty/non-JSON responses safely (e.g. 204 No Content).
  if (response.status === 204) {
    return null as T;
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    const text = await response.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as T;
    }
  }
  return response.json() as Promise<T>;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function authenticateCvSUGoogle(
  payload: GoogleAuthPayload
): Promise<CvSUUser> {
  const response = await fetch(`${API_URL}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      credential: payload.credential,
      auth_mode: payload.auth_mode,
      requested_role: payload.requested_role || "STUDENT",
      faculty_code: payload.faculty_code || null,
    }),
  });

  if (!response.ok) {
    let errorDetail = "Authentication failed. Access restricted to verified @cvsu.edu.ph Google accounts.";
    try {
      const err = await response.json();
      errorDetail = err.detail || errorDetail;
    } catch {
      // non-JSON response fallback
    }
    throw new ApiError(errorDetail, response.status);
  }

  return response.json();
}

export const verifyGoogleToken = authenticateCvSUGoogle;

export async function authenticateLocalTestStudent(): Promise<CvSUUser> {
  const response = await fetch(`${API_URL}/auth/dev/student`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  if (!response.ok) {
    throw new ApiError("Local student test authentication is disabled.", response.status);
  }

  return response.json();
}

export async function authenticateLocalTestTeacher(): Promise<CvSUUser> {
  const response = await fetch(`${API_URL}/auth/dev/teacher`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  if (!response.ok) {
    throw new ApiError("Local teacher test authentication is disabled.", response.status);
  }

  return response.json();
}

export async function fetchCurrentUser(): Promise<CvSUUser> {
  return fetchWithAuth(`${API_URL}/api/auth/me`);
}

export type PublishQuizResponse = {
  quiz: {
    id: string;
    topic: string;
    quiz_type: string;
    question_count: number;
    review_status: "draft" | "published";
    question_time_limit_seconds?: number | null;
    questions: Question[];
  };
  fallback_notice?: string | null;
  served_from_cache?: boolean;
};

export type PublishQuizStreamCallbacks = {
  onStatus?: (message: string) => void;
  onQuestion?: (question: Question, section?: string) => void;
  signal?: AbortSignal;
};

export async function publishQuiz(
  payload: QuizPublishPayload
): Promise<PublishQuizResponse> {
  return fetchWithAuth(`${API_URL}/publish-quiz`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function publishQuizStream(
  payload: QuizPublishPayload,
  callbacks: PublishQuizStreamCallbacks = {}
): Promise<PublishQuizResponse> {
  const token = typeof window !== "undefined" ? localStorage.getItem("cvsu_token") : null;
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}/publish-quiz-stream`, {
    method: "POST",
    cache: "no-store",
    headers,
    body: JSON.stringify(payload),
    signal: callbacks.signal,
  });

  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("cvsu_token");
      localStorage.removeItem("cvsu_user");
    }
    let errorDetail = "Failed to start assessment stream";
    try {
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const errorData = await response.json();
        errorDetail = errorData.detail || errorDetail;
      } else {
        const text = await response.text();
        errorDetail = text || response.statusText || errorDetail;
      }
    } catch {
      errorDetail = response.statusText || errorDetail;
    }
    throw new ApiError(errorDetail, response.status);
  }

  if (!response.body) {
    throw new Error("Streaming response body is unavailable.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalResult: PublishQuizResponse | null = null;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;
    const evt = JSON.parse(line) as
      | { event: "status"; message?: string }
      | { event: "question"; section?: string; data: Question }
      | {
          event: "done";
          quiz_id?: string;
          quiz: PublishQuizResponse["quiz"];
          fallback_notice?: string | null;
          served_from_cache?: boolean;
        }
      | { event: "error"; detail?: string };

    if (evt.event === "status" && evt.message) {
      callbacks.onStatus?.(evt.message);
    } else if (evt.event === "question" && evt.data) {
      callbacks.onQuestion?.(evt.data, evt.section);
    } else if (evt.event === "done" && evt.quiz) {
      finalResult = {
        quiz: evt.quiz,
        fallback_notice: evt.fallback_notice,
        served_from_cache: evt.served_from_cache,
      };
    } else if (evt.event === "error") {
      throw new ApiError(evt.detail || "Assessment generation failed.", 502);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        processLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      processLine(buffer);
    }
  } finally {
    reader.releaseLock();
  }

  if (!finalResult) {
    throw new Error("Assessment stream ended before saving draft.");
  }
  return finalResult;
}

export async function publishAssessment(
  quizId: string
): Promise<{ message: string; quiz_id: string }> {
  return fetchWithAuth(`${API_URL}/quizzes/${quizId}/publish`, { method: "POST" });
}

export async function fetchQuizzes(): Promise<PublishedQuiz[]> {
  const data = await fetchWithAuth<{ quizzes: PublishedQuiz[] }>(`${API_URL}/quizzes`);
  return data.quizzes;
}

export async function fetchClassrooms(): Promise<Classroom[]> {
  return fetchWithAuth(`${API_URL}/classrooms`);
}

export async function createClassroom(payload: {
  name: string;
  course_code?: string;
  class_section?: string;
}): Promise<Classroom> {
  return fetchWithAuth(`${API_URL}/classrooms`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function joinClassroom(inviteCode: string): Promise<Classroom> {
  return fetchWithAuth(`${API_URL}/classrooms/join`, {
    method: "POST",
    body: JSON.stringify({ invite_code: inviteCode }),
  });
}

export async function deleteClassroom(
  classroomId: string
): Promise<{ message: string; classroom_id: string; detached_quizzes: number }> {
  return fetchWithAuth(`${API_URL}/classrooms/${classroomId}`, {
    method: "DELETE",
  });
}

export async function moveQuizToClassroom(
  quizId: string,
  classroomId: string | null
): Promise<{ message: string; quiz_id: string; classroom_id: string | null }> {
  return fetchWithAuth(`${API_URL}/quizzes/${quizId}/classroom`, {
    method: "PATCH",
    body: JSON.stringify({ classroom_id: classroomId }),
  });
}

export async function fetchClassroomMembers(classroomId: string): Promise<{
  classroom: Classroom;
  members: ClassroomMember[];
}> {
  return fetchWithAuth(`${API_URL}/classrooms/${classroomId}/members`);
}

export async function fetchFacultyAssignedAssessments(): Promise<FacultyAssignedAssessment[]> {
  const data = await fetchWithAuth<{ quizzes: FacultyAssignedAssessment[] }>(`${API_URL}/faculty-assigned-assessments`);
  return data.quizzes;
}

export async function fetchQuizDetail(quizId: string): Promise<QuizDetail> {
  return fetchWithAuth(`${API_URL}/quizzes/${quizId}`);
}

export async function fetchQuizAnswers(
  quizId: string
): Promise<{ quiz_id: string; topic: string; quiz_type: string; questions: Question[] }> {
  return fetchWithAuth(`${API_URL}/quizzes/${quizId}/answers`);
}

export async function fetchQuizAttempts(quizId: string): Promise<{
  attempts: {
    attempt_id: number;
    student_email: string;
    student_name: string;
    raw_score: number;
    ai_score?: number;
    adjusted_score: number | null;
    final_score: number;
    total_items: number;
    is_verified: boolean;
    grading_status?: string;
    faculty_remarks: string | null;
    reviewed_at: string | null;
    reviewed_by: number | null;
    answers: {
      question: string;
      user_answer: string;
      correct_answer: string;
      is_correct: boolean;
      is_overridden: boolean;
      awarded_points: number;
    }[];
  }[];
}> {
  return fetchWithAuth(`${API_URL}/faculty/quizzes/${quizId}/attempts`);
}

export async function gradeFacultyAttempt(
  attemptId: number,
  answerOverrides: { answer_index: number; is_overridden: boolean; awarded_points: number }[],
  adjustedScore?: number | null,
  facultyRemarks?: string | null,
  isVerified: boolean = true
): Promise<{ message: string; attempt_id: number; raw_score: number; adjusted_score: number | null; final_score: number; is_verified: boolean; faculty_remarks: string | null; reviewed_at: string | null }> {
  const params = new URLSearchParams();
  if (adjustedScore !== undefined && adjustedScore !== null) params.set("adjusted_score", String(adjustedScore));
  if (facultyRemarks !== undefined && facultyRemarks !== null) params.set("faculty_remarks", facultyRemarks);
  params.set("is_verified", String(isVerified));
  return fetchWithAuth(`${API_URL}/faculty/attempts/${attemptId}/grade?${params.toString()}`, {
    method: "PATCH",
    body: JSON.stringify(answerOverrides),
  });
}

export async function updateQuiz(
  quizId: string,
  payload: {
    topic: string;
    questions: Question[];
    available_from?: string | null;
    due_at?: string | null;
    allow_retakes?: boolean;
    max_attempts?: number;
    question_time_limit_seconds?: number | null;
  }
): Promise<{ message: string; quiz_id: string; allow_retakes?: boolean; max_attempts?: number; question_time_limit_seconds?: number | null }> {
  return fetchWithAuth(`${API_URL}/quizzes/${quizId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteQuiz(quizId: string): Promise<void> {
  return fetchWithAuth(`${API_URL}/quizzes/${quizId}`, {
    method: "DELETE",
  });
}

export async function assignStudentToQuiz(
  quizId: string,
  studentEmail: string
): Promise<{ message: string; already_assigned: boolean }> {
  return fetchWithAuth(`${API_URL}/quizzes/${quizId}/assign`, {
    method: "POST",
    body: JSON.stringify({ student_email: studentEmail }),
  });
}

export async function gradeAnswer(
  question: string,
  correctAnswer: string,
  userAnswer: string,
  quizType: string
): Promise<GradeResult> {
  return fetchWithAuth(`${API_URL}/grade-answer`, {
    method: "POST",
    body: JSON.stringify({
      question,
      correct_answer: correctAnswer,
      user_answer: userAnswer,
      quiz_type: quizType,
    }),
  });
}

export async function submitQuiz(
  quizId: string,
  topic: string,
  totalQuestions: number,
  answers: { question: string; user_answer: string }[] | AnswerDetail[],
  attemptId?: number | null
): Promise<{
  message: string;
  status: string;
  score: number;
  total_questions: number;
  percentage: number;
  answers: AnswerDetail[];
  submission: GradeSubmission;
}> {
  return fetchWithAuth(`${API_URL}/submit-quiz`, {
    method: "POST",
    body: JSON.stringify({
      quiz_id: quizId,
      topic,
      total_questions: totalQuestions,
      answers,
      ...(attemptId !== undefined && attemptId !== null ? { attempt_id: attemptId } : {}),
    }),
  });
}

export async function fetchGrades(): Promise<GradeSubmission[]> {
  const data = await fetchWithAuth<{ submissions: GradeSubmission[] }>(`${API_URL}/grades`);
  return data.submissions;
}

export interface StudentProgress {
  summary: {
    assessments_completed: number;
    topics_started: number;
    average_percentage: number;
    study_streak_days: number;
  };
  srs: {
    total_items: number;
    due_reviews: number;
    reviewed_items: number;
    mastered_items: number;
    retention_percentage: number;
  };
  topics: {
    topic: string;
    attempts: number;
    average_percentage: number;
    best_percentage: number;
    last_percentage: number;
    last_completed_at: string | null;
    mastery: "Mastered" | "Developing" | "Needs review";
  }[];
  recommendations: { topic: string; reason: string }[];
}

export async function fetchStudentProgress(): Promise<StudentProgress> {
  return fetchWithAuth(`${API_URL}/progress`);
}

export interface ChatMessagePayload {
  role: "user" | "model" | "assistant";
  content: string;
}

export async function sendChatMessage(
  messages: { role: string; content: string }[],
  userName?: string,
  userRole?: string,
  contextTopic?: string,
  signal?: AbortSignal
): Promise<string> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 35_000);
  const abortRequest = () => controller.abort();
  signal?.addEventListener("abort", abortRequest, { once: true });

  try {
    const data = await fetchWithAuth(`${API_URL}/chat`, {
      method: "POST",
      body: JSON.stringify({
        messages,
        user_name: userName || "Student",
        user_role: userRole || "student",
        context_topic: contextTopic,
      }),
      signal: controller.signal,
    });

    return (data as { reply: string }).reply;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("The AI service took too long to respond. Please try again.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abortRequest);
  }
}

export interface PreparedMaterial {
  id: number;
  filename: string;
  created_by_email: string;
  file_hash: string;
  content_hash: string;
  extracted_text: string;
  pregenerated_questions_json?: unknown[] | null;
  status: string;
  error_message?: string | null;
  created_at: string;
}

export async function prepareMaterial(payload: {
  filename: string;
  file_base64: string;
  file_mime_type?: string;
}): Promise<PreparedMaterial> {
  return fetchWithAuth(`${API_URL}/materials/prepare`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchMaterials(): Promise<PreparedMaterial[]> {
  const data = await fetchWithAuth<{ materials?: PreparedMaterial[] }>(`${API_URL}/materials`);
  return data.materials ?? [];
}

export async function retryMaterial(materialId: number): Promise<PreparedMaterial> {
  return fetchWithAuth(`${API_URL}/materials/${materialId}/retry`, {
    method: "POST",
  });
}

export async function deleteMaterial(materialId: number): Promise<{ message: string; material_id: number }> {
  return fetchWithAuth(`${API_URL}/materials/${materialId}`, {
    method: "DELETE",
  });
}
