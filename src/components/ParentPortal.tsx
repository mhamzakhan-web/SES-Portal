import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Printer,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { SchoolDataset } from '../types/school';
import {
  computeStudentSubjectBreakdown,
  formatScorePercentage,
  getStudentPrimaryClassId,
  GRADING_PRESETS,
} from '../utils/grading';
import { SesCrest } from './SesCrest';

interface ParentPortalProps {
  dataset: SchoolDataset;
  userEmail: string;
  onNavigateMessages: (studentId: string) => void;
}

function getCountdownText(dueDate: string, todayIso: string): { label: string; urgent: boolean } {
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const [dy, dm, dd] = dueDate.split('-').map(Number);
  if (!dy || !dm || !dd) return { label: dueDate, urgent: false };
  const diffDays = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86400000);
  if (diffDays === 0) return { label: 'Today', urgent: true };
  if (diffDays === 1) return { label: 'Tomorrow', urgent: true };
  return { label: `In ${diffDays} days`, urgent: diffDays <= 5 };
}

export const ParentPortal: React.FC<ParentPortalProps> = ({
  dataset,
  userEmail,
  onNavigateMessages,
}) => {
  const linkedStudents = useMemo(() => {
    const exact = dataset.students.filter(
      (s) => s.parentEmail.toLowerCase() === userEmail.toLowerCase()
    );
    return exact.length > 0 ? exact : dataset.students;
  }, [dataset.students, userEmail]);

  const [selectedStudentId, setSelectedStudentId] = useState<string>(linkedStudents[0]?.id ?? '');

  const student = useMemo(
    () => linkedStudents.find((s) => s.id === selectedStudentId) ?? linkedStudents[0],
    [linkedStudents, selectedStudentId]
  );

  const primaryClass = useMemo(() => {
    if (!student) return undefined;
    const primaryCid = getStudentPrimaryClassId(student);
    return dataset.classes.find((c) => c.id === primaryCid);
  }, [student, dataset.classes]);

  const studentAttendance = useMemo(() => {
    if (!student) return [];
    return [...dataset.attendance]
      .filter((a) => a.studentId === student.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [student, dataset.attendance]);

  const attendanceSummary = useMemo(() => {
    const total = studentAttendance.length;
    if (total === 0) return { rate: 100, present: 0, late: 0, absent: 0 };
    const present = studentAttendance.filter((a) => a.status === 'present').length;
    const late = studentAttendance.filter((a) => a.status === 'late').length;
    const absent = studentAttendance.filter((a) => a.status === 'absent').length;
    const excused = studentAttendance.filter((a) => a.status === 'excused').length;
    return {
      rate: Math.round(((present + late + excused) / total) * 100),
      present,
      late,
      absent,
    };
  }, [studentAttendance]);

  const subjectReports = useMemo(() => {
    if (!student || !primaryClass) return [];
    return computeStudentSubjectBreakdown(
      student.id,
      primaryClass,
      dataset.assignments,
      dataset.grades
    );
  }, [student, primaryClass, dataset.assignments, dataset.grades]);

  const overallGpa = useMemo(() => {
    const valid = subjectReports.filter((r) => r.gradeEval !== null).map((r) => r.gradeEval!.gpaValue);
    if (valid.length === 0) return null;
    return (valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(2);
  }, [subjectReports]);

  const gradedSubjectCount = useMemo(
    () => subjectReports.filter((r) => r.gradeEval !== null).length,
    [subjectReports]
  );

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const upcomingAssessments = useMemo(() => {
    if (!student || !primaryClass) return [];
    return dataset.assignments
      .filter((a) => a.classId === primaryClass.id && a.dueDate >= todayIso)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((asg) => ({
        asg,
        cls: primaryClass,
        countdown: getCountdownText(asg.dueDate, todayIso),
      }));
  }, [student, primaryClass, dataset.assignments, todayIso]);

  if (!student) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-600">
        No student progress records available.
      </div>
    );
  }

  return (
    <div className="space-y-6 print-full">
      {/* Official Print Transcript Letterhead */}
      <div className="print-only print-letterhead">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <SesCrest className="w-12 h-12" />
            <div>
              <div className="text-lg font-bold tracking-tight uppercase">
                Skyline Education System (SES)
              </div>
              <div className="text-xs">
                Flagship Campus, Ghazi-e-Millat Road, Rawalakot, AJK · Oxford Junior &amp; FBISE Senior Wing
              </div>
            </div>
          </div>
          <div className="text-right text-xs">
            <div className="font-bold uppercase">Official Student Progress Transcript</div>
            <div className="font-mono-tabular">Issued: {new Date().toISOString().slice(0, 10)}</div>
          </div>
        </div>
      </div>

      {/* Portal Top Header */}
      <div className="bg-[#0B1930] text-white rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 print-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-amber-300 font-medium">
            <ShieldCheck className="w-4 h-4" />
            <span>Verified Parent Progress Portal · Real-Time Academic Record</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{student.fullName}</h1>
          <p className="text-xs text-slate-300">
            {student.studentCode} · {primaryClass?.name ?? student.gradeLevel} · {student.wing}
            {primaryClass?.teacherName ? ` · Class Teacher: ${primaryClass.teacherName}` : ''} · Guardian:{' '}
            {student.parentName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            aria-label="Select Student"
            value={student.id}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="min-h-[40px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-semibold"
          >
            {linkedStudents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} ({s.gradeLevel})
              </option>
            ))}
          </select>

          <button
            onClick={() => onNavigateMessages(student.id)}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-500 transition-colors"
          >
            <MessageSquare className="w-4 h-4" />
            Message Teacher
          </button>

          <button
            onClick={() => window.print()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-[#0B1930] text-xs font-semibold hover:bg-slate-100 transition-colors"
          >
            <Printer className="w-4 h-4" />
            Print Report Card
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Cumulative GPA / Standing</div>
          <div className="mt-2 text-3xl font-bold font-mono-tabular text-[#0B1930]">
            {overallGpa ?? '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Normalized across {gradedSubjectCount} of {subjectReports.length} class subjects
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Attendance Consistency</div>
          <div className="mt-2 text-3xl font-bold font-mono-tabular text-emerald-700">
            {attendanceSummary.rate}%
          </div>
          <div className="text-xs text-slate-600 mt-1 font-mono-tabular">
            {attendanceSummary.present} Present · {attendanceSummary.late} Late · {attendanceSummary.absent} Absent
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Campus Standing</div>
          <div className="mt-2 text-xl font-bold text-[#0B1930] capitalize">{student.status}</div>
          <div className="text-xs text-slate-500 mt-1">Skyline Education System · Rawalakot</div>
        </div>
      </div>

      {/* Upcoming Assessments & Exam Schedule */}
      <section
        aria-label="Upcoming Assessments and Exam Schedule"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden print-card"
      >
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0B1930] flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-600 shrink-0" />
              Upcoming Assessments &amp; Exam Schedule
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Official datesheet &amp; subject tests published by SES Academic Office for {student.fullName}
            </p>
          </div>
          <div className="text-xs font-mono-tabular text-slate-600">
            {upcomingAssessments.length} scheduled {upcomingAssessments.length === 1 ? 'assessment' : 'assessments'}
          </div>
        </div>

        {upcomingAssessments.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No upcoming exams or subject tests are currently scheduled for {student.fullName}.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {upcomingAssessments.map(({ asg, cls, countdown }) => (
              <div
                key={asg.id}
                className="p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-slate-500">
                    {asg.subject || 'General'} · {cls?.name ?? student.gradeLevel} · {cls?.teacherName ?? 'SES Faculty'}
                  </div>
                  <div className="text-sm font-bold text-[#0B1930]">{asg.title}</div>
                  <div className="text-xs text-slate-600 font-mono-tabular">
                    {asg.category} · Max {asg.maxPoints} pts · Term Weight {asg.weight}%
                  </div>
                  {asg.syllabus && (
                    <p className="text-xs text-slate-600 pt-1">
                      <span className="font-medium text-slate-800">Syllabus:</span> {asg.syllabus}
                    </p>
                  )}
                </div>

                <div className="sm:text-right shrink-0 space-y-1">
                  <div className="text-sm font-bold font-mono-tabular text-[#0B1930]">
                    {asg.dueDate}
                  </div>
                  <div
                    className={`text-xs font-mono-tabular font-semibold ${
                      countdown.urgent ? 'text-amber-700' : 'text-slate-600'
                    }`}
                  >
                    {countdown.label}
                    {asg.examTime ? ` · ${asg.examTime}` : ''}
                  </div>
                  <div className="inline-flex items-center sm:justify-end gap-1 text-xs text-slate-500">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{asg.venue || cls?.room || 'Campus Examination Hall'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Real-Time Subject Breakdown */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <h2 className="text-lg font-bold text-[#0B1930]">
            Subject-by-Subject Progress &amp; Assessment Breakdown
          </h2>
          {primaryClass && (
            <span className="text-xs text-slate-500">
              {primaryClass.name} ({primaryClass.code}) · {GRADING_PRESETS[primaryClass.gradingScale.type].label}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {subjectReports.map(({ subject, avg, gradeEval, assignments }) => (
            <div key={subject} className="bg-white border border-slate-200 rounded-xl overflow-hidden print-card">
              <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">
                    {primaryClass?.name ?? student.gradeLevel} · {primaryClass?.teacherName ?? 'SES Faculty'}
                  </div>
                  <h3 className="text-base font-bold text-[#0B1930] mt-0.5">{subject}</h3>
                  <div className="text-xs text-slate-500 mt-1">
                    {assignments.length} {assignments.length === 1 ? 'assessment' : 'assessments'} posted
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold font-mono-tabular text-[#0B1930]">
                    {gradeEval ? gradeEval.label : '—'}
                  </div>
                  <div className="text-xs font-mono-tabular text-amber-700 font-medium">
                    {avg.percentage !== null ? `${avg.percentage}% · ${gradeEval?.descriptor}` : 'No grades yet'}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {assignments.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500">No assessments posted for {subject} yet.</div>
                ) : (
                  assignments.map(({ asg, rec }) => {
                    const pct = rec ? formatScorePercentage(rec.score, asg.maxPoints) : null;
                    return (
                      <div key={asg.id} className="p-4 flex items-start justify-between gap-3 text-sm">
                        <div>
                          <div className="font-medium text-slate-900">{asg.title}</div>
                          <div className="text-xs text-slate-500">
                            {asg.category} · Weight {asg.weight}% · Due {asg.dueDate}
                          </div>
                          {rec?.feedback && (
                            <p className="text-xs text-slate-600 mt-1 italic">“{rec.feedback}”</p>
                          )}
                        </div>
                        <div className="text-right font-mono-tabular shrink-0">
                          {rec ? (
                            <>
                              <div className="font-semibold text-[#0B1930]">
                                {rec.score} / {asg.maxPoints}
                              </div>
                              <div className="text-xs text-slate-500">{pct}%</div>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">Pending</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Attendance Timeline */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-bold text-[#0B1930]">Daily Class Attendance Log</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Synced directly from once-daily homeroom roll calls ({primaryClass?.name ?? student.gradeLevel})
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {studentAttendance.slice(0, 12).map((att) => {
            const cls = dataset.classes.find((c) => c.id === att.classId);
            return (
              <div key={att.id} className="px-5 py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <div className="font-medium text-slate-900">
                    {cls?.name ?? student.gradeLevel}
                  </div>
                  <div className="text-xs text-slate-500 font-mono-tabular">
                    {att.date} {att.note ? `· ${att.note}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold capitalize shrink-0">
                  {att.status === 'present' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                  {att.status === 'late' && <Clock className="w-4 h-4 text-amber-600" />}
                  {att.status === 'absent' && <XCircle className="w-4 h-4 text-red-600" />}
                  <span
                    className={
                      att.status === 'absent'
                        ? 'text-red-700'
                        : att.status === 'late'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }
                  >
                    {att.status}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Official Transcript Signature Footer */}
      <div className="print-only print-signature-footer">
        <div className="grid grid-cols-3 gap-8 pt-6 text-xs text-center">
          <div>
            <div className="border-t border-black pt-1 font-semibold">Class Teacher</div>
          </div>
          <div>
            <div className="border-t border-black pt-1 font-semibold">Controller of Examinations</div>
          </div>
          <div>
            <div className="border-t border-black pt-1 font-semibold">Principal · SES Rawalakot</div>
          </div>
        </div>
      </div>
    </div>
  );
};
