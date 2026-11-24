import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AcademicWing, SchoolClass, SchoolDataset, Student } from '../types/school';
import {
  computeStudentClassAverage,
  evaluateThreshold,
  getClassSubjects,
  getStudentPrimaryClassId,
  GRADING_PRESETS,
} from './grading';

export type AdminPdfReportType = 'roster' | 'grading';

export interface AdminPdfExportOptions {
  reportType: AdminPdfReportType;
  dataset: SchoolDataset;
  wingFilter: 'All' | AcademicWing;
  classFilter: 'All' | string;
  searchTerm?: string;
  includeGuardianContact?: boolean;
  includeSubjectBreakdown?: boolean;
}

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

function sanitizeFilenamePart(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'all'
  );
}

function getFilteredData(options: AdminPdfExportOptions) {
  const { dataset, wingFilter, classFilter, searchTerm = '' } = options;
  const classMap = new Map(dataset.classes.map((c) => [c.id, c]));

  const visibleClasses = dataset.classes.filter(
    (c) => wingFilter === 'All' || c.wing === wingFilter
  );

  const selectedClass: SchoolClass | undefined =
    classFilter !== 'All' ? classMap.get(classFilter) : undefined;

  const q = searchTerm.toLowerCase().trim();
  const students = dataset.students
    .filter((s) => {
      const primaryCid = getStudentPrimaryClassId(s);
      const matchesWing = wingFilter === 'All' || s.wing === wingFilter;
      const matchesClass = classFilter === 'All' || primaryCid === classFilter;
      const clsName = classMap.get(primaryCid)?.name ?? '';
      const matchesSearch =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.gradeLevel.toLowerCase().includes(q) ||
        clsName.toLowerCase().includes(q);
      return matchesWing && matchesClass && matchesSearch;
    })
    .sort((a, b) => {
      const ca = classMap.get(getStudentPrimaryClassId(a))?.code ?? '';
      const cb = classMap.get(getStudentPrimaryClassId(b))?.code ?? '';
      if (ca !== cb) return ca.localeCompare(cb);
      return a.studentCode.localeCompare(b.studentCode);
    });

  return { classMap, visibleClasses, selectedClass, students };
}

function computeStudentMetrics(student: Student, cls: SchoolClass | undefined, dataset: SchoolDataset) {
  const attRecords = dataset.attendance.filter((a) => a.studentId === student.id);
  const presentEquivalent = attRecords.filter(
    (a) => a.status === 'present' || a.status === 'late' || a.status === 'excused'
  ).length;
  const presentCount = attRecords.filter((a) => a.status === 'present').length;
  const absentCount = attRecords.filter((a) => a.status === 'absent').length;
  const lateCount = attRecords.filter((a) => a.status === 'late').length;
  const attendanceRate =
    attRecords.length > 0 ? Math.round((presentEquivalent / attRecords.length) * 100) : 100;

  const primaryCid = getStudentPrimaryClassId(student);
  const avg = primaryCid
    ? computeStudentClassAverage(student.id, primaryCid, dataset.assignments, dataset.grades)
    : { percentage: null, gradedCount: 0, totalAssignments: 0 };

  const threshold =
    avg.percentage !== null && cls ? evaluateThreshold(avg.percentage, cls.gradingScale) : null;

  return {
    attendanceRate,
    attTotal: attRecords.length,
    presentCount,
    absentCount,
    lateCount,
    avgPct: avg.percentage,
    gradedCount: avg.gradedCount,
    totalAssignments: avg.totalAssignments,
    gradeLabel: threshold ? threshold.label : '—',
    gpa: threshold ? threshold.gpaValue.toFixed(2) : '—',
    needsAttention: attendanceRate < 90 || (avg.percentage !== null && avg.percentage < 60),
  };
}

