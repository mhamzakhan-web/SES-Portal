import type {
  Assignment,
  GradeRecord,
  GradingScale,
  GradingScaleType,
  GradeThreshold,
  SchoolClass,
  Student,
} from '../types/school';

export const GRADING_PRESETS: Record<GradingScaleType, { label: string; description: string; scale: GradingScale }> = {
  fbise_letter: {
    label: 'FBISE SSC / HSSC Letter & GPA',
    description: 'Federal Board Islamabad standard percentages mapped to letter grades and 4.0 GPA.',
    scale: {
      type: 'fbise_letter',
      thresholds: [
        { label: 'A+', minScore: 80, gpaValue: 4.0, descriptor: 'Exceptional' },
        { label: 'A', minScore: 70, gpaValue: 3.7, descriptor: 'Excellent' },
        { label: 'B', minScore: 60, gpaValue: 3.0, descriptor: 'Very Good' },
        { label: 'C', minScore: 50, gpaValue: 2.3, descriptor: 'Good' },
        { label: 'D', minScore: 40, gpaValue: 1.5, descriptor: 'Satisfactory' },
        { label: 'E', minScore: 33, gpaValue: 1.0, descriptor: 'Pass' },
        { label: 'F', minScore: 0, gpaValue: 0.0, descriptor: 'Needs Support' },
      ],
    },
  },
  oup_mastery: {
    label: 'Oxford Junior Mastery (1–4)',
    description: 'Standards-based mastery rubric for SES Junior Wing Montessori & Primary classes.',
    scale: {
      type: 'oup_mastery',
      thresholds: [
        { label: '4 · Exceeding', minScore: 85, gpaValue: 4.0, descriptor: 'Exceeds OUP Standard' },
        { label: '3 · Proficient', minScore: 70, gpaValue: 3.3, descriptor: 'Meets OUP Standard' },
        { label: '2 · Developing', minScore: 50, gpaValue: 2.2, descriptor: 'Approaching Standard' },
        { label: '1 · Emerging', minScore: 0, gpaValue: 1.0, descriptor: 'Foundational Support' },
      ],
    },
  },
  percentage: {
    label: 'Percentage & Distinction Tiers',
    description: 'Weighted percentage scale with Distinction, Merit, and Pass standing.',
    scale: {
      type: 'percentage',
      thresholds: [
        { label: 'Distinction', minScore: 85, gpaValue: 4.0, descriptor: 'Honors Standing' },
        { label: 'Merit', minScore: 70, gpaValue: 3.4, descriptor: 'Merit Standing' },
        { label: 'Pass', minScore: 50, gpaValue: 2.5, descriptor: 'Passing Standing' },
        { label: 'Review', minScore: 0, gpaValue: 0.5, descriptor: 'Academic Review' },
      ],
    },
  },
};

export function evaluateThreshold(percentage: number, scale: GradingScale): GradeThreshold {
  const sorted = [...scale.thresholds].sort((a, b) => b.minScore - a.minScore);
  for (const t of sorted) {
    if (percentage >= t.minScore) {
      return t;
    }
  }
  return sorted[sorted.length - 1] ?? { label: 'N/A', minScore: 0, gpaValue: 0, descriptor: 'Unrated' };
}

export function getStudentPrimaryClassId(student: Pick<Student, 'classId' | 'classIds'>): string {
  return student.classId || student.classIds[0] || '';
}

export function getClassSubjects(cls: Pick<SchoolClass, 'id' | 'subjects'>, assignments?: Assignment[]): string[] {
  const declared = (cls.subjects ?? []).map((s) => s.trim()).filter(Boolean);
  const fromAssignments = (assignments ?? [])
    .filter((a) => a.classId === cls.id && a.subject?.trim())
    .map((a) => a.subject!.trim());
  const merged = Array.from(new Set([...declared, ...fromAssignments]));
  return merged.length > 0 ? merged : ['General'];
}

export function computeStudentClassAverage(
  studentId: string,
  classId: string,
  assignments: Assignment[],
  grades: GradeRecord[],
  subject?: string
): { percentage: number | null; gradedCount: number; totalAssignments: number } {
  const classAssignments = assignments.filter(
    (a) => a.classId === classId && (!subject || (a.subject || 'General') === subject)
  );
  if (classAssignments.length === 0) {
    return { percentage: null, gradedCount: 0, totalAssignments: 0 };
  }

  let weightedEarned = 0;
  let totalWeight = 0;
  let gradedCount = 0;

  for (const assignment of classAssignments) {
    const record = grades.find((g) => g.studentId === studentId && g.assignmentId === assignment.id);
    if (record && assignment.maxPoints > 0) {
      const pct = Math.min(100, Math.max(0, (record.score / assignment.maxPoints) * 100));
      const weight = assignment.weight > 0 ? assignment.weight : 1;
      weightedEarned += pct * weight;
      totalWeight += weight;
      gradedCount += 1;
    }
  }

  if (totalWeight === 0) {
    return { percentage: null, gradedCount: 0, totalAssignments: classAssignments.length };
  }

  return {
    percentage: Math.round((weightedEarned / totalWeight) * 10) / 10,
    gradedCount,
    totalAssignments: classAssignments.length,
  };
}

export function computeStudentSubjectBreakdown(
  studentId: string,
  cls: SchoolClass,
  assignments: Assignment[],
  grades: GradeRecord[]
) {
  const subjects = getClassSubjects(cls, assignments);
  return subjects.map((subject) => {
    const avg = computeStudentClassAverage(studentId, cls.id, assignments, grades, subject);
    const gradeEval = avg.percentage !== null ? evaluateThreshold(avg.percentage, cls.gradingScale) : null;
    const subjectAssignments = assignments
      .filter((a) => a.classId === cls.id && (a.subject || 'General') === subject)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((asg) => ({
        asg,
        rec: grades.find((g) => g.studentId === studentId && g.assignmentId === asg.id),
      }));
    return { subject, avg, gradeEval, assignments: subjectAssignments };
  });
}

export function formatScorePercentage(score: number, maxPoints: number): number {
  if (maxPoints <= 0) return 0;
  return Math.round((score / maxPoints) * 1000) / 10;
}
