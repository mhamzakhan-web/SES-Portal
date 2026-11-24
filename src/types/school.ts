export type UserRole = 'admin' | 'teacher' | 'parent';

export type AcademicWing = 'Junior Wing (OUP)' | 'Senior Wing (FBISE)';

export type GradingScaleType = 'fbise_letter' | 'oup_mastery' | 'percentage';

export interface GradeThreshold {
  label: string;
  minScore: number;
  gpaValue: number;
  descriptor: string;
}

export interface GradingScale {
  type: GradingScaleType;
  thresholds: GradeThreshold[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  wing?: string;
  linkedStudentIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolClass {
  id: string;
  adminUid: string;
  teacherUid: string;
  teacherName: string;
  name: string;
  code: string;
  wing: AcademicWing;
  stream?: string;
  gradeLevel: string;
  room?: string;
  schedule?: string;
  gradingScale: GradingScale;
  subjects?: string[];
  parentEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  adminUid: string;
  fullName: string;
  studentCode: string;
  wing: AcademicWing;
  gradeLevel: string;
  stream?: string;
  parentName: string;
  parentEmail: string;
  classId?: string;
  classIds: string[];
  teacherUids: string[];
  status: 'active' | 'probation' | 'graduated';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AssignmentCategory = 'Exam' | 'Quiz' | 'Lab / Practical' | 'Homework' | 'Classwork';

export interface Assignment {
  id: string;
  adminUid: string;
  teacherUid: string;
  classId: string;
  subject?: string;
  title: string;
  category: AssignmentCategory;
  maxPoints: number;
  weight: number;
  dueDate: string;
  examTime?: string;
  venue?: string;
  syllabus?: string;
  parentEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GradeRecord {
  id: string;
  adminUid: string;
  teacherUid: string;
  classId: string;
  studentId: string;
  assignmentId: string;
  parentEmail: string;
  score: number;
  feedback?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';

export interface AttendanceRecord {
  id: string;
  adminUid: string;
  teacherUid: string;
  classId: string;
  studentId: string;
  parentEmail: string;
  date: string;
  status: AttendanceStatus;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Message {
  id: string;
  adminUid: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  recipientEmail: string;
  studentId: string;
  studentName?: string;
  subject: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Announcement {
  id: string;
  adminUid: string;
  authorUid: string;
  authorName: string;
  wing: 'All Campus' | AcademicWing;
  title: string;
  body: string;
  priority: 'normal' | 'important';
  audienceEmails?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NoteCategory = 'Pastoral' | 'Medical' | 'Counseling' | 'Disciplinary';

export interface EncryptedNote {
  id: string;
  adminUid: string;
  authorUid: string;
  studentId: string;
  studentName?: string;
  category: NoteCategory;
  ciphertext: string;
  iv: string;
  salt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CloudBackup {
  id: string;
  adminUid: string;
  createdByName: string;
  trigger: 'manual' | 'automated';
  recordCount: number;
  checksum: string;
  summary?: string;
  snapshotData: Record<string, unknown>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolDataset {
  classes: SchoolClass[];
  students: Student[];
  assignments: Assignment[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
  messages: Message[];
  announcements: Announcement[];
  encryptedNotes: EncryptedNote[];
  backups: CloudBackup[];
}
