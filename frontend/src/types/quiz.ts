export type QuizType =
  | "Multiple Choice"
  | "True or False"
  | "Identification"
  | "Open Ended"
  | "Mixed Assessment";

export type AuthMode = "signin" | "signup";
export type UserRole = "STUDENT" | "TEACHER" | "student" | "teacher";
export type SourceMaterialType = "topic" | "image" | "pdf" | "text";

export interface CvSUUser {
  id: number;
  google_sub?: string;
  email: string;
  name?: string;
  full_name: string;
  avatar_url?: string;
  picture_url?: string;
  role: string;
  token?: string;
}

export interface GoogleAuthPayload {
  credential: string;
  auth_mode: AuthMode;
  requested_role?: "STUDENT" | "TEACHER";
  faculty_code?: string;
}

export interface QuizSection {
  quiz_type: QuizType;
  question_count: number;
}

export interface QuizPublishPayload {
  topic?: string;
  question_count: number;
  quiz_type: QuizType;
  sections?: QuizSection[];
  created_by_email?: string;
  source_type?: "topic" | "file" | "text";
  content_text?: string;
  file_base64?: string;
  file_mime_type?: string;
  file_name?: string;
  course_code?: string;
  class_section?: string;
  classroom_id?: string;
  available_from?: string;
  due_at?: string;
  assigned_student_emails?: string[];
  question_time_limit_seconds?: number | null;
  generation_mode?: "fast" | "complex";
  material_id?: number;
}

export interface Question {
  question: string;
  options: string[];
  answer: string;
  quiz_type?: QuizType;
  section_name?: string;
  explanation?: string;
  grading_rubric?: string | null;
}

export interface StudentQuestion {
  question: string;
  options: string[];
  quiz_type?: QuizType;
  section_name?: string;
}

export interface PublishedQuiz {
  id: string;
  topic: string;
  quiz_type: QuizType;
  question_count: number;
  created_by_email?: string;
  created_at: string | null;
  course_code?: string;
  class_section?: string;
  classroom_id?: string;
  available_from?: string;
  due_at?: string;
  availability_status?: "upcoming" | "available" | "closed";
  assigned_student_emails?: string[];
  assigned_count?: number;
  review_status: "draft" | "published";
  allow_retakes: boolean;
  max_attempts?: number | null;
  question_time_limit_seconds?: number | null;
  attempts_used?: number;
  is_completed?: boolean;
  retake_locked?: boolean;
}

export interface FacultyAssignedAssessment extends PublishedQuiz {
  pending_student_emails: string[];
}

export interface Classroom {
  id: string;
  name: string;
  course_code?: string;
  class_section?: string;
  invite_code: string;
  created_by_email: string;
  is_archived: boolean;
}

export interface ClassroomMember {
  student_email: string;
  joined_at: string;
  assigned_assessments: {
    id: string;
    topic: string;
    completed: boolean;
  }[];
}

export interface QuizDetail {
  id: string;
  topic: string;
  quiz_type: QuizType;
  question_count: number;
  created_by_email?: string;
  created_at?: string | null;
  course_code?: string;
  class_section?: string;
  available_from?: string;
  due_at?: string;
  question_time_limit_seconds?: number | null;
  allow_retakes?: boolean;
  max_attempts?: number | null;
  attempts_used?: number;
  is_completed?: boolean;
  retake_locked?: boolean;
  lock_reason?: string | null;
  questions: StudentQuestion[];
}

export interface GradeSubmission {
  id?: number;
  student_name: string;
  student_email?: string;
  quiz_id: string;
  topic: string;
  score: number;
  total_questions: number;
  percentage: number;
  raw_score: number;
  adjusted_score: number | null;
  final_score: number;
  tab_switch_events?: string[];
  integrity_penalty_points?: number;
  is_verified: boolean;
  faculty_remarks: string | null;
  reviewed_at: string | null;
  reviewed_by: number | null;
  answers: AnswerDetailWithOverride[];
  created_at?: string;
}

export interface AnswerDetailWithOverride {
  question: string;
  user_answer: string;
  correct_answer: string;
  is_correct: boolean;
  is_overridden: boolean;
  awarded_points: number;
  ai_feedback?: string;
}

export interface AnswerDetail {
  question: string;
  user_answer: string;
  correct_answer: string;
  is_correct: boolean;
  ai_feedback?: string;
}

export interface GradeResult {
  is_correct: boolean;
  score?: number;
  feedback: string;
}
