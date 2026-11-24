import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  Layers,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  X,
  XCircle,
} from 'lucide-react';
import { SesCrest } from './SesCrest';
import type {
  Assignment,
  AssignmentCategory,
  AttendanceRecord,
  AttendanceStatus,
  GradeRecord,
  GradingScale,
  GradingScaleType,
  SchoolDataset,
} from '../types/school';
import {
  computeStudentClassAverage,
  evaluateThreshold,
  formatScorePercentage,
  getClassSubjects,
  getStudentPrimaryClassId,
  GRADING_PRESETS,
} from '../utils/grading';

interface TeacherWorkspaceProps {
  dataset: SchoolDataset;
  initialMode?: 'attendance' | 'gradebook';
  onSaveAttendanceBatch: (
    records: Array<{ record: Omit<AttendanceRecord, 'adminUid' | 'createdAt' | 'updatedAt'>; exists: boolean }>
  ) => Promise<void>;
  onUpsertGrade: (
    grade: Omit<GradeRecord, 'adminUid' | 'createdAt' | 'updatedAt'>,
    exists: boolean
  ) => Promise<void>;
  onCreateAssignment: (
    assignment: Omit<Assignment, 'adminUid' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateGradingScale: (classId: string, scale: GradingScale) => Promise<void>;
  onUpdateClassSubjects: (classId: string, subjects: string[]) => Promise<void>;
}

const STATUS_CYCLE: AttendanceStatus[] = ['present', 'late', 'absent', 'excused'];

function statusMeta(status: AttendanceStatus) {
  switch (status) {
    case 'present':
      return {
        label: 'Present',
        style: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        Icon: CheckCircle2,
      };
    case 'late':
      return {
        label: 'Late',
        style: 'bg-amber-50 text-amber-800 border-amber-300',
        Icon: Clock,
      };
    case 'absent':
      return {
        label: 'Absent',
        style: 'bg-red-50 text-red-800 border-red-200',
        Icon: XCircle,
      };
    case 'excused':
      return {
        label: 'Excused',
        style: 'bg-slate-100 text-slate-700 border-slate-300',
        Icon: Check,
      };
  }
}

export const TeacherWorkspace: React.FC<TeacherWorkspaceProps> = ({
  dataset,
  initialMode = 'attendance',
  onSaveAttendanceBatch,
  onUpsertGrade,
  onCreateAssignment,
  onUpdateGradingScale,
  onUpdateClassSubjects,
}) => {
  const [selectedClassId, setSelectedClassId] = useState<string>(dataset.classes[0]?.id ?? '');
  const [mode, setMode] = useState<'attendance' | 'gradebook'>(initialMode);
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [rosterSearch, setRosterSearch] = useState('');
  const [draftStatuses, setDraftStatuses] = useState<Record<string, { status: AttendanceStatus; note: string }>>({});
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Gradebook states (class-wise + subject-filtered)
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, { score: string; feedback: string }>>({});
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [asgSubject, setAsgSubject] = useState('');
  const [asgTitle, setAsgTitle] = useState('');
  const [asgCategory, setAsgCategory] = useState<AssignmentCategory>('Quiz');
  const [asgMaxPoints, setAsgMaxPoints] = useState('50');
  const [asgWeight, setAsgWeight] = useState('25');

  // Scale & Subjects modals
  const [showScaleModal, setShowScaleModal] = useState(false);
  const [scaleDraft, setScaleDraft] = useState<GradingScale>(GRADING_PRESETS.fbise_letter.scale);
  const [showSubjectsModal, setShowSubjectsModal] = useState(false);
  const [subjectsDraftText, setSubjectsDraftText] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!selectedClassId && dataset.classes.length > 0) {
      setSelectedClassId(dataset.classes[0].id);
    }
  }, [dataset.classes, selectedClassId]);

  const activeClass = useMemo(
    () => dataset.classes.find((c) => c.id === selectedClassId) ?? dataset.classes[0],
    [dataset.classes, selectedClassId]
  );

  const classSubjects = useMemo(() => {
    if (!activeClass) return ['General'];
    return getClassSubjects(activeClass, dataset.assignments);
  }, [activeClass, dataset.assignments]);

  useEffect(() => {
    setSelectedSubject('All');
  }, [activeClass?.id]);

  const enrolledStudents = useMemo(() => {
    if (!activeClass) return [];
    return dataset.students.filter((s) => getStudentPrimaryClassId(s) === activeClass.id);
  }, [activeClass, dataset.students]);

  const visibleStudents = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return enrolledStudents;
    return enrolledStudents.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q)
    );
  }, [enrolledStudents, rosterSearch]);

  const classAssignments = useMemo(() => {
    if (!activeClass) return [];
    return dataset.assignments.filter(
      (a) =>
        a.classId === activeClass.id &&
        (selectedSubject === 'All' || (a.subject || 'General') === selectedSubject)
    );
  }, [activeClass, dataset.assignments, selectedSubject]);

  useEffect(() => {
    if (classAssignments.length > 0 && !classAssignments.some((a) => a.id === selectedAssignmentId)) {
      setSelectedAssignmentId(classAssignments[0].id);
    } else if (classAssignments.length === 0) {
      setSelectedAssignmentId('');
    }
  }, [classAssignments, selectedAssignmentId]);

  // Populate attendance drafts when class or date changes
  useEffect(() => {
    if (!activeClass) return;
    const next: Record<string, { status: AttendanceStatus; note: string }> = {};
    for (const student of enrolledStudents) {
      const existing = dataset.attendance.find(
        (a) => a.classId === activeClass.id && a.studentId === student.id && a.date === selectedDate
      );
      next[student.id] = {
        status: existing?.status ?? 'present',
        note: existing?.note ?? '',
      };
    }
    setDraftStatuses(next);
  }, [activeClass, selectedDate, enrolledStudents, dataset.attendance]);

  // Populate score drafts when assignment changes
  useEffect(() => {
    if (!selectedAssignmentId) return;
    const next: Record<string, { score: string; feedback: string }> = {};
    for (const student of enrolledStudents) {
      const existing = dataset.grades.find(
        (g) => g.studentId === student.id && g.assignmentId === selectedAssignmentId
      );
      next[student.id] = {
        score: existing ? String(existing.score) : '',
        feedback: existing?.feedback ?? '',
      };
    }
    setScoreDrafts(next);
  }, [selectedAssignmentId, enrolledStudents, dataset.grades]);

  const recentDates = useMemo(() => {
    const out: Array<{ iso: string; dayName: string; dayNum: string }> = [];
    for (let i = -4; i <= 0; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      out.push({
        iso: d.toISOString().slice(0, 10),
        dayName: d.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: String(d.getDate()),
      });
    }
    return out;
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2800);
  };

  const handleCycleAttendance = (studentId: string) => {
    setDraftStatuses((prev) => {
      const curr = prev[studentId]?.status ?? 'present';
      const idx = STATUS_CYCLE.indexOf(curr);
      const nextStatus = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
      return {
        ...prev,
        [studentId]: { status: nextStatus, note: prev[studentId]?.note ?? '' },
      };
    });
  };

  const handleMarkAllPresent = () => {
    setDraftStatuses((prev) => {
      const updated = { ...prev };
      for (const s of enrolledStudents) {
        updated[s.id] = { status: 'present', note: '' };
      }
      return updated;
    });
  };

  const handleSaveAttendance = async () => {
    if (!activeClass) return;
    setSavingAttendance(true);
    try {
      const payload = enrolledStudents.map((student) => {
        const docId = `att-${activeClass.id}-${student.id}-${selectedDate}`;
        const existing = dataset.attendance.find((a) => a.id === docId);
        const draft = draftStatuses[student.id] ?? { status: 'present' as AttendanceStatus, note: '' };
        return {
          exists: Boolean(existing),
          record: {
            id: docId,
            teacherUid: activeClass.teacherUid,
            classId: activeClass.id,
            studentId: student.id,
            parentEmail: student.parentEmail,
            date: selectedDate,
            status: draft.status,
            note: draft.note,
          },
        };
      });
      await onSaveAttendanceBatch(payload);
      showToast(`Attendance synced for ${activeClass.code} (${selectedDate})`);
    } finally {
      setSavingAttendance(false);
    }
  };

  const activeAssignment = classAssignments.find((a) => a.id === selectedAssignmentId);

  const handleSaveSingleGrade = async (studentId: string, parentEmail: string) => {
    if (!activeClass || !activeAssignment) return;
    const draft = scoreDrafts[studentId];
    const numScore = Number(draft?.score);
    if (Number.isNaN(numScore) || numScore < 0) return;

    const existing = dataset.grades.find(
      (g) => g.studentId === studentId && g.assignmentId === activeAssignment.id
    );
    const id = existing?.id ?? `grd-${activeClass.id}-${studentId}-${activeAssignment.id}`;
    await onUpsertGrade(
      {
        id,
        teacherUid: activeClass.teacherUid,
        classId: activeClass.id,
        studentId,
        assignmentId: activeAssignment.id,
        parentEmail,
        score: Math.min(activeAssignment.maxPoints, numScore),
        feedback: draft?.feedback ?? '',
      },
      Boolean(existing)
    );
    showToast('Grade saved & synced to Parent Portal');
  };

  const openNewAssignmentModal = () => {
    setAsgSubject(selectedSubject !== 'All' ? selectedSubject : classSubjects[0] ?? 'General');
    setAsgTitle('');
    setShowAssignmentModal(true);
  };

  const handleCreateNewAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !asgTitle.trim()) return;
    const newId = `asg-${Date.now()}`;
    const chosenSubject = asgSubject.trim() || classSubjects[0] || 'General';
    await onCreateAssignment({
      id: newId,
      teacherUid: activeClass.teacherUid,
      classId: activeClass.id,
      subject: chosenSubject,
      title: asgTitle.trim(),
      category: asgCategory,
      maxPoints: Math.max(1, Number(asgMaxPoints) || 100),
      weight: Math.min(100, Math.max(0, Number(asgWeight) || 20)),
      dueDate: new Date().toISOString().slice(0, 10),
      parentEmails: activeClass.parentEmails,
    });
    setAsgTitle('');
    if (selectedSubject !== 'All' && selectedSubject !== chosenSubject) {
      setSelectedSubject(chosenSubject);
    }
    setSelectedAssignmentId(newId);
    setShowAssignmentModal(false);
    showToast(`${chosenSubject} assessment added to ${activeClass.code}`);
  };

  const openScaleBuilder = () => {
    if (!activeClass) return;
    setScaleDraft(structuredClone(activeClass.gradingScale));
    setShowScaleModal(true);
  };

  const handleSaveScale = async () => {
    if (!activeClass) return;
    await onUpdateGradingScale(activeClass.id, scaleDraft);
    setShowScaleModal(false);
    showToast(`Grading scale updated for ${activeClass.code}`);
  };

  const openSubjectsBuilder = () => {
    if (!activeClass) return;
    setSubjectsDraftText(classSubjects.join(', '));
    setShowSubjectsModal(true);
  };

  const handleSaveSubjects = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    const next = Array.from(
      new Set(
        subjectsDraftText
          .split(/[\n,]/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    if (next.length === 0) return;
    await onUpdateClassSubjects(activeClass.id, next);
    setShowSubjectsModal(false);
    showToast(`Updated ${next.length} subjects for ${activeClass.code}`);
  };

  if (!activeClass) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-600">
        No classes available yet. Add a class from the Admin Console to begin.
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-20 md:pb-6 print-full">
      {/* Official Class Attendance / Gradebook Print Letterhead */}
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
            <div className="font-bold uppercase">
              {mode === 'attendance' ? 'Official Class Attendance Register' : 'Official Subject Gradebook Sheet'}
            </div>
            <div className="font-mono-tabular">
              {activeClass.name} ({activeClass.code}) · {enrolledStudents.length} Students
            </div>
            <div className="font-mono-tabular">
              {mode === 'attendance'
                ? `Daily Roll Call Date: ${selectedDate}`
                : activeAssignment
                  ? `${activeAssignment.subject || 'Subject'}: ${activeAssignment.title} (/${activeAssignment.maxPoints})`
                  : 'All Subjects'}
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {toastMsg && (
        <div className="fixed top-16 right-4 z-50 bg-[#0B1930] text-white px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg border border-amber-500/40 no-print">
          {toastMsg}
        </div>
      )}

      {/* Class Selector & Scale Config Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500">
              {activeClass.wing} · {activeClass.gradeLevel} · {activeClass.room} ·{' '}
              <span className="font-mono-tabular font-semibold text-slate-700">
                {enrolledStudents.length} Students
              </span>
            </div>
            <h1 className="text-xl font-bold text-[#0B1930] mt-0.5">{activeClass.name}</h1>
            <div className="text-xs text-slate-600 mt-1">
              Class Teacher: {activeClass.teacherName} · Scale:{' '}
              <span className="font-semibold text-[#0B1930]">
                {GRADING_PRESETS[activeClass.gradingScale.type].label}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Subjects: {classSubjects.join(' · ')}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              aria-label="Select Homeroom Class"
              value={activeClass.id}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="min-h-[44px] px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              {dataset.classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.code})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={openSubjectsBuilder}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Layers className="w-4 h-4 text-slate-600" />
              Subjects ({classSubjects.length})
            </button>

            <button
              onClick={openScaleBuilder}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-600/40 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4 text-amber-700" />
              Configure Scale
            </button>

            <button
              onClick={() => window.print()}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4 text-amber-400" />
              Print Sheet
            </button>
          </div>
        </div>

        {/* Mode Switcher + Roster Search */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit">
            <button
              onClick={() => setMode('attendance')}
              className={`flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'attendance' ? 'bg-[#0B1930] text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              Daily Class Roll Call
            </button>
            <button
              onClick={() => setMode('gradebook')}
              className={`flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'gradebook' ? 'bg-[#0B1930] text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Subject Gradebook
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder={`Filter ${enrolledStudents.length} students...`}
              className="w-full sm:w-60 min-h-[40px] pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>
      </div>

      {/* ATTENDANCE MODE */}
      {mode === 'attendance' && (
        <div className="space-y-4">
          {/* Date Scroller & Quick Action */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              {recentDates.map((d) => (
                <button
                  key={d.iso}
                  onClick={() => setSelectedDate(d.iso)}
                  className={`min-h-[44px] min-w-[54px] flex flex-col items-center justify-center px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors shrink-0 ${
                    selectedDate === d.iso
                      ? 'bg-[#0B1930] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span className="text-[10px] opacity-80">{d.dayName}</span>
                  <span className="font-mono-tabular text-sm">{d.dayNum}</span>
                </button>
              ))}
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[44px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleMarkAllPresent}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                Mark All Present
              </button>
              <button
                onClick={handleSaveAttendance}
                disabled={savingAttendance}
                className="hidden md:inline-flex min-h-[44px] items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap"
              >
                {savingAttendance ? 'Syncing...' : 'Save & Sync Attendance'}
              </button>
            </div>
          </div>

          {/* Tap Roster */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
            {visibleStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {enrolledStudents.length === 0
                  ? 'No students enrolled in this class yet.'
                  : 'No students match your search filter.'}
              </div>
            ) : (
              visibleStudents.map((student, idx) => {
                const draft = draftStatuses[student.id] ?? { status: 'present' as AttendanceStatus, note: '' };
                const meta = statusMeta(draft.status);
                const Icon = meta.Icon;

                return (
                  <div
                    key={student.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-center justify-between sm:justify-start gap-3 flex-1">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          <span className="font-mono-tabular text-slate-400 mr-2">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {student.fullName}
                        </div>
                        <div className="text-xs font-mono-tabular text-slate-500">
                          {student.studentCode} · {activeClass.name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draft.note}
                        onChange={(e) =>
                          setDraftStatuses((prev) => ({
                            ...prev,
                            [student.id]: { status: draft.status, note: e.target.value },
                          }))
                        }
                        placeholder="Optional note (e.g. bus delay)..."
                        className="flex-1 sm:w-52 min-h-[44px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />

                      <button
                        type="button"
                        onClick={() => handleCycleAttendance(student.id)}
                        className={`min-h-[44px] min-w-[116px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-transform active:scale-95 ${meta.style}`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{meta.label}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Mobile Sticky Save CTA */}
          <div className="md:hidden fixed bottom-16 left-0 right-0 z-30 px-4 py-2 bg-gradient-to-t from-slate-50 via-slate-50/95 to-transparent no-print">
            <button
              onClick={handleSaveAttendance}
              disabled={savingAttendance}
              className="w-full h-12 rounded-xl bg-[#0B1930] text-white text-sm font-semibold shadow-lg flex items-center justify-center gap-2 active:scale-[0.99] transition-transform"
            >
              <CheckCircle2 className="w-4 h-4 text-amber-400" />
              {savingAttendance ? 'Syncing Records...' : `Save Roll Call (${enrolledStudents.length} Students)`}
            </button>
          </div>
        </div>
      )}

      {/* GRADEBOOK MODE (Subject-Wise Inside Class) */}
      {mode === 'gradebook' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 no-print">
            {/* Subject Tabs inside Class */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSelectedSubject('All')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  selectedSubject === 'All'
                    ? 'bg-[#0B1930] text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                All Subjects
              </button>
              {classSubjects.map((subj) => (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSelectedSubject(subj)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    selectedSubject === subj
                      ? 'bg-[#0B1930] text-white'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {subj}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select Assessment"
                  value={selectedAssignmentId}
                  onChange={(e) => setSelectedAssignmentId(e.target.value)}
                  className="min-h-[44px] px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  {classAssignments.length === 0 ? (
                    <option value="">
                      No assessments for {selectedSubject === 'All' ? activeClass.name : selectedSubject}
                    </option>
                  ) : (
                    classAssignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.subject ? `${a.subject} · ` : ''}
                        {a.title} ({a.category} · /{a.maxPoints} pts)
                      </option>
                    ))
                  )}
                </select>
                {activeAssignment && (
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {activeAssignment.subject || 'General'} · Weight: {activeAssignment.weight}% · Due{' '}
                    {activeAssignment.dueDate}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={openNewAssignmentModal}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-amber-400" />
                New {selectedSubject !== 'All' ? `${selectedSubject} ` : ''}Assessment
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
            {!activeAssignment ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Create an assessment for {selectedSubject === 'All' ? activeClass.name : selectedSubject} above to begin entering student scores.
              </div>
            ) : visibleStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No students match your search filter.
              </div>
            ) : (
              visibleStudents.map((student) => {
                const draft = scoreDrafts[student.id] ?? { score: '', feedback: '' };
                const numericScore = Number(draft.score);
                const pct =
                  draft.score !== '' && !Number.isNaN(numericScore)
                    ? formatScorePercentage(numericScore, activeAssignment.maxPoints)
                    : null;
                const evaluated = pct !== null ? evaluateThreshold(pct, activeClass.gradingScale) : null;
                const activeSubjectName = activeAssignment.subject || 'General';
                const subjectAvg = computeStudentClassAverage(
                  student.id,
                  activeClass.id,
                  dataset.assignments,
                  dataset.grades,
                  activeSubjectName
                );
                const subjectGrade =
                  subjectAvg.percentage !== null
                    ? evaluateThreshold(subjectAvg.percentage, activeClass.gradingScale)
                    : null;

                return (
                  <div
                    key={student.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-[220px]">
                      <div className="text-sm font-semibold text-slate-900">{student.fullName}</div>
                      <div className="text-xs text-slate-500 font-mono-tabular">
                        {student.studentCode} · {activeSubjectName} Avg:{' '}
                        {subjectAvg.percentage !== null
                          ? `${subjectAvg.percentage}% (${subjectGrade?.label})`
                          : '—'}
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 lg:justify-end">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={activeAssignment.maxPoints}
                          step="0.5"
                          value={draft.score}
                          onChange={(e) =>
                            setScoreDrafts((prev) => ({
                              ...prev,
                              [student.id]: { score: e.target.value, feedback: draft.feedback },
                            }))
                          }
                          placeholder="Score"
                          className="w-20 min-h-[44px] px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg text-right"
                        />
                        <span className="text-xs font-mono-tabular text-slate-500">
                          / {activeAssignment.maxPoints}
                        </span>
                      </div>

                      <div className="min-w-[110px] text-xs font-mono-tabular text-slate-700 px-2">
                        {evaluated ? (
                          <span>
                            {pct}% · <strong className="text-[#0B1930]">{evaluated.label}</strong>
                          </span>
                        ) : (
                          <span className="text-slate-400">Ungraded</span>
                        )}
                      </div>

                      <input
                        type="text"
                        value={draft.feedback}
                        onChange={(e) =>
                          setScoreDrafts((prev) => ({
                            ...prev,
                            [student.id]: { score: draft.score, feedback: e.target.value },
                          }))
                        }
                        placeholder="Teacher feedback..."
                        className="flex-1 min-w-[160px] min-h-[44px] px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />

                      <button
                        onClick={() => handleSaveSingleGrade(student.id, student.parentEmail)}
                        className="min-h-[44px] px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 whitespace-nowrap no-print"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Official Faculty Signature Footer for Printed Attendance / Gradebook Sheets */}
      <div className="print-only print-signature-footer">
        <div className="grid grid-cols-2 gap-12 pt-6 text-xs text-center">
          <div>
            <div className="border-t border-black pt-1 font-semibold">
              Subject Teacher · {activeClass.teacherName}
            </div>
          </div>
          <div>
            <div className="border-t border-black pt-1 font-semibold">
              Wing Coordinator / Principal · SES Rawalakot
            </div>
          </div>
        </div>
      </div>

      {/* New Assessment Modal */}
      {showAssignmentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B1930]">New Assessment · {activeClass.name}</h3>
              <button onClick={() => setShowAssignmentModal(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateNewAssignment} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <select
                  required
                  value={asgSubject}
                  onChange={(e) => setAsgSubject(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-semibold"
                >
                  {classSubjects.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assessment Title</label>
                <input
                  required
                  value={asgTitle}
                  onChange={(e) => setAsgTitle(e.target.value)}
                  placeholder="e.g. Unit 3 Comprehension & Grammar"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={asgCategory}
                    onChange={(e) => setAsgCategory(e.target.value as AssignmentCategory)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="Exam">Exam</option>
                    <option value="Quiz">Quiz</option>
                    <option value="Lab / Practical">Lab / Practical</option>
                    <option value="Homework">Homework</option>
                    <option value="Classwork">Classwork</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Points</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={asgMaxPoints}
                    onChange={(e) => setAsgMaxPoints(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Weight %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={asgWeight}
                    onChange={(e) => setAsgWeight(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAssignmentModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Add Assessment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Class Subjects Modal */}
      {showSubjectsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B1930]">
                Class Subjects · {activeClass.name}
              </h3>
              <button onClick={() => setShowSubjectsModal(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSubjects} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subjects Taught in {activeClass.gradeLevel} (comma-separated)
                </label>
                <textarea
                  rows={3}
                  required
                  value={subjectsDraftText}
                  onChange={(e) => setSubjectsDraftText(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSubjectsModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Update Subjects
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Configurable Grading Scale Modal */}
      {showScaleModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#0B1930]">
                  Configure Grading Scale · {activeClass.code}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize thresholds for {activeClass.name}. Changes recalculate live across Parent &amp; Admin reports.
                </p>
              </div>
              <button onClick={() => setShowScaleModal(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(Object.keys(GRADING_PRESETS) as GradingScaleType[]).map((presetKey) => {
                const preset = GRADING_PRESETS[presetKey];
                const active = scaleDraft.type === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => setScaleDraft(structuredClone(preset.scale))}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-[#0B1930] bg-slate-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#0B1930]">{preset.label}</div>
                    <div className="text-[11px] text-slate-500 mt-1">{preset.description}</div>
                  </button>
                );
              })}
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3">Grade Label</th>
                    <th className="py-2 px-3">Min Score %</th>
                    <th className="py-2 px-3">GPA Value</th>
                    <th className="py-2 px-3">Descriptor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scaleDraft.thresholds.map((t, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        <input
                          value={t.label}
                          onChange={(e) => {
                            const next = [...scaleDraft.thresholds];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setScaleDraft({ ...scaleDraft, thresholds: next });
                          }}
                          className="w-full px-2 py-1 border border-slate-300 rounded font-semibold"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={t.minScore}
                          onChange={(e) => {
                            const next = [...scaleDraft.thresholds];
                            next[idx] = { ...next[idx], minScore: Number(e.target.value) };
                            setScaleDraft({ ...scaleDraft, thresholds: next });
                          }}
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          max={4}
                          step="0.1"
                          value={t.gpaValue}
                          onChange={(e) => {
                            const next = [...scaleDraft.thresholds];
                            next[idx] = { ...next[idx], gpaValue: Number(e.target.value) };
                            setScaleDraft({ ...scaleDraft, thresholds: next });
                          }}
                          className="w-20 px-2 py-1 border border-slate-300 rounded font-mono-tabular"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          value={t.descriptor}
                          onChange={(e) => {
                            const next = [...scaleDraft.thresholds];
                            next[idx] = { ...next[idx], descriptor: e.target.value };
                            setScaleDraft({ ...scaleDraft, thresholds: next });
                          }}
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowScaleModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveScale}
                className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800"
              >
                Apply Grading Scale
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