function drawInstitutionalHeader(
  doc: JsPdfWithAutoTable,
  title: string,
  scopeLabel: string,
  issuedDate: string,
  selectedClass?: SchoolClass,
  subjectsList?: string[]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Navy top accent bar
  doc.setFillColor(11, 25, 48);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Left: Institutional identity
  doc.setTextColor(11, 25, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('SKYLINE EDUCATION SYSTEM (SES)', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Flagship Campus, Ghazi-e-Millat Road, Rawalakot, AJK  |  Tel: +92 309 9005197  |  skylineeducation.netlify.app',
    margin,
    19.5
  );

  // Right: Document title & date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(11, 25, 48);
  doc.text(title.toUpperCase(), pageWidth - margin, 13.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Scope: ${scopeLabel}  ·  Issued: ${issuedDate}`, pageWidth - margin, 19.5, {
    align: 'right',
  });

  // Amber hairline divider
  doc.setDrawColor(202, 138, 4);
  doc.setLineWidth(0.7);
  doc.line(margin, 23, pageWidth - margin, 23);

  let nextY = 28;

  if (selectedClass) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    const boxHeight = subjectsList && subjectsList.length > 0 ? 14 : 9;
    doc.roundedRect(margin, nextY - 3, pageWidth - margin * 2, boxHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(11, 25, 48);
    doc.text(
      `Homeroom: ${selectedClass.name} (${selectedClass.code})   ·   Wing: ${selectedClass.wing}   ·   Class Teacher: ${selectedClass.teacherName}   ·   Room: ${selectedClass.room}`,
      margin + 3,
      nextY + 1.5
    );

    if (subjectsList && subjectsList.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      const scaleName = GRADING_PRESETS[selectedClass.gradingScale.type].label;
      doc.text(
        `Curriculum Subjects: ${subjectsList.join(', ')}   ·   Scale: ${scaleName}`,
        margin + 3,
        nextY + 7.5
      );
    }
    nextY += boxHeight + 3;
  }

  return nextY;
}

function drawSummaryStrip(
  doc: JsPdfWithAutoTable,
  startY: number,
  cards: Array<{ label: string; value: string; sub?: string }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const gap = 3;
  const usable = pageWidth - margin * 2 - gap * (cards.length - 1);
  const cardWidth = usable / cards.length;
  const cardHeight = 14;

  cards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 3, startY + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(11, 25, 48);
    doc.text(card.value, x + 3, startY + 10.5);

    if (card.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(card.sub, x + cardWidth - 3, startY + 10.5, { align: 'right' });
    }
  });

  return startY + cardHeight + 5;
}

function drawSignatureFooterAndPageNumbers(
  doc: JsPdfWithAutoTable,
  preparedBy: string,
  verifiedBy: string
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  let finalY = doc.lastAutoTable?.finalY ?? pageHeight - 45;
  if (finalY > pageHeight - 36) {
    doc.addPage();
    finalY = 24;
  }

  const sigY = Math.max(finalY + 18, pageHeight - 28);
  const colW = (pageWidth - margin * 2 - 24) / 3;
  const labels = [
    `Prepared By · ${preparedBy}`,
    `Verified By · ${verifiedBy}`,
    'Approved By · Principal / Director, SES',
  ];

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);

  labels.forEach((lbl, idx) => {
    const x1 = margin + idx * (colW + 12);
    const x2 = x1 + colW;
    doc.line(x1, sigY, x2, sigY);
    doc.text(lbl, (x1 + x2) / 2, sigY + 4.5, { align: 'center' });
  });

  // Page numbers & footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Skyline Education System (SES) · Rawalakot, AJK · Official Academic Record',
      margin,
      pageHeight - 6.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, {
      align: 'right',
    });
  }
}

export function generateAdminPdfReport(options: AdminPdfExportOptions): { fileName: string; rowCount: number } {
  const {
    reportType,
    dataset,
    wingFilter,
    classFilter,
    includeGuardianContact = true,
    includeSubjectBreakdown = true,
  } = options;

  const { classMap, visibleClasses, selectedClass, students } = getFilteredData(options);
  const issuedDate = new Date().toISOString().slice(0, 10);
  const scopeLabel = selectedClass
    ? `${selectedClass.name} (${selectedClass.code})`
    : wingFilter === 'All'
      ? 'All Campus Wings & Classes'
      : wingFilter;

  const classSubjects = selectedClass
    ? getClassSubjects(selectedClass, dataset.assignments)
    : [];

  const useLandscape =
    reportType === 'grading' &&
    Boolean(selectedClass) &&
    includeSubjectBreakdown &&
    classSubjects.length >= 3;

  const doc = new jsPDF({
    orientation: useLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const enriched = students.map((student) => {
    const cls = classMap.get(getStudentPrimaryClassId(student));
    const metrics = computeStudentMetrics(student, cls, dataset);
    return { student, cls, metrics };
  });

  const avgAtt =
    enriched.length > 0
      ? Math.round((enriched.reduce((s, r) => s + r.metrics.attendanceRate, 0) / enriched.length) * 10) / 10
      : 100;
  const gradedScores = enriched
    .map((r) => r.metrics.avgPct)
    .filter((v): v is number => v !== null);
  const meanScore =
    gradedScores.length > 0
      ? Math.round((gradedScores.reduce((s, v) => s + v, 0) / gradedScores.length) * 10) / 10
      : null;
  const watchlistCount = enriched.filter((r) => r.metrics.needsAttention).length;

  const title =
    reportType === 'roster'
      ? 'Official Class Roster & Attendance Report'
      : 'Official Grading & Academic Standing Report';

  let cursorY = drawInstitutionalHeader(
    doc,
    title,
    scopeLabel,
    issuedDate,
    selectedClass,
    classSubjects
  );

  if (reportType === 'roster') {
    const activeCount = enriched.filter((r) => r.student.status === 'active').length;
    cursorY = drawSummaryStrip(doc, cursorY, [
      { label: 'Enrolled Students', value: String(enriched.length), sub: `${activeCount} active` },
      { label: 'Homeroom Classes', value: String(selectedClass ? 1 : visibleClasses.length) },
      { label: 'Mean Attendance', value: `${avgAtt}%`, sub: 'Roll Call Avg' },
      { label: 'Attention Watchlist', value: String(watchlistCount), sub: '<90% att or <60%' },
    ]);

    const headRow = includeGuardianContact
      ? ['#', 'Roll Code', 'Student Name', 'Class / Grade', 'Guardian Name & Email', 'Present / Total', 'Attendance', 'Status']
      : ['#', 'Roll Code', 'Student Name', 'Class / Grade', 'Guardian', 'Present / Total', 'Attendance', 'Status'];

    const bodyRows = enriched.map(({ student, cls, metrics }, idx) => [
      String(idx + 1).padStart(2, '0'),
      student.studentCode,
      student.fullName,
      cls ? `${cls.name} (${cls.code})` : student.gradeLevel,
      includeGuardianContact
        ? `${student.parentName}\n${student.parentEmail}`
        : student.parentName,
      metrics.attTotal > 0 ? `${metrics.presentCount + metrics.lateCount} / ${metrics.attTotal}` : '—',
      `${metrics.attendanceRate}%`,
      metrics.needsAttention ? 'Review Needed' : student.status === 'probation' ? 'Probation' : 'Good Standing',
    ]);

    autoTable(doc, {
      startY: cursorY,
      head: [headRow],
      body:
        bodyRows.length > 0
          ? bodyRows
          : [['—', '—', 'No enrolled students match the selected filter.', '—', '—', '—', '—', '—']],
      theme: 'grid',
      margin: { left: 14, right: 14, bottom: 32 },
      headStyles: {
        fillColor: [11, 25, 48],
        textColor: 255,
        fontSize: 8,
        fontStyle: 'bold',
        cellPadding: 2.5,
      },
      bodyStyles: {
        fontSize: 7.8,
        textColor: [15, 23, 42],
        cellPadding: 2.2,
        valign: 'middle',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { cellWidth: 23, fontStyle: 'bold' },
        5: { halign: 'right', cellWidth: 20 },
        6: { halign: 'right', cellWidth: 19, fontStyle: 'bold' },
        7: { cellWidth: 24 },
      },
    });
  } else {
    // Grading & Academic Standing Report
    cursorY = drawSummaryStrip(doc, cursorY, [
      { label: 'Students Evaluated', value: String(enriched.length), sub: `${gradedScores.length} with marks` },
      { label: 'Weighted Mean Score', value: meanScore !== null ? `${meanScore}%` : '—' },
      { label: 'Mean Attendance', value: `${avgAtt}%` },
      { label: 'Academic Watchlist', value: String(watchlistCount), sub: 'Score <60% or Att <90%' },
    ]);

    if (selectedClass && includeSubjectBreakdown) {
      const headRow = [
        '#',
        'Roll Code',
        'Student Name',
        ...classSubjects,
        'Overall %',
        'Grade',
        'GPA',
        'Att %',
        'Standing',
      ];

      const bodyRows = enriched.map(({ student, metrics }, idx) => {
        const subjectCells = classSubjects.map((subj) => {
          const sAvg = computeStudentClassAverage(
            student.id,
            selectedClass.id,
            dataset.assignments,
            dataset.grades,
            subj
          );
          return sAvg.percentage !== null ? `${sAvg.percentage}%` : '—';
        });

        return [
          String(idx + 1).padStart(2, '0'),
          student.studentCode,
          student.fullName,
          ...subjectCells,
          metrics.avgPct !== null ? `${metrics.avgPct}%` : '—',
          metrics.gradeLabel,
          metrics.gpa,
          `${metrics.attendanceRate}%`,
          metrics.needsAttention ? 'Review' : 'Good',
        ];
      });

      const subjStartIdx = 3;
      const overallIdx = subjStartIdx + classSubjects.length;
      const colStyles: Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number; fontStyle?: 'normal' | 'bold' }> = {
        0: { halign: 'center', cellWidth: 9 },
        1: { cellWidth: 22, fontStyle: 'bold' },
        [overallIdx]: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
        [overallIdx + 1]: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
        [overallIdx + 2]: { halign: 'right', cellWidth: 14 },
        [overallIdx + 3]: { halign: 'right', cellWidth: 15 },
        [overallIdx + 4]: { cellWidth: 17 },
      };
      classSubjects.forEach((_, sIdx) => {
        colStyles[subjStartIdx + sIdx] = { halign: 'right' };
      });

      autoTable(doc, {
        startY: cursorY,
        head: [headRow],
        body:
          bodyRows.length > 0
            ? bodyRows
            : [headRow.map((_, i) => (i === 2 ? 'No students enrolled in this class.' : '—'))],
        theme: 'grid',
        margin: { left: 14, right: 14, bottom: 32 },
        headStyles: {
          fillColor: [11, 25, 48],
          textColor: 255,
          fontSize: 7.5,
          fontStyle: 'bold',
          cellPadding: 2.2,
        },
        bodyStyles: {
          fontSize: 7.5,
          textColor: [15, 23, 42],
          cellPadding: 2,
          valign: 'middle',
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles: colStyles,
      });

      // Append assessment ledger used in the calculation
      const classAssessments = dataset.assignments
        .filter((a) => a.classId === selectedClass.id)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

      if (classAssessments.length > 0) {
        const afterMainY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;
        const pageHeight = doc.internal.pageSize.getHeight();
        let ledgerStartY = afterMainY;
        if (ledgerStartY > pageHeight - 40) {
          doc.addPage();
          ledgerStartY = 18;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(11, 25, 48);
        doc.text('Evaluated Assessments & Exam Schedule Reference', 14, ledgerStartY);

        autoTable(doc, {
          startY: ledgerStartY + 2.5,
          head: [['Subject', 'Assessment Title', 'Type', 'Date', 'Max Marks', 'Weight %']],
          body: classAssessments.map((a) => [
            a.subject || 'General',
            a.title,
            a.category,
            a.dueDate,
            String(a.maxPoints),
            `${a.weight}%`,
          ]),
          theme: 'grid',
          margin: { left: 14, right: 14, bottom: 32 },
          headStyles: {
            fillColor: [51, 65, 85],
            textColor: 255,
            fontSize: 7.5,
            fontStyle: 'bold',
            cellPadding: 2,
          },
          bodyStyles: {
            fontSize: 7.3,
            textColor: [30, 41, 59],
            cellPadding: 1.8,
          },
          columnStyles: {
            4: { halign: 'right', cellWidth: 22 },
            5: { halign: 'right', cellWidth: 20 },
          },
        });
      }
    } else {
      // Campus / Wing multi-class Grading Report
      const headRow = [
        '#',
        'Roll Code',
        'Student Name',
        'Homeroom Class',
        'Graded Items',
        'Attendance',
        'Weighted Avg',
        'Grade',
        'GPA Eq.',
        'Standing',
      ];

      const bodyRows = enriched.map(({ student, cls, metrics }, idx) => [
        String(idx + 1).padStart(2, '0'),
        student.studentCode,
        student.fullName,
        cls ? `${cls.name} (${cls.code})` : student.gradeLevel,
        `${metrics.gradedCount} / ${metrics.totalAssignments}`,
        `${metrics.attendanceRate}%`,
        metrics.avgPct !== null ? `${metrics.avgPct}%` : '—',
        metrics.gradeLabel,
        metrics.gpa,
        metrics.needsAttention ? 'Review Needed' : 'Good Standing',
      ]);

      autoTable(doc, {
        startY: cursorY,
        head: [headRow],
        body:
          bodyRows.length > 0
            ? bodyRows
            : [['—', '—', 'No student grading records match the current filter.', '—', '—', '—', '—', '—', '—', '—']],
        theme: 'grid',
        margin: { left: 14, right: 14, bottom: 32 },
        headStyles: {
          fillColor: [11, 25, 48],
          textColor: 255,
          fontSize: 7.8,
          fontStyle: 'bold',
          cellPadding: 2.3,
        },
        bodyStyles: {
          fontSize: 7.6,
          textColor: [15, 23, 42],
          cellPadding: 2,
          valign: 'middle',
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 8 },
          1: { cellWidth: 22, fontStyle: 'bold' },
          4: { halign: 'right', cellWidth: 20 },
          5: { halign: 'right', cellWidth: 18 },
          6: { halign: 'right', cellWidth: 20, fontStyle: 'bold' },
          7: { halign: 'center', cellWidth: 20 },
          8: { halign: 'right', cellWidth: 14 },
          9: { cellWidth: 23 },
        },
      });

      // Class-wise summary table beneath
      if (visibleClasses.length > 0) {
        const afterMainY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;
        const pageHeight = doc.internal.pageSize.getHeight();
        let summaryStartY = afterMainY;
        if (summaryStartY > pageHeight - 40) {
          doc.addPage();
          summaryStartY = 18;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(11, 25, 48);
        doc.text('Homeroom Class Performance Summary', 14, summaryStartY);

        autoTable(doc, {
          startY: summaryStartY + 2.5,
          head: [['Code', 'Homeroom Class', 'Wing', 'Class Teacher', 'Students', 'Subjects', 'Class Mean %']],
          body: visibleClasses.map((cls) => {
            const clsStudents = dataset.students.filter((s) => getStudentPrimaryClassId(s) === cls.id);
            const scores = clsStudents
              .map((s) => computeStudentClassAverage(s.id, cls.id, dataset.assignments, dataset.grades).percentage)
              .filter((v): v is number => v !== null);
            const clsMean =
              scores.length > 0
                ? `${Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10}%`
                : '—';
            const subjs = getClassSubjects(cls, dataset.assignments);
            return [
              cls.code,
              cls.name,
              cls.wing,
              cls.teacherName,
              String(clsStudents.length),
              String(subjs.length),
              clsMean,
            ];
          }),
          theme: 'grid',
          margin: { left: 14, right: 14, bottom: 32 },
          headStyles: {
            fillColor: [51, 65, 85],
            textColor: 255,
            fontSize: 7.5,
            fontStyle: 'bold',
            cellPadding: 2,
          },
          bodyStyles: {
            fontSize: 7.5,
            textColor: [30, 41, 59],
            cellPadding: 1.9,
          },
          columnStyles: {
            4: { halign: 'right', cellWidth: 16 },
            5: { halign: 'right', cellWidth: 16 },
            6: { halign: 'right', fontStyle: 'bold', cellWidth: 22 },
          },
        });
      }
    }
  }

  drawSignatureFooterAndPageNumbers(
    doc,
    reportType === 'roster' ? 'Academic Office' : 'Controller of Examinations',
    selectedClass ? selectedClass.teacherName : 'Campus Coordinator'
  );

  const scopeSlug = selectedClass
    ? sanitizeFilenamePart(selectedClass.code)
    : sanitizeFilenamePart(wingFilter === 'All' ? 'all-wings' : wingFilter);
  const typeSlug = reportType === 'roster' ? 'class-roster' : 'grading-report';
  const fileName = `ses-${typeSlug}-${scopeSlug}-${issuedDate}.pdf`;

  doc.save(fileName);
  return { fileName, rowCount: enriched.length };
}
