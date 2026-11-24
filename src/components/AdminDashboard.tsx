import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CalendarClock,
  ClipboardList,
  Download,
  FileText,
  FileUp,
  Layers,
  Megaphone,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AcademicWing,
  Assignment,
  AssignmentCategory,
  GradingScaleType,
  SchoolClass,
  SchoolDataset,
  Student,
} from '../types/school';
import {
  computeStudentClassAverage,
  evaluateThreshold,
  getClassSubjects,
  getStudentPrimaryClassId,
  GRADING_PRESETS,
} from '../utils/grading';
import { generateAdminPdfReport, type AdminPdfReportType } from '../utils/pdfReports';
import { SesCrest } from './SesCrest';

interface AdminDashboardProps {
  dataset: SchoolDataset;
  onAddStudent: (student: Omit<Student, 'adminUid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onAddStudentsBulk: (
    students: Array<Omit<Student, 'adminUid' | 'createdAt' | 'updatedAt'>>,
    classId: string
  ) => Promise<void>;
  onAddClass: (cls: Omit<SchoolClass, 'adminUid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateClassSubjects: (classId: string, subjects: string[]) => Promise<void>;
  onCreateExam: (exam: Omit<Assignment, 'adminUid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateExam: (
    assignmentId: string,
    updates: Partial<
      Pick<
        Assignment,
        'classId' | 'subject' | 'title' | 'category' | 'maxPoints' | 'weight' | 'dueDate' | 'examTime' | 'venue' | 'syllabus'
      >
    >
  ) => Promise<void>;
  onDeleteExam: (assignmentId: string) => Promise<void>;
  onResetSampleData: () => Promise<void>;
}

function getScheduleTiming(dueDate: string, todayIso: string): { label: string; isPast: boolean; isToday: boolean; isSoon: boolean } {
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const [dy, dm, dd] = dueDate.split('-').map(Number);
  if (!dy || !dm || !dd) return { label: dueDate, isPast: false, isToday: false, isSoon: false };
  const diffDays = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86400000);
  if (diffDays < 0) return { label: `Completed · ${Math.abs(diffDays)}d ago`, isPast: true, isToday: false, isSoon: false };
  if (diffDays === 0) return { label: 'Today', isPast: false, isToday: true, isSoon: true };
  if (diffDays === 1) return { label: 'Tomorrow', isPast: false, isToday: false, isSoon: true };
  return { label: `In ${diffDays} days`, isPast: false, isToday: false, isSoon: diffDays <= 7 };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  dataset,
  onAddStudent,
  onAddStudentsBulk,
  onAddClass,
  onUpdateClassSubjects,
  onCreateExam,
  onUpdateExam,
  onDeleteExam,
  onResetSampleData,
}) => {
  const [wingFilter, setWingFilter] = useState<'All' | AcademicWing>('All');
  const [classFilter, setClassFilter] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showClassModal, setShowClassModal] = useState(false);
  const [showSubjectsModal, setShowSubjectsModal] = useState(false);
  const [showExamModal, setShowExamModal] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [confirmDeleteExamId, setConfirmDeleteExamId] = useState<string | null>(null);
  const [examScopeFilter, setExamScopeFilter] = useState<'upcoming' | 'all'>('upcoming');
  const [confirmResetSeed, setConfirmResetSeed] = useState(false);
  const [resettingSeed, setResettingSeed] = useState(false);

  // Official PDF Export Modal state
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [pdfReportType, setPdfReportType] = useState<AdminPdfReportType>('roster');
  const [pdfClassScope, setPdfClassScope] = useState<string>('All');
  const [pdfIncludeGuardian, setPdfIncludeGuardian] = useState(true);
  const [pdfIncludeSubjects, setPdfIncludeSubjects] = useState(true);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  // Single Enroll Student form state (class-wise)
  const [stuClassId, setStuClassId] = useState('');
  const [stuName, setStuName] = useState('');
  const [stuCode, setStuCode] = useState('');
  const [stuParentName, setStuParentName] = useState('');
  const [stuParentEmail, setStuParentEmail] = useState('');
  const [stuSaving, setStuSaving] = useState(false);

  // Bulk Import Students state
  const [bulkClassId, setBulkClassId] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  // Add Class form state
  const [clsName, setClsName] = useState('');
  const [clsCode, setClsCode] = useState('');
  const [clsWing, setClsWing] = useState<AcademicWing>('Junior Wing (OUP)');
  const [clsGrade, setClsGrade] = useState('Grade 4');
  const [clsStream, setClsStream] = useState('Oxford Primary');
  const [clsTeacher, setClsTeacher] = useState('');
  const [clsRoom, setClsRoom] = useState('');
  const [clsSchedule, setClsSchedule] = useState('Mon–Fri · 08:00 AM – 01:30 PM');
  const [clsScaleType, setClsScaleType] = useState<GradingScaleType>('oup_mastery');
  const [clsSubjectsText, setClsSubjectsText] = useState(
    'English, Mathematics, General Science, Urdu, Islamiat'
  );

  // Manage Class Subjects modal state
  const [subjClassId, setSubjClassId] = useState('');
  const [subjListText, setSubjListText] = useState('');
  const [subjSaving, setSubjSaving] = useState(false);

  // Exam Schedule form state
  const [examClassId, setExamClassId] = useState('');
  const [examSubject, setExamSubject] = useState('');
  const [examTitle, setExamTitle] = useState('');
  const [examCategory, setExamCategory] = useState<AssignmentCategory>('Exam');
  const [examDueDate, setExamDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 4);
    return d.toISOString().slice(0, 10);
  });
  const [examTime, setExamTime] = useState('09:00 AM – 11:30 AM');
  const [examVenue, setExamVenue] = useState('');
  const [examMaxPoints, setExamMaxPoints] = useState('100');
  const [examWeight, setExamWeight] = useState('40');
  const [examSyllabus, setExamSyllabus] = useState('');
  const [examSaving, setExamSaving] = useState(false);

  const classMap = useMemo(
    () => new Map(dataset.classes.map((c) => [c.id, c])),
    [dataset.classes]
  );

  const visibleClasses = useMemo(
    () => dataset.classes.filter((c) => wingFilter === 'All' || c.wing === wingFilter),
    [dataset.classes, wingFilter]
  );

  const effectiveClassFilter = useMemo(() => {
    if (classFilter === 'All') return 'All';
    return visibleClasses.some((c) => c.id === classFilter) ? classFilter : 'All';
  }, [classFilter, visibleClasses]);

  const filteredStudents = useMemo(() => {
    return dataset.students.filter((s) => {
      const primaryCid = getStudentPrimaryClassId(s);
      const matchesWing = wingFilter === 'All' || s.wing === wingFilter;
      const matchesClass = effectiveClassFilter === 'All' || primaryCid === effectiveClassFilter;
      const q = searchTerm.toLowerCase().trim();
      const clsNameStr = classMap.get(primaryCid)?.name ?? '';
      const matchesSearch =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.gradeLevel.toLowerCase().includes(q) ||
        clsNameStr.toLowerCase().includes(q) ||
        (s.stream ?? '').toLowerCase().includes(q);
      return matchesWing && matchesClass && matchesSearch;
    });
  }, [dataset.students, wingFilter, effectiveClassFilter, searchTerm, classMap]);

  const studentStats = useMemo(() => {
    return filteredStudents.map((student) => {
      const attRecords = dataset.attendance.filter((a) => a.studentId === student.id);
      const presentEquivalent = attRecords.filter(
        (a) => a.status === 'present' || a.status === 'late' || a.status === 'excused'
      ).length;
      const attendanceRate =
        attRecords.length > 0 ? Math.round((presentEquivalent / attRecords.length) * 100) : 100;

      const primaryCid = getStudentPrimaryClassId(student);
      const cls = classMap.get(primaryCid);
      const avg = primaryCid
        ? computeStudentClassAverage(student.id, primaryCid, dataset.assignments, dataset.grades)
        : { percentage: null, gradedCount: 0, totalAssignments: 0 };

      const avgPct = avg.percentage;
      const gpa =
        avgPct !== null && cls ? Math.round(evaluateThreshold(avgPct, cls.gradingScale).gpaValue * 100) / 100 : null;

      return {
        student,
        cls,
        attendanceRate,
        totalAttendanceMarks: attRecords.length,
        avgPct,
        gpa,
      };
    });
  }, [filteredStudents, dataset.attendance, dataset.assignments, dataset.grades, classMap]);

  const kpis = useMemo(() => {
    const totalStudents = filteredStudents.length;
    const avgAttendance =
      studentStats.length > 0
        ? Math.round(
            (studentStats.reduce((acc, s) => acc + s.attendanceRate, 0) / studentStats.length) * 10
          ) / 10
        : 100;
    const validScores = studentStats.filter((s) => s.avgPct !== null).map((s) => s.avgPct as number);
    const campusAvg =
      validScores.length > 0
        ? Math.round((validScores.reduce((acc, v) => acc + v, 0) / validScores.length) * 10) / 10
        : 0;
    const watchlistCount = studentStats.filter((s) => s.attendanceRate < 90 || (s.avgPct !== null && s.avgPct < 60)).length;

    return { totalStudents, avgAttendance, campusAvg, watchlistCount };
  }, [filteredStudents.length, studentStats]);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const dailyDigest = useMemo(() => {
    const activeClasses = visibleClasses.filter(
      (c) => effectiveClassFilter === 'All' || c.id === effectiveClassFilter
    );
    const activeClassIds = new Set(activeClasses.map((c) => c.id));
    const activeStudentIds = new Set(filteredStudents.map((s) => s.id));

    // Today's once-daily homeroom attendance summary
    const todayAttendance = dataset.attendance.filter(
      (a) => a.date === todayIso && activeClassIds.has(a.classId) && activeStudentIds.has(a.studentId)
    );
    const expectedTodayMarks = filteredStudents.filter((s) =>
      activeClassIds.has(getStudentPrimaryClassId(s))
    ).length;
    const presentCount = todayAttendance.filter((a) => a.status === 'present').length;
    const lateCount = todayAttendance.filter((a) => a.status === 'late').length;
    const absentCount = todayAttendance.filter((a) => a.status === 'absent').length;
    const excusedCount = todayAttendance.filter((a) => a.status === 'excused').length;

    // Pending subject grade entries across active class assignments
    const activeAssignments = dataset.assignments.filter((a) => activeClassIds.has(a.classId));
    let totalExpectedGrades = 0;
    let filledGrades = 0;
    let dueTodayAssignments = 0;

    for (const asg of activeAssignments) {
      if (asg.dueDate === todayIso) dueTodayAssignments += 1;
      const enrolledInClass = filteredStudents.filter(
        (s) => getStudentPrimaryClassId(s) === asg.classId
      );
      totalExpectedGrades += enrolledInClass.length;
      for (const stu of enrolledInClass) {
        const hasGrade = dataset.grades.some(
          (g) => g.assignmentId === asg.id && g.studentId === stu.id
        );
        if (hasGrade) filledGrades += 1;
      }
    }
    const pendingGrades = Math.max(0, totalExpectedGrades - filledGrades);

    // Active announcements matching selected wing
    const activeAnnouncements = dataset.announcements.filter(
      (ann) => wingFilter === 'All' || ann.wing === 'All Campus' || ann.wing === wingFilter
    );
    const importantAnnouncements = activeAnnouncements.filter((a) => a.priority === 'important').length;
    const latestAnnouncement = activeAnnouncements[0] ?? null;

    return {
      todayAttendanceCount: todayAttendance.length,
      expectedTodayMarks,
      presentCount,
      lateCount,
      absentCount,
      excusedCount,
      pendingGrades,
      totalExpectedGrades,
      dueTodayAssignments,
      activeAnnouncementCount: activeAnnouncements.length,
      importantAnnouncements,
      latestAnnouncement,
    };
  }, [dataset, visibleClasses, effectiveClassFilter, wingFilter, filteredStudents, todayIso]);

  const attendanceTrendData = useMemo(() => {
    const dates = Array.from(new Set(dataset.attendance.map((a) => a.date))).sort().slice(-7);
    return dates.map((date) => {
      const dayRecords = dataset.attendance.filter((a) => a.date === date);
      const juniorIds = new Set(
        dataset.classes.filter((c) => c.wing === 'Junior Wing (OUP)').map((c) => c.id)
      );
      const seniorIds = new Set(
        dataset.classes.filter((c) => c.wing === 'Senior Wing (FBISE)').map((c) => c.id)
      );

      const calcRate = (recs: typeof dayRecords) => {
        if (recs.length === 0) return 100;
        const ok = recs.filter((r) => r.status === 'present' || r.status === 'late' || r.status === 'excused').length;
        return Math.round((ok / recs.length) * 100);
      };

      return {
        date: date.slice(5),
        Junior: calcRate(dayRecords.filter((r) => juniorIds.has(r.classId))),
        Senior: calcRate(dayRecords.filter((r) => seniorIds.has(r.classId))),
      };
    });
  }, [dataset.attendance, dataset.classes]);

  const classPerformanceData = useMemo(() => {
    return visibleClasses.map((cls) => {
      const enrolled = dataset.students.filter((s) => getStudentPrimaryClassId(s) === cls.id);
      const scores: number[] = [];
      for (const s of enrolled) {
        const avg = computeStudentClassAverage(s.id, cls.id, dataset.assignments, dataset.grades);
        if (avg.percentage !== null) scores.push(avg.percentage);
      }
      const average =
        scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
      return {
        code: cls.code,
        average,
        enrolledCount: enrolled.length,
      };
    });
  }, [visibleClasses, dataset.students, dataset.assignments, dataset.grades]);

  const examScheduleRows = useMemo(() => {
    return dataset.assignments
      .map((asg) => ({
        asg,
        cls: classMap.get(asg.classId),
        timing: getScheduleTiming(asg.dueDate, todayIso),
      }))
      .filter((row) => {
        if (!row.cls) return false;
        const matchesWing = wingFilter === 'All' || row.cls.wing === wingFilter;
        const matchesClass = effectiveClassFilter === 'All' || row.cls.id === effectiveClassFilter;
        const matchesScope = examScopeFilter === 'all' || !row.timing.isPast;
        return matchesWing && matchesClass && matchesScope;
      })
      .sort((a, b) => a.asg.dueDate.localeCompare(b.asg.dueDate));
  }, [dataset.assignments, classMap, wingFilter, effectiveClassFilter, examScopeFilter, todayIso]);

  const parsedBulkPreview = useMemo(() => {
    const targetCls = classMap.get(bulkClassId) ?? dataset.classes[0];
    const existingCount = targetCls
      ? dataset.students.filter((s) => getStudentPrimaryClassId(s) === targetCls.id).length
      : 0;
    const prefix = targetCls?.code.replace(/[^A-Z0-9-]/gi, '') || 'SES';

    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: Array<Omit<Student, 'adminUid' | 'createdAt' | 'updatedAt'>> = [];
    lines.forEach((line, idx) => {
      const cols = parseCsvLine(line);
      const firstLower = (cols[0] ?? '').toLowerCase();
      if (
        idx === 0 &&
        (firstLower === 'name' || firstLower === 'full name' || firstLower === 'student name')
      ) {
        return;
      }
      const fullName = (cols[0] ?? '').trim();
      if (!fullName) return;

      const seq = String(existingCount + parsed.length + 1).padStart(2, '0');
      const studentCode = (cols[1] ?? '').trim() || `${prefix}-${seq}`;
      const parentName = (cols[2] ?? '').trim() || 'Guardian';
      const rawEmail = (cols[3] ?? '').trim();
      const slug = studentCode.toLowerCase().replace(/[^a-z0-9]/g, '');
      const parentEmail = rawEmail.includes('@') ? rawEmail : `parent.${slug || Date.now()}@example.com`;

      parsed.push({
        id: `stu-${Date.now()}-${parsed.length}`,
        fullName,
        studentCode,
        wing: targetCls?.wing ?? 'Junior Wing (OUP)',
        gradeLevel: targetCls?.gradeLevel ?? 'Grade 3',
        stream: targetCls?.stream ?? '',
        parentName,
        parentEmail,
        classId: targetCls?.id ?? '',
        classIds: targetCls ? [targetCls.id] : [],
        teacherUids: [],
        status: 'active',
      });
    });

    return parsed;
  }, [bulkText, bulkClassId, classMap, dataset.classes, dataset.students]);

  const exportCsvReport = () => {
    const headers = [
      'Student Code',
      'Full Name',
      'Class',
      'Wing',
      'Grade',
      'Attendance %',
      'Academic Average %',
      'GPA Equivalent',
      'Status',
    ];
    const rows = studentStats.map(({ student, cls, attendanceRate, avgPct, gpa }) => [
      student.studentCode,
      `"${student.fullName}"`,
      `"${cls?.name ?? student.gradeLevel}"`,
      `"${student.wing}"`,
      `"${student.gradeLevel}"`,
      `${attendanceRate}%`,
      avgPct !== null ? `${avgPct}%` : 'N/A',
      gpa !== null ? gpa.toFixed(2) : 'N/A',
      student.status,
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ses-rawalakot-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openStudentModal = () => {
    const preferred =
      (effectiveClassFilter !== 'All' ? classMap.get(effectiveClassFilter) : undefined) ??
      visibleClasses[0] ??
      dataset.classes[0];
    setStuClassId(preferred?.id ?? '');
    setStuName('');
    setStuCode('');
    setStuParentName('');
    setStuParentEmail('');
    setShowStudentModal(true);
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCls = classMap.get(stuClassId) ?? dataset.classes[0];
    if (!stuName.trim() || !stuParentEmail.trim() || !targetCls) return;
    setStuSaving(true);
    try {
      const existingInClass = dataset.students.filter(
        (s) => getStudentPrimaryClassId(s) === targetCls.id
      ).length;
      const defaultCode = `${targetCls.code}-${String(existingInClass + 1).padStart(2, '0')}`;
      await onAddStudent({
        id: `stu-${Date.now()}`,
        fullName: stuName.trim(),
        studentCode: stuCode.trim() || defaultCode,
        wing: targetCls.wing,
        gradeLevel: targetCls.gradeLevel,
        stream: targetCls.stream,
        parentName: stuParentName.trim() || 'Guardian',
        parentEmail: stuParentEmail.trim(),
        classId: targetCls.id,
        classIds: [targetCls.id],
        teacherUids: [],
        status: 'active',
      });
      setShowStudentModal(false);
    } finally {
      setStuSaving(false);
    }
  };

  const openBulkModal = () => {
    const preferred =
      (effectiveClassFilter !== 'All' ? classMap.get(effectiveClassFilter) : undefined) ??
      visibleClasses[0] ??
      dataset.classes[0];
    setBulkClassId(preferred?.id ?? '');
    setBulkText('');
    setShowBulkModal(true);
  };

  const handleBulkCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBulkText(text);
    e.target.value = '';
  };

  const handleBulkImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCls = classMap.get(bulkClassId) ?? dataset.classes[0];
    if (!targetCls || parsedBulkPreview.length === 0) return;
    setBulkSaving(true);
    try {
      await onAddStudentsBulk(parsedBulkPreview, targetCls.id);
      setBulkText('');
      setShowBulkModal(false);
    } finally {
      setBulkSaving(false);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clsName.trim() || !clsCode.trim()) return;
    const subjects = Array.from(
      new Set(
        clsSubjectsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    await onAddClass({
      id: `cls-${Date.now()}`,
      teacherUid: '',
      teacherName: clsTeacher.trim() || 'SES Faculty',
      name: clsName.trim(),
      code: clsCode.trim().toUpperCase(),
      wing: clsWing,
      stream: clsStream.trim(),
      gradeLevel: clsGrade.trim() || 'Grade 3',
      room: clsRoom.trim() || 'Campus Block A',
      schedule: clsSchedule.trim(),
      gradingScale: structuredClone(GRADING_PRESETS[clsScaleType].scale),
      subjects: subjects.length > 0 ? subjects : ['English', 'Mathematics', 'Science'],
      parentEmails: [],
    });
    setClsName('');
    setClsCode('');
    setClsTeacher('');
    setClsRoom('');
    setShowClassModal(false);
  };

  const openSubjectsModal = () => {
    const preferred =
      (effectiveClassFilter !== 'All' ? classMap.get(effectiveClassFilter) : undefined) ??
      visibleClasses[0] ??
      dataset.classes[0];
    if (!preferred) return;
    setSubjClassId(preferred.id);
    setSubjListText(getClassSubjects(preferred, dataset.assignments).join(', '));
    setShowSubjectsModal(true);
  };

  const handleSaveSubjects = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjClassId) return;
    const subjects = Array.from(
      new Set(
        subjListText
          .split(/[\n,]/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    if (subjects.length === 0) return;
    setSubjSaving(true);
    try {
      await onUpdateClassSubjects(subjClassId, subjects);
      setShowSubjectsModal(false);
    } finally {
      setSubjSaving(false);
    }
  };

  const openCreateExamModal = () => {
    const defaultClass =
      (effectiveClassFilter !== 'All' ? classMap.get(effectiveClassFilter) : undefined) ??
      visibleClasses[0] ??
      dataset.classes[0];
    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 4);
    const defaultSubjects = defaultClass ? getClassSubjects(defaultClass, dataset.assignments) : ['General'];

    setEditingExamId(null);
    setExamClassId(defaultClass?.id ?? '');
    setExamSubject(defaultSubjects[0] ?? 'General');
    setExamTitle('');
    setExamCategory('Exam');
    setExamDueDate(defaultDate.toISOString().slice(0, 10));
    setExamTime('09:00 AM – 11:30 AM');
    setExamVenue(defaultClass?.room ? `${defaultClass.room}` : 'SES Main Examination Hall');
    setExamMaxPoints('100');
    setExamWeight('40');
    setExamSyllabus('');
    setShowExamModal(true);
  };

  const openEditExamModal = (asg: Assignment) => {
    const cls = classMap.get(asg.classId);
    const subjects = cls ? getClassSubjects(cls, dataset.assignments) : ['General'];
    setEditingExamId(asg.id);
    setExamClassId(asg.classId);
    setExamSubject(asg.subject || subjects[0] || 'General');
    setExamTitle(asg.title);
    setExamCategory(asg.category);
    setExamDueDate(asg.dueDate);
    setExamTime(asg.examTime ?? '09:00 AM – 11:30 AM');
    setExamVenue(asg.venue ?? cls?.room ?? 'SES Main Examination Hall');
    setExamMaxPoints(String(asg.maxPoints));
    setExamWeight(String(asg.weight));
    setExamSyllabus(asg.syllabus ?? '');
    setShowExamModal(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examClassId || !examTitle.trim() || !examDueDate) return;
    setExamSaving(true);
    try {
      const selectedClass = classMap.get(examClassId);
      const enrolledParentEmails = dataset.students
        .filter((s) => getStudentPrimaryClassId(s) === examClassId)
        .map((s) => s.parentEmail);
      const mergedParentEmails = Array.from(
        new Set([...(selectedClass?.parentEmails ?? []), ...enrolledParentEmails])
      );

      const maxPts = Math.min(1000, Math.max(1, Number(examMaxPoints) || 100));
      const wt = Math.min(100, Math.max(0, Number(examWeight) || 25));

      if (editingExamId) {
        await onUpdateExam(editingExamId, {
          classId: examClassId,
          subject: examSubject.trim() || 'General',
          title: examTitle.trim(),
          category: examCategory,
          maxPoints: maxPts,
          weight: wt,
          dueDate: examDueDate,
          examTime: examTime.trim() || undefined,
          venue: examVenue.trim() || undefined,
          syllabus: examSyllabus.trim() || undefined,
        });
      } else {
        await onCreateExam({
          id: `asg-exam-${Date.now()}`,
          teacherUid: selectedClass?.teacherUid ?? '',
          classId: examClassId,
          subject: examSubject.trim() || 'General',
          title: examTitle.trim(),
          category: examCategory,
          maxPoints: maxPts,
          weight: wt,
          dueDate: examDueDate,
          examTime: examTime.trim() || undefined,
          venue: examVenue.trim() || undefined,
          syllabus: examSyllabus.trim() || undefined,
          parentEmails: mergedParentEmails,
        });
      }
      setShowExamModal(false);
      setEditingExamId(null);
    } finally {
      setExamSaving(false);
    }
  };

  const examSelectedClass = classMap.get(examClassId);
  const examAvailableSubjects = useMemo(
    () => (examSelectedClass ? getClassSubjects(examSelectedClass, dataset.assignments) : ['General']),
    [examSelectedClass, dataset.assignments]
  );

  const handleConfirmResetSeed = async () => {
    setResettingSeed(true);
    try {
      await onResetSampleData();
      setConfirmResetSeed(false);
      setClassFilter('All');
      setWingFilter('All');
    } finally {
      setResettingSeed(false);
    }
  };

  const openPdfExportModal = (defaultType: AdminPdfReportType = 'roster') => {
    setPdfReportType(defaultType);
    setPdfClassScope(effectiveClassFilter);
    setShowPdfModal(true);
  };

  const pdfPreviewStats = useMemo(() => {
    const selectedCls = pdfClassScope !== 'All' ? classMap.get(pdfClassScope) : undefined;
    const count = dataset.students.filter((s) => {
      const matchesWing = wingFilter === 'All' || s.wing === wingFilter;
      const matchesClass = pdfClassScope === 'All' || getStudentPrimaryClassId(s) === pdfClassScope;
      return matchesWing && matchesClass;
    }).length;
    const subjects = selectedCls ? getClassSubjects(selectedCls, dataset.assignments) : [];
    const orientation =
      pdfReportType === 'grading' && selectedCls && pdfIncludeSubjects && subjects.length >= 3
        ? 'A4 Landscape'
        : 'A4 Portrait';
    return { selectedCls, count, subjects, orientation };
  }, [pdfClassScope, pdfReportType, pdfIncludeSubjects, dataset.students, dataset.assignments, wingFilter, classMap]);

  const handleDownloadPdf = (e: React.FormEvent) => {
    e.preventDefault();
    const { fileName, rowCount } = generateAdminPdfReport({
      reportType: pdfReportType,
      dataset,
      wingFilter,
      classFilter: pdfClassScope,
      searchTerm,
      includeGuardianContact: pdfIncludeGuardian,
      includeSubjectBreakdown: pdfIncludeSubjects,
    });
    setShowPdfModal(false);
    setPdfNotice(`Downloaded ${fileName} (${rowCount} student records)`);
    setTimeout(() => setPdfNotice(null), 4000);
  };

  return (
    <div className="space-y-6 print-full">
      {pdfNotice && (
        <div className="fixed top-16 right-4 z-50 bg-[#0B1930] text-white px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg border border-amber-500/40 no-print">
          {pdfNotice}
        </div>
      )}

      {/* Official Print Letterhead */}
      <div className="print-only print-letterhead">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <SesCrest className="w-12 h-12" />
            <div>
              <div className="text-lg font-bold tracking-tight uppercase">
                Skyline Education System (SES)
              </div>
              <div className="text-xs">
                Flagship Campus, Ghazi-e-Millat Road, Rawalakot, AJK · +92 309 9005197
              </div>
            </div>
          </div>
          <div className="text-right text-xs">
            <div className="font-bold uppercase">Official Attendance &amp; Academic Report</div>
            <div>Scope: {wingFilter === 'All' ? 'All Academic Wings' : wingFilter}</div>
            <div className="font-mono-tabular">Issued: {new Date().toISOString().slice(0, 10)}</div>
          </div>
        </div>
      </div>

      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1930] tracking-tight">
            Campus Analytics &amp; Operations
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Skyline Education System · Flagship Campus, Ghazi-e-Millat Road, Rawalakot
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            {(['All', 'Junior Wing (OUP)', 'Senior Wing (FBISE)'] as const).map((wing) => (
              <button
                key={wing}
                onClick={() => setWingFilter(wing)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  wingFilter === wing
                    ? 'bg-[#0B1930] text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {wing === 'All' ? 'All Wings' : wing === 'Junior Wing (OUP)' ? 'Junior (OUP)' : 'Senior (FBISE)'}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by Homeroom Class"
            value={effectiveClassFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800"
          >
            <option value="All">All Classes ({visibleClasses.length})</option>
            {visibleClasses.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.code})
              </option>
            ))}
          </select>

          {confirmResetSeed ? (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50">
              <button
                type="button"
                disabled={resettingSeed}
                onClick={handleConfirmResetSeed}
                className="px-2.5 py-1 rounded bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 disabled:opacity-50"
              >
                {resettingSeed ? 'Loading 30-Student Roster...' : 'Confirm Reset'}
              </button>
              <button
                type="button"
                disabled={resettingSeed}
                onClick={() => setConfirmResetSeed(false)}
                className="px-2 py-1 rounded text-xs font-medium text-slate-700 hover:bg-amber-100"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetSeed(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              title="Load fresh class-wise SES sample classes (including Grade 3 with 30 students)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              Load Class-Wise Sample
            </button>
          )}

          <button
            onClick={exportCsvReport}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => openPdfExportModal('grading')}
            disabled={dataset.students.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#0B1930] bg-white text-[#0B1930] text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5 text-amber-600" />
            Download PDF
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5 text-amber-400" />
            Print Report
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Enrolled Students</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono-tabular text-[#0B1930]">
              {kpis.totalStudents}
            </span>
            <span className="text-xs text-slate-600">
              {visibleClasses.length} homeroom classes
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">7-Day Attendance Rate</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono-tabular text-emerald-700">
              {kpis.avgAttendance}%
            </span>
            <span className="text-xs text-emerald-700 font-medium">Nominal Target ≥ 92%</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Weighted Academic Average</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono-tabular text-[#0B1930]">
              {kpis.campusAvg}%
            </span>
            <span className="text-xs text-amber-700 font-medium">OUP &amp; FBISE Combined</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Attention Watchlist</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono-tabular text-amber-700">
              {kpis.watchlistCount}
            </span>
            <span className="text-xs text-slate-600">Attendance &lt; 90% or Score &lt; 60%</span>
          </div>
        </div>
      </div>

      {/* Daily Digest Card */}
      <section
        aria-label="Daily Digest"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden print-card"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
            <h2 className="text-base font-semibold text-[#0B1930]">Daily Digest</h2>
          </div>
          <div className="text-xs text-slate-500 font-mono-tabular">
            {new Date().toLocaleDateString('en-US', {
              weekday: 'short',
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })}{' '}
            · {todayIso} · {wingFilter === 'All' ? 'All Campus Wings' : wingFilter}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {/* Today's Attendance */}
          <div className="p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Users className="w-3.5 h-3.5 text-[#0B1930]" />
              <span>Total Attendance Today</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono-tabular text-[#0B1930]">
                {dailyDigest.todayAttendanceCount}
              </span>
              <span className="text-xs font-mono-tabular text-slate-500">
                / {dailyDigest.expectedTodayMarks} daily roll marks
              </span>
            </div>
            <div className="text-xs text-slate-600 font-mono-tabular">
              {dailyDigest.presentCount} Present · {dailyDigest.lateCount} Late · {dailyDigest.absentCount} Absent
              {dailyDigest.excusedCount > 0 ? ` · ${dailyDigest.excusedCount} Excused` : ''}
            </div>
          </div>

          {/* Pending Grade Entries */}
          <div className="p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <ClipboardList className="w-3.5 h-3.5 text-amber-700" />
              <span>Pending Grade Entries</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono-tabular text-[#0B1930]">
                {dailyDigest.pendingGrades}
              </span>
              <span className="text-xs font-mono-tabular text-slate-500">
                of {dailyDigest.totalExpectedGrades} assessment slots
              </span>
            </div>
            <div className="text-xs text-slate-600">
              {dailyDigest.dueTodayAssignments > 0
                ? `${dailyDigest.dueTodayAssignments} assessment due today`
                : 'No assessments due today'}
            </div>
          </div>

          {/* Active Announcements */}
          <div className="p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Megaphone className="w-3.5 h-3.5 text-[#0B1930]" />
              <span>Active Announcements</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono-tabular text-[#0B1930]">
                {dailyDigest.activeAnnouncementCount}
              </span>
              <span className="text-xs text-slate-500 font-mono-tabular">
                {dailyDigest.importantAnnouncements} important
              </span>
            </div>
            <div className="text-xs text-slate-600 truncate">
              {dailyDigest.latestAnnouncement
                ? `Latest: ${dailyDigest.latestAnnouncement.title}`
                : 'No active campus notices'}
            </div>
          </div>
        </div>
      </section>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0B1930]">
                7-Day Attendance by Academic Wing
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Junior Wing (OUP) vs. Senior Wing (FBISE) daily presence %
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[60, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1930',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="Junior"
                  name="Junior Wing (OUP) %"
                  stroke="#0B1930"
                  fill="#0B1930"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="Senior"
                  name="Senior Wing (FBISE) %"
                  stroke="#CA8A04"
                  fill="#CA8A04"
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0B1930]">
                Class Assessment Averages
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Normalized percentage standing across all subjects per homeroom class
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classPerformanceData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1930',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="average" name="Class Mean %" fill="#0B1930" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Exam Schedule & Subject Tests Management */}
      <section
        aria-label="Exam Schedule Management"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden print-card"
      >
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0B1930] flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-600 shrink-0" />
              Exam Schedule &amp; Subject Tests
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Define official exam dates, rooms, and syllabus coverage across classes · Synced automatically to Parent Portal
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'all', label: 'All Assessments' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setExamScopeFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    examScopeFilter === tab.id
                      ? 'bg-[#0B1930] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openCreateExamModal}
              disabled={dataset.classes.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              Schedule Exam / Test
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Exam Date &amp; Time</th>
                <th className="py-3 px-4">Class &amp; Wing</th>
                <th className="py-3 px-4">Subject Assessment &amp; Syllabus</th>
                <th className="py-3 px-4">Venue</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right no-print">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {examScheduleRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 text-sm">
                    No {examScopeFilter === 'upcoming' ? 'upcoming exams or tests scheduled' : 'assessments found'} for this wing filter.
                  </td>
                </tr>
              ) : (
                examScheduleRows.map(({ asg, cls, timing }) => (
                  <tr key={asg.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 align-top">
                      <div className="font-mono-tabular font-semibold text-[#0B1930]">{asg.dueDate}</div>
                      <div className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                        {asg.examTime || 'Scheduled Class Slot'}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="font-medium text-slate-900">
                        {cls?.code} · {cls?.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {cls?.gradeLevel} · {cls?.wing}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="font-medium text-slate-900">
                        {asg.subject ? `${asg.subject} · ` : ''}
                        {asg.title}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                        {asg.category} · Max {asg.maxPoints} pts · Weight {asg.weight}%
                      </div>
                      {asg.syllabus && (
                        <div className="text-xs text-slate-600 mt-1 max-w-md">{asg.syllabus}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top text-xs text-slate-700">
                      {asg.venue || cls?.room || 'Campus Hall'}
                    </td>
                    <td className="py-3 px-4 align-top text-xs font-mono-tabular font-medium">
                      <span
                        className={
                          timing.isToday || (timing.isSoon && !timing.isPast)
                            ? 'text-amber-700'
                            : timing.isPast
                              ? 'text-slate-500'
                              : 'text-[#0B1930]'
                        }
                      >
                        {timing.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top text-right no-print">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditExamModal(asg)}
                          aria-label={`Edit ${asg.title}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#0B1930] hover:bg-slate-100 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteExamId === asg.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteExam(asg.id);
                                setConfirmDeleteExamId(null);
                              }}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-red-600 text-white hover:bg-red-700"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteExamId(null)}
                              className="px-1.5 py-1 rounded text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExamId(asg.id)}
                            aria-label={`Delete ${asg.title}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Student Roster & Actions */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0B1930]">
              Student Academic &amp; Attendance Directory
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Class-wise rosters across Junior (OUP) and Senior (FBISE) homerooms · {filteredStudents.length} shown
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student, class, or code..."
                className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 w-52"
              />
            </div>

            <button
              type="button"
              onClick={openSubjectsModal}
              disabled={dataset.classes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              Class Subjects
            </button>

            <button
              type="button"
              onClick={() => setShowClassModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Add Class
            </button>

            <button
              type="button"
              onClick={() => openPdfExportModal('roster')}
              disabled={dataset.students.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              Roster PDF
            </button>

            <button
              type="button"
              onClick={openBulkModal}
              disabled={dataset.classes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#0B1930] text-xs font-semibold text-[#0B1930] hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5" />
              Bulk Import (CSV)
            </button>

            <button
              type="button"
              onClick={openStudentModal}
              disabled={dataset.classes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Enroll Student
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Homeroom Class &amp; Wing</th>
                <th className="py-3 px-4">Guardian</th>
                <th className="py-3 px-4 text-right">Attendance</th>
                <th className="py-3 px-4 text-right">Overall Avg</th>
                <th className="py-3 px-4 text-right">GPA Eq.</th>
                <th className="py-3 px-4">Standing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {studentStats.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 text-sm">
                    No students match the current filter.
                  </td>
                </tr>
              ) : (
                studentStats.map(({ student, cls, attendanceRate, avgPct, gpa }) => {
                  const needsAttention = attendanceRate < 90 || (avgPct !== null && avgPct < 60);
                  const subjectCount = cls ? getClassSubjects(cls, dataset.assignments).length : 0;
                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{student.fullName}</div>
                        <div className="text-xs font-mono-tabular text-slate-500">{student.studentCode}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="font-medium text-slate-800">
                          {cls ? `${cls.name} (${cls.code})` : student.gradeLevel}
                        </div>
                        <div>
                          {student.wing}
                          {subjectCount > 0 ? ` · ${subjectCount} subjects` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="text-slate-800">{student.parentName}</div>
                        <div className="truncate max-w-[180px]">{student.parentEmail}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-medium">
                        <span className={attendanceRate < 90 ? 'text-red-700' : 'text-emerald-700'}>
                          {attendanceRate}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-medium text-slate-900">
                        {avgPct !== null ? `${avgPct}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-medium text-[#0B1930]">
                        {gpa !== null ? gpa.toFixed(2) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        {needsAttention ? (
                          <span className="inline-flex items-center gap-1 text-amber-800">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                            Review Needed
                          </span>
                        ) : (
                          <span className="text-emerald-700">Good Standing</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Official Print Signature Footer */}
      <div className="print-only print-signature-footer">
        <div className="grid grid-cols-3 gap-8 pt-6 text-xs text-center">
          <div>
            <div className="border-t border-black pt-1 font-semibold">Prepared By · Academic Office</div>
          </div>
          <div>
            <div className="border-t border-black pt-1 font-semibold">Verified By · Campus Coordinator</div>
          </div>
          <div>
            <div className="border-t border-black pt-1 font-semibold">Approved By · Principal / Director</div>
          </div>
        </div>
      </div>

      {/* Single Enroll Student Modal (Class-Wise) */}
      {showStudentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B1930] flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-600" />
                Enroll Student to Class
              </h3>
              <button
                type="button"
                onClick={() => setShowStudentModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateStudent} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Homeroom Class / Grade
                </label>
                <select
                  required
                  value={stuClassId}
                  onChange={(e) => setStuClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                >
                  {dataset.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code}) · {cls.wing}
                    </option>
                  ))}
                </select>
                {stuClassId && classMap.get(stuClassId) && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Subjects covered:{' '}
                    {getClassSubjects(classMap.get(stuClassId)!, dataset.assignments).join(', ')}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    required
                    value={stuName}
                    onChange={(e) => setStuName(e.target.value)}
                    placeholder="e.g. Ayesha Siddiqa"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Roll / SES Code (Optional)
                  </label>
                  <input
                    value={stuCode}
                    onChange={(e) => setStuCode(e.target.value)}
                    placeholder="Auto-assigned if blank"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Parent / Guardian Name
                  </label>
                  <input
                    value={stuParentName}
                    onChange={(e) => setStuParentName(e.target.value)}
                    placeholder="Guardian Name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Parent Email</label>
                  <input
                    required
                    type="email"
                    value={stuParentEmail}
                    onChange={(e) => setStuParentEmail(e.target.value)}
                    placeholder="parent@example.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={stuSaving}
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {stuSaving ? 'Enrolling...' : 'Save Enrollment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Import Students Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#0B1930] flex items-center gap-2">
                  <FileUp className="w-5 h-5 text-amber-600" />
                  Bulk Import Class Roster (Paste or CSV)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add 30+ students into a single class at once for attendance and subject grading.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkImportSubmit} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Class / Grade
                  </label>
                  <select
                    required
                    value={bulkClassId}
                    onChange={(e) => setBulkClassId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                  >
                    {dataset.classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.code}) · {cls.wing}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <FileUp className="w-3.5 h-3.5" />
                    <span>Upload .CSV File</span>
                    <input
                      type="file"
                      accept=".csv,.txt"
                      onChange={handleBulkCsvFile}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setBulkText(
                        'Full Name, Roll Code, Guardian Name, Guardian Email\nHamza Tariq, SES-G3-31, Tariq Mehmood, tariq@example.com\nAmina Bilal, SES-G3-32, Bilal Ahmed, bilal@example.com\nSaadullah Khan'
                      )
                    }
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Insert Sample
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Student List (one per line: <span className="font-mono-tabular">Name</span> or{' '}
                  <span className="font-mono-tabular">Name, Roll Code, Guardian, Email</span>)
                </label>
                <textarea
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'Zainab Tariq, SES-G3-31, Tariq Mahmood, tariq@example.com\nBilal Arshad\nEshal Kamran'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular text-xs"
                />
              </div>

              {parsedBulkPreview.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-[#0B1930]">
                    <span>Import Preview ({parsedBulkPreview.length} students ready)</span>
                    <span className="text-slate-500 font-normal">
                      Missing codes or emails are auto-filled
                    </span>
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {parsedBulkPreview.slice(0, 15).map((row, idx) => (
                      <div key={idx} className="px-3 py-1.5 flex items-center justify-between gap-3">
                        <span className="font-medium text-slate-900">{row.fullName}</span>
                        <span className="font-mono-tabular text-slate-500">
                          {row.studentCode} · {row.parentName} · {row.parentEmail}
                        </span>
                      </div>
                    ))}
                    {parsedBulkPreview.length > 15 && (
                      <div className="px-3 py-1.5 text-slate-500 italic">
                        + {parsedBulkPreview.length - 15} more students in batch...
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkSaving || parsedBulkPreview.length === 0}
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {bulkSaving
                    ? 'Importing Batch...'
                    : `Import ${parsedBulkPreview.length} Student${parsedBulkPreview.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Class Subjects Modal */}
      {showSubjectsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B1930] flex items-center gap-2">
                <Layers className="w-5 h-5 text-amber-600" />
                Manage Class Subjects
              </h3>
              <button
                type="button"
                onClick={() => setShowSubjectsModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSubjects} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Homeroom Class
                </label>
                <select
                  value={subjClassId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setSubjClassId(cid);
                    const cls = classMap.get(cid);
                    if (cls) setSubjListText(getClassSubjects(cls, dataset.assignments).join(', '));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                >
                  {dataset.classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code}) · {cls.wing}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subjects Taught in Class (comma-separated)
                </label>
                <textarea
                  rows={3}
                  required
                  value={subjListText}
                  onChange={(e) => setSubjListText(e.target.value)}
                  placeholder="English, Mathematics, General Science, Urdu, Islamiat, Social Studies"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSubjectsModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={subjSaving}
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {subjSaving ? 'Saving...' : 'Save Class Subjects'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Class Modal */}
      {showClassModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B1930]">Create Homeroom Class / Section</h3>
              <button onClick={() => setShowClassModal(false)} className="p-1 text-slate-500 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateClass} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class / Section Name</label>
                  <input
                    required
                    value={clsName}
                    onChange={(e) => setClsName(e.target.value)}
                    placeholder="e.g. Grade 4 · Section A"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class Code</label>
                  <input
                    required
                    value={clsCode}
                    onChange={(e) => setClsCode(e.target.value)}
                    placeholder="SES-G4A"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Wing</label>
                  <select
                    value={clsWing}
                    onChange={(e) => setClsWing(e.target.value as AcademicWing)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Junior Wing (OUP)">Junior Wing (OUP)</option>
                    <option value="Senior Wing (FBISE)">Senior Wing (FBISE)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Grade Level</label>
                  <input
                    value={clsGrade}
                    onChange={(e) => setClsGrade(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Default Scale</label>
                  <select
                    value={clsScaleType}
                    onChange={(e) => setClsScaleType(e.target.value as GradingScaleType)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="oup_mastery">OUP Mastery (1–4)</option>
                    <option value="fbise_letter">FBISE Letter &amp; GPA</option>
                    <option value="percentage">Percentage Tiers</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
                  <input
                    value={clsTeacher}
                    onChange={(e) => setClsTeacher(e.target.value)}
                    placeholder="Faculty Name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
                  <input
                    value={clsRoom}
                    onChange={(e) => setClsRoom(e.target.value)}
                    placeholder="Block J-04"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Stream</label>
                  <input
                    value={clsStream}
                    onChange={(e) => setClsStream(e.target.value)}
                    placeholder="Oxford Primary"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Class Subjects (comma-separated)
                </label>
                <input
                  required
                  value={clsSubjectsText}
                  onChange={(e) => setClsSubjectsText(e.target.value)}
                  placeholder="English, Mathematics, General Science, Urdu, Islamiat"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowClassModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Schedule / Edit Exam Modal */}
      {showExamModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B1930] flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-amber-600" />
                {editingExamId ? 'Update Exam Schedule' : 'Schedule Class Exam / Subject Test'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowExamModal(false);
                  setEditingExamId(null);
                }}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExam} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target Class / Grade</label>
                  <select
                    required
                    value={examClassId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setExamClassId(cid);
                      const cls = classMap.get(cid);
                      if (cls) {
                        const subjs = getClassSubjects(cls, dataset.assignments);
                        setExamSubject(subjs[0] ?? 'General');
                        if (!editingExamId && cls.room) setExamVenue(cls.room);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {dataset.classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                  <select
                    required
                    value={examSubject}
                    onChange={(e) => setExamSubject(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {examAvailableSubjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Exam / Test Title</label>
                  <input
                    required
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="e.g. Monthly Unit Test · Fractions"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Type</label>
                  <select
                    value={examCategory}
                    onChange={(e) => setExamCategory(e.target.value as AssignmentCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Exam">Exam</option>
                    <option value="Quiz">Quiz / Test</option>
                    <option value="Lab / Practical">Lab / Practical</option>
                    <option value="Homework">Homework</option>
                    <option value="Classwork">Classwork</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Exam Date</label>
                  <input
                    required
                    type="date"
                    value={examDueDate}
                    onChange={(e) => setExamDueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Time Window</label>
                  <input
                    value={examTime}
                    onChange={(e) => setExamTime(e.target.value)}
                    placeholder="09:00 AM – 11:30 AM"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Venue / Hall</label>
                  <input
                    value={examVenue}
                    onChange={(e) => setExamVenue(e.target.value)}
                    placeholder="Main Hall / Room 12"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={1000}
                    value={examMaxPoints}
                    onChange={(e) => setExamMaxPoints(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Term Weight %</label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={100}
                    value={examWeight}
                    onChange={(e) => setExamWeight(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Syllabus / Topics Covered</label>
                <textarea
                  rows={2}
                  value={examSyllabus}
                  onChange={(e) => setExamSyllabus(e.target.value)}
                  placeholder="Chapters or practical units included in this assessment..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowExamModal(false);
                    setEditingExamId(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={examSaving}
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  {examSaving ? 'Saving...' : editingExamId ? 'Save Schedule Changes' : 'Publish Exam Date'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official PDF Export Modal */}
      {showPdfModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#0B1930] flex items-center gap-2">
                  <FileText className="w-5 h-5 text-amber-600" />
                  Download Official PDF Record
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Formatted A4 report with SES institutional letterhead, tabular metrics, and signature lines.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPdfModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDownloadPdf} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Report Type
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPdfReportType('roster')}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                      pdfReportType === 'roster'
                        ? 'bg-[#0B1930] text-white'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    Class Roster &amp; Attendance
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfReportType('grading')}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                      pdfReportType === 'grading'
                        ? 'bg-[#0B1930] text-white'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    Grading &amp; Academic Report
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Class / Scope
                </label>
                <select
                  value={pdfClassScope}
                  onChange={(e) => setPdfClassScope(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                >
                  <option value="All">
                    {wingFilter === 'All'
                      ? `All Campus Classes (${visibleClasses.length} classes)`
                      : `All ${wingFilter} Classes (${visibleClasses.length} classes)`}
                  </option>
                  {visibleClasses.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code}) · {cls.wing}
                    </option>
                  ))}
                </select>
              </div>

              {pdfReportType === 'roster' ? (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={pdfIncludeGuardian}
                    onChange={(e) => setPdfIncludeGuardian(e.target.checked)}
                    className="rounded border-slate-300 accent-[#0B1930]"
                  />
                  <span>Include guardian contact emails alongside guardian names</span>
                </label>
              ) : (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={pdfIncludeSubjects}
                    onChange={(e) => setPdfIncludeSubjects(e.target.checked)}
                    className="rounded border-slate-300 accent-[#0B1930]"
                  />
                  <span>
                    Include per-subject marks columns &amp; assessment ledger (when a single class is selected)
                  </span>
                </label>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 space-y-1">
                <div className="font-semibold text-[#0B1930]">Document Preview Summary</div>
                <div className="font-mono-tabular">
                  {pdfPreviewStats.count} student{pdfPreviewStats.count === 1 ? '' : 's'} ·{' '}
                  {pdfPreviewStats.orientation} ·{' '}
                  {pdfPreviewStats.selectedCls
                    ? `${pdfPreviewStats.selectedCls.name} (${pdfPreviewStats.subjects.length} subjects)`
                    : `${visibleClasses.length} classes`}
                </div>
                <div className="text-[11px] text-slate-500">
                  Includes SES Rawalakot official letterhead, summary KPIs, tabular records, page numbers, and 3-column signature block.
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPdfModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pdfPreviewStats.count === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  Download Official PDF
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
