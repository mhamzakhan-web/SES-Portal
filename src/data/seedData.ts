import type { Assignment, AttendanceRecord, GradeRecord, SchoolClass, SchoolDataset, Student } from '../types/school';
import { GRADING_PRESETS } from '../utils/grading';
import { encryptNoteText } from '../utils/crypto';

function formatDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export function getUserScopePrefix(adminUid: string): string {
  const cleaned = adminUid.replace(/[^a-zA-Z0-9]/g, '');
  let hash = 2166136261;
  for (let i = 0; i < adminUid.length; i += 1) {
    hash ^= adminUid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hashHex = (hash >>> 0).toString(36).padStart(6, '0').slice(0, 6);
  const head = (cleaned.slice(0, 6) || 'sesusr').toLowerCase();
  return `u_${head}_${hashHex}`;
}

const GRADE_3_ROSTER: Array<{ name: string; guardian: string }> = [
  { name: 'Zainab Tariq', guardian: 'Tariq Mahmood' },
  { name: 'Hamza Bilal Abbasi', guardian: 'Bilal Abbasi' },
  { name: 'Amina Farooq', guardian: 'Farooq Khan' },
  { name: 'Saadullah Sardar', guardian: 'Naveed Sardar' },
  { name: 'Hoorain Kazmi', guardian: 'Syed Ali Kazmi' },
  { name: 'Ibrahim Aziz', guardian: 'Aziz-ur-Rehman' },
  { name: 'Fatima Noor', guardian: 'Noor-ul-Amin' },
  { name: 'Ayaan Qureshi', guardian: 'Usman Qureshi' },
  { name: 'Maryam Shafiq', guardian: 'Shafiq Ahmed' },
  { name: 'Umar Hayat', guardian: 'Hayatullah Khan' },
  { name: 'Ayesha Siddiqa', guardian: 'Saeed Iqbal' },
  { name: 'Abdullah Javed', guardian: 'Javed Akhtar' },
  { name: 'Khadija Manzoor', guardian: 'Manzoor Hussain' },
  { name: 'Rayyan Mahmood', guardian: 'Mahmood Sultan' },
  { name: 'Sana Tariq', guardian: 'Tariq Rasheed' },
  { name: 'Zayan Khalid', guardian: 'Khalid Mehmood' },
  { name: 'Hira Waqas', guardian: 'Waqas Latif' },
  { name: 'Taha Zubair', guardian: 'Zubair Ahmad' },
  { name: 'Mahnoor Asif', guardian: 'Asif Iqbal' },
  { name: 'Hassan Raza', guardian: 'Razaullah Shah' },
  { name: 'Alishba Naeem', guardian: 'Naeem Akhtar' },
  { name: 'Bilal Arshad', guardian: 'Arshad Mehmood' },
  { name: 'Eshal Kamran', guardian: 'Kamran Latif' },
  { name: 'Moiz Afzal', guardian: 'Afzal Khan' },
  { name: 'Zoya Shakeel', guardian: 'Shakeel Abbasi' },
  { name: 'Fawad Saleem', guardian: 'Saleem Raja' },
  { name: 'Hafsa Nadeem', guardian: 'Nadeem Ashraf' },
  { name: 'Aryan Mushtaq', guardian: 'Mushtaq Ahmad' },
  { name: 'Nimra Zahid', guardian: 'Zahid Hussain' },
  { name: 'Daniyal Bashir', guardian: 'Bashir Ahmed' },
];

export async function buildInitialSesDataset(
  adminUid: string,
  adminName: string,
  adminEmail: string
): Promise<SchoolDataset> {
  const scope = getUserScopePrefix(adminUid);
  const safeAdminEmail = adminEmail && adminEmail.trim().length >= 3 ? adminEmail.trim() : 'skylineeducation.ajk@gmail.com';
  const cls3aId = `${scope}-cls-g3a`;
  const cls7aId = `${scope}-cls-g7a`;
  const cls10SciId = `${scope}-cls-g10sci`;

  const grade3ParentEmails = Array.from(
    new Set([
      safeAdminEmail,
      ...GRADE_3_ROSTER.slice(1).map((_, idx) => `parent.g3.${idx + 2}@example.com`),
    ])
  );

  const grade7ParentEmails = [
    'naveed.sardar.parent@example.com',
    'farhana.abbasi.parent@example.com',
    'kamran.latif.parent@example.com',
    'ayesha.raja.parent@example.com',
  ];

  const grade10ParentEmails = [
    safeAdminEmail,
    'tariq.mahmood.parent@example.com',
    'ayesha.raja.parent@example.com',
    'kamran.latif.parent@example.com',
    'farhana.abbasi.parent@example.com',
  ];

  const classes: Array<Omit<SchoolClass, 'createdAt' | 'updatedAt'>> = [
    {
      id: cls3aId,
      adminUid,
      teacherUid: adminUid,
      teacherName: 'Ms. Hira Tanveer',
      name: 'Grade 3 · Section A',
      code: 'SES-G3A',
      wing: 'Junior Wing (OUP)',
      stream: 'Oxford Primary',
      gradeLevel: 'Grade 3',
      room: 'Junior Block J-03',
      schedule: 'Mon–Fri · 08:00 AM – 01:30 PM',
      gradingScale: structuredClone(GRADING_PRESETS.oup_mastery.scale),
      subjects: ['English', 'Mathematics', 'General Science', 'Urdu', 'Islamiat', 'Social Studies'],
      parentEmails: grade3ParentEmails,
    },
    {
      id: cls7aId,
      adminUid,
      teacherUid: adminUid,
      teacherName: 'Mr. Bilal Rasheed',
      name: 'Grade 7 · Middle Wing',
      code: 'SES-G7A',
      wing: 'Junior Wing (OUP)',
      stream: 'Oxford Middle',
      gradeLevel: 'Grade 7',
      room: 'Junior Block J-11',
      schedule: 'Mon–Fri · 08:00 AM – 01:45 PM',
      gradingScale: structuredClone(GRADING_PRESETS.percentage.scale),
      subjects: ['Mathematics', 'English', 'Science', 'Computer Studies', 'Urdu'],
      parentEmails: grade7ParentEmails,
    },
    {
      id: cls10SciId,
      adminUid,
      teacherUid: adminUid,
      teacherName: 'Prof. Adnan Abbasi',
      name: 'Grade 10 · SSC Science',
      code: 'SES-G10-SCI',
      wing: 'Senior Wing (FBISE)',
      stream: 'SSC Science',
      gradeLevel: 'Grade 10',
      room: 'Senior Block S-02',
      schedule: 'Mon–Sat · 08:00 AM – 02:00 PM',
      gradingScale: structuredClone(GRADING_PRESETS.fbise_letter.scale),
      subjects: ['Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'English'],
      parentEmails: grade10ParentEmails,
    },
  ];

  const students: Array<Omit<Student, 'createdAt' | 'updatedAt'>> = [
    ...GRADE_3_ROSTER.map((entry, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const isPrimaryLinked = idx === 0;
      return {
        id: `${scope}-stu-g3-${num}`,
        adminUid,
        fullName: entry.name,
        studentCode: `SES-G3-${num}`,
        wing: 'Junior Wing (OUP)' as const,
        gradeLevel: 'Grade 3',
        stream: 'Oxford Primary',
        parentName: isPrimaryLinked ? adminName || entry.guardian : entry.guardian,
        parentEmail: isPrimaryLinked ? safeAdminEmail : `parent.g3.${idx + 1}@example.com`,
        classId: cls3aId,
        classIds: [cls3aId],
        teacherUids: [adminUid],
        status: idx === 29 ? ('probation' as const) : ('active' as const),
      };
    }),
    {
      id: `${scope}-stu-g7-01`,
      adminUid,
      fullName: 'Ayaan Sardar',
      studentCode: 'SES-G7-01',
      wing: 'Junior Wing (OUP)',
      gradeLevel: 'Grade 7',
      stream: 'Oxford Middle',
      parentName: 'Naveed Sardar',
      parentEmail: 'naveed.sardar.parent@example.com',
      classId: cls7aId,
      classIds: [cls7aId],
      teacherUids: [adminUid],
      status: 'active',
    },
    {
      id: `${scope}-stu-g7-02`,
      adminUid,
      fullName: 'Emaan Ashraf',
      studentCode: 'SES-G7-02',
      wing: 'Junior Wing (OUP)',
      gradeLevel: 'Grade 7',
      stream: 'Oxford Middle',
      parentName: 'Farhana Abbasi',
      parentEmail: 'farhana.abbasi.parent@example.com',
      classId: cls7aId,
      classIds: [cls7aId],
      teacherUids: [adminUid],
      status: 'active',
    },
    {
      id: `${scope}-stu-g10-01`,
      adminUid,
      fullName: 'Eman Farhana Abbasi',
      studentCode: 'SES-G10-01',
      wing: 'Senior Wing (FBISE)',
      gradeLevel: 'Grade 10',
      stream: 'SSC Science',
      parentName: adminName || 'Farhana Abbasi',
      parentEmail: safeAdminEmail,
      classId: cls10SciId,
      classIds: [cls10SciId],
      teacherUids: [adminUid],
      status: 'active',
    },
    {
      id: `${scope}-stu-g10-02`,
      adminUid,
      fullName: 'Saadullah Khan',
      studentCode: 'SES-G10-02',
      wing: 'Senior Wing (FBISE)',
      gradeLevel: 'Grade 10',
      stream: 'SSC Science',
      parentName: 'Tariq Mahmood',
      parentEmail: 'tariq.mahmood.parent@example.com',
      classId: cls10SciId,
      classIds: [cls10SciId],
      teacherUids: [adminUid],
      status: 'active',
    },
    {
      id: `${scope}-stu-g10-03`,
      adminUid,
      fullName: 'Maryam Raja',
      studentCode: 'SES-G10-03',
      wing: 'Senior Wing (FBISE)',
      gradeLevel: 'Grade 10',
      stream: 'SSC Science',
      parentName: 'Ayesha Raja',
      parentEmail: 'ayesha.raja.parent@example.com',
      classId: cls10SciId,
      classIds: [cls10SciId],
      teacherUids: [adminUid],
      status: 'active',
    },
    {
      id: `${scope}-stu-g10-04`,
      adminUid,
      fullName: 'Daniyal Latif',
      studentCode: 'SES-G10-04',
      wing: 'Senior Wing (FBISE)',
      gradeLevel: 'Grade 10',
      stream: 'SSC Science',
      parentName: 'Kamran Latif',
      parentEmail: 'kamran.latif.parent@example.com',
      classId: cls10SciId,
      classIds: [cls10SciId],
      teacherUids: [adminUid],
      status: 'probation',
    },
  ];

  const asgG3Eng1Id = `${scope}-asg-g3-eng-1`;
  const asgG3Math1Id = `${scope}-asg-g3-math-1`;
  const asgG3Sci1Id = `${scope}-asg-g3-sci-1`;
  const asgG3Urdu1Id = `${scope}-asg-g3-urdu-1`;
  const asgG7Math1Id = `${scope}-asg-g7-math-1`;
  const asgG7Sci1Id = `${scope}-asg-g7-sci-1`;
  const asgG10Phy1Id = `${scope}-asg-g10-phy-1`;
  const asgG10Chem1Id = `${scope}-asg-g10-chem-1`;

  const assignments: Array<Omit<Assignment, 'createdAt' | 'updatedAt'>> = [
    // Grade 3 Section A subjects
    {
      id: asgG3Eng1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls3aId,
      subject: 'English',
      title: 'Oxford Reading & Phonics Assessment',
      category: 'Classwork',
      maxPoints: 50,
      weight: 40,
      dueDate: formatDateOffset(-4),
      parentEmails: grade3ParentEmails,
    },
    {
      id: `${scope}-asg-g3-eng-exam`,
      adminUid,
      teacherUid: adminUid,
      classId: cls3aId,
      subject: 'English',
      title: 'Term 1 Oxford English & Grammar Exam',
      category: 'Exam',
      maxPoints: 100,
      weight: 60,
      dueDate: formatDateOffset(3),
      examTime: '09:00 AM – 11:00 AM',
      venue: 'Junior Block J-03',
      syllabus: 'OUP Units 1–5, Comprehension & Sentence Writing',
      parentEmails: grade3ParentEmails,
    },
    {
      id: asgG3Math1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls3aId,
      subject: 'Mathematics',
      title: 'Multiplication Tables & Word Problems Quiz',
      category: 'Quiz',
      maxPoints: 50,
      weight: 50,
      dueDate: formatDateOffset(-2),
      parentEmails: grade3ParentEmails,
    },
    {
      id: `${scope}-asg-g3-math-exam`,
      adminUid,
      teacherUid: adminUid,
      classId: cls3aId,
      subject: 'Mathematics',
      title: 'Mid-Term Mathematics Written Paper',
      category: 'Exam',
      maxPoints: 100,
      weight: 50,
      dueDate: formatDateOffset(5),
      examTime: '09:00 AM – 11:00 AM',
      venue: 'Junior Block J-03',
      syllabus: '3-Digit Addition, Subtraction, Fractions & Time',
      parentEmails: grade3ParentEmails,
    },
    {
      id: asgG3Sci1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls3aId,
      subject: 'General Science',
      title: 'Living Things & Habitats Project',
      category: 'Classwork',
      maxPoints: 40,
      weight: 100,
      dueDate: formatDateOffset(-1),
      parentEmails: grade3ParentEmails,
    },
    {
      id: asgG3Urdu1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls3aId,
      subject: 'Urdu',
      title: 'Imla & Nazm Recitation Evaluation',
      category: 'Quiz',
      maxPoints: 30,
      weight: 100,
      dueDate: formatDateOffset(-3),
      parentEmails: grade3ParentEmails,
    },
    // Grade 7 subjects
    {
      id: asgG7Math1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls7aId,
      subject: 'Mathematics',
      title: 'Linear Equations & Algebraic Reasoning Quiz',
      category: 'Quiz',
      maxPoints: 50,
      weight: 50,
      dueDate: formatDateOffset(-3),
      parentEmails: grade7ParentEmails,
    },
    {
      id: asgG7Sci1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls7aId,
      subject: 'Science',
      title: 'Cell Structure & Plant Transport Practical',
      category: 'Lab / Practical',
      maxPoints: 50,
      weight: 100,
      dueDate: formatDateOffset(-1),
      parentEmails: grade7ParentEmails,
    },
    // Grade 10 SSC Science subjects
    {
      id: asgG10Phy1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      subject: 'Physics',
      title: 'FBISE Send-Up Mock: Electrostatics & Optics',
      category: 'Exam',
      maxPoints: 75,
      weight: 60,
      dueDate: formatDateOffset(-2),
      parentEmails: grade10ParentEmails,
    },
    {
      id: `${scope}-asg-g10-phy-preboard`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      subject: 'Physics',
      title: 'FBISE SSC-II Pre-Board Physics Paper',
      category: 'Exam',
      maxPoints: 75,
      weight: 40,
      dueDate: formatDateOffset(6),
      examTime: '08:45 AM – 11:45 AM',
      venue: 'Senior Exam Block Hall S-01',
      syllabus: 'Ch 10–16: Waves, Geometrical Optics & Current Electricity',
      parentEmails: grade10ParentEmails,
    },
    {
      id: asgG10Chem1Id,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      subject: 'Chemistry',
      title: 'Chemical Equilibrium & Acids-Bases Test',
      category: 'Quiz',
      maxPoints: 50,
      weight: 100,
      dueDate: formatDateOffset(-1),
      parentEmails: grade10ParentEmails,
    },
    {
      id: `${scope}-asg-g10-cs-practical`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      subject: 'Computer Science',
      title: 'SSC-II C Programming & Logic Lab Exam',
      category: 'Lab / Practical',
      maxPoints: 50,
      weight: 100,
      dueDate: formatDateOffset(9),
      examTime: '11:30 AM – 01:00 PM',
      venue: 'Computing Lab C-01',
      syllabus: 'Conditional Statements, Loops & Functions in C',
      parentEmails: grade10ParentEmails,
    },
  ];

  const grades: Array<Omit<GradeRecord, 'createdAt' | 'updatedAt'>> = [];

  // Populate realistic marks for first 12 Grade 3 students across completed subjects
  students
    .filter((s) => s.classId === cls3aId)
    .forEach((stu, idx) => {
      if (idx < 12) {
        const engScore = 36 + ((idx * 3) % 14);
        const mathScore = 34 + ((idx * 4) % 15);
        const sciScore = 29 + ((idx * 3) % 11);
        const urduScore = 22 + ((idx * 2) % 8);
        const stuNum = String(idx + 1).padStart(2, '0');
        grades.push(
          {
            id: `grd-${scope}-g3-eng-${stuNum}`,
            adminUid,
            teacherUid: adminUid,
            classId: cls3aId,
            studentId: stu.id,
            assignmentId: asgG3Eng1Id,
            parentEmail: stu.parentEmail,
            score: Math.min(50, engScore),
            feedback: engScore >= 44 ? 'Exceeding OUP Grade 3 reading fluency.' : 'Good comprehension.',
          },
          {
            id: `grd-${scope}-g3-math-${stuNum}`,
            adminUid,
            teacherUid: adminUid,
            classId: cls3aId,
            studentId: stu.id,
            assignmentId: asgG3Math1Id,
            parentEmail: stu.parentEmail,
            score: Math.min(50, mathScore),
            feedback: mathScore >= 42 ? 'Accurate problem steps.' : 'Review multiplication word problems.',
          },
          {
            id: `grd-${scope}-g3-sci-${stuNum}`,
            adminUid,
            teacherUid: adminUid,
            classId: cls3aId,
            studentId: stu.id,
            assignmentId: asgG3Sci1Id,
            parentEmail: stu.parentEmail,
            score: Math.min(40, sciScore),
            feedback: 'Clear habitat observation chart.',
          },
          {
            id: `grd-${scope}-g3-urdu-${stuNum}`,
            adminUid,
            teacherUid: adminUid,
            classId: cls3aId,
            studentId: stu.id,
            assignmentId: asgG3Urdu1Id,
            parentEmail: stu.parentEmail,
            score: Math.min(30, urduScore),
            feedback: 'Neat Urdu handwriting.',
          }
        );
      }
    });

  // Grade 7 & Grade 10 marks
  grades.push(
    {
      id: `grd-${scope}-g7-math-1`,
      adminUid,
      teacherUid: adminUid,
      classId: cls7aId,
      studentId: `${scope}-stu-g7-01`,
      assignmentId: asgG7Math1Id,
      parentEmail: 'naveed.sardar.parent@example.com',
      score: 41,
      feedback: 'Strong algebraic reasoning.',
    },
    {
      id: `grd-${scope}-g7-sci-1`,
      adminUid,
      teacherUid: adminUid,
      classId: cls7aId,
      studentId: `${scope}-stu-g7-02`,
      assignmentId: asgG7Sci1Id,
      parentEmail: 'farhana.abbasi.parent@example.com',
      score: 46,
      feedback: 'Thorough microscope diagram.',
    },
    {
      id: `grd-${scope}-g10-phy-1`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      studentId: `${scope}-stu-g10-01`,
      assignmentId: asgG10Phy1Id,
      parentEmail: safeAdminEmail,
      score: 68,
      feedback: 'Excellent ray diagrams and numericals.',
    },
    {
      id: `grd-${scope}-g10-chem-1`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      studentId: `${scope}-stu-g10-01`,
      assignmentId: asgG10Chem1Id,
      parentEmail: safeAdminEmail,
      score: 45,
      feedback: 'Top FBISE chemistry standing.',
    },
    {
      id: `grd-${scope}-g10-phy-2`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      studentId: `${scope}-stu-g10-02`,
      assignmentId: asgG10Phy1Id,
      parentEmail: 'tariq.mahmood.parent@example.com',
      score: 56,
      feedback: 'Solid theory; double-check SI unit conversions.',
    },
    {
      id: `grd-${scope}-g10-phy-3`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      studentId: `${scope}-stu-g10-03`,
      assignmentId: asgG10Phy1Id,
      parentEmail: 'ayesha.raja.parent@example.com',
      score: 64,
      feedback: 'Very strong conceptual answers.',
    },
    {
      id: `grd-${scope}-g10-phy-4`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      studentId: `${scope}-stu-g10-04`,
      assignmentId: asgG10Phy1Id,
      parentEmail: 'kamran.latif.parent@example.com',
      score: 38,
      feedback: 'Needs extra afternoon physics clinic.',
    },
    {
      id: `grd-${scope}-g10-chem-4`,
      adminUid,
      teacherUid: adminUid,
      classId: cls10SciId,
      studentId: `${scope}-stu-g10-04`,
      assignmentId: asgG10Chem1Id,
      parentEmail: 'kamran.latif.parent@example.com',
      score: 26,
      feedback: 'Review balancing chemical equations.',
    }
  );

  // Generate 7-day once-daily homeroom attendance per student
  const attendance: Array<Omit<AttendanceRecord, 'createdAt' | 'updatedAt'>> = [];
  const days = [-6, -5, -4, -3, -2, -1, 0];
  for (const offset of days) {
    const date = formatDateOffset(offset);
    students.forEach((student, sIdx) => {
      const classId = student.classId || student.classIds[0];
      let status: 'present' | 'late' | 'absent' | 'excused' = 'present';
      if (student.id === `${scope}-stu-g10-04` && offset % 2 === 0) {
        status = offset === 0 ? 'absent' : 'late';
      } else if (student.id === `${scope}-stu-g3-30` && (offset === -2 || offset === 0)) {
        status = offset === 0 ? 'absent' : 'late';
      } else if (sIdx % 11 === 4 && offset === -1) {
        status = 'late';
      } else if (sIdx % 13 === 7 && offset === -3) {
        status = 'excused';
      }
      attendance.push({
        id: `att-${classId}-${student.id}-${date}`,
        adminUid,
        teacherUid: adminUid,
        classId,
        studentId: student.id,
        parentEmail: student.parentEmail,
        date,
        status,
        note:
          status === 'absent'
            ? 'Unexcused morning assembly absence'
            : status === 'late'
              ? 'Arrived 10 mins after morning assembly'
              : '',
      });
    });
  }

  const messages = [
    {
      id: `${scope}-msg-1`,
      adminUid,
      senderUid: adminUid,
      senderName: 'Prof. Adnan Abbasi',
      senderRole: 'teacher' as const,
      recipientEmail: safeAdminEmail,
      studentId: `${scope}-stu-g10-01`,
      studentName: 'Eman Farhana Abbasi',
      subject: 'Grade 10 Physics & Chemistry Progress Update',
      body: 'Assalam-o-Alaikum, Eman scored 68/75 in the Physics Send-Up mock and 45/50 in Chemistry. She is well prepared for the upcoming FBISE SSC-II Pre-Board papers.',
      read: false,
    },
    {
      id: `${scope}-msg-2`,
      adminUid,
      senderUid: adminUid,
      senderName: 'Ms. Hira Tanveer',
      senderRole: 'teacher' as const,
      recipientEmail: safeAdminEmail,
      studentId: `${scope}-stu-g3-01`,
      studentName: 'Zainab Tariq',
      subject: 'Grade 3 Section A · Term 1 Readiness',
      body: 'Zainab is doing wonderfully across English, Mathematics, and Science in Grade 3. Please note the upcoming Term 1 English Exam date posted on your Parent Portal.',
      read: true,
    },
    {
      id: `${scope}-msg-3`,
      adminUid,
      senderUid: adminUid,
      senderName: 'Prof. Adnan Abbasi',
      senderRole: 'teacher' as const,
      recipientEmail: 'kamran.latif.parent@example.com',
      studentId: `${scope}-stu-g10-04`,
      studentName: 'Daniyal Latif',
      subject: 'Grade 10 Attendance & Remedial Clinic',
      body: 'Respected parent, Daniyal has missed morning roll call twice this week. Please encourage regular attendance before the Physics Pre-Board paper.',
      read: false,
    },
  ];

  const allAudienceEmails = Array.from(new Set([...grade3ParentEmails, ...grade7ParentEmails, ...grade10ParentEmails]));

  const announcements = [
    {
      id: `${scope}-ann-1`,
      adminUid,
      authorUid: adminUid,
      authorName: 'Lt. Col (R) Saeed Ahmad · Director',
      wing: 'All Campus' as const,
      title: 'Parent-Teacher Conference & Term 1 Datesheet — Rawalakot Campus',
      body: 'Parents are invited to Flagship Campus, Ghazi-e-Millat Road this Saturday (09:00 AM – 01:30 PM) to review class-wise Term 1 attendance and subject progress reports.',
      priority: 'important' as const,
      audienceEmails: allAudienceEmails,
    },
    {
      id: `${scope}-ann-2`,
      adminUid,
      authorUid: adminUid,
      authorName: 'Hamza Saeed · CEO',
      wing: 'Senior Wing (FBISE)' as const,
      title: 'FBISE Grade 10 Science Pre-Board Practical Schedule',
      body: 'All Grade 10 SSC Science students must submit Physics and Computer Science practical notebooks in Senior Block S-02 by Thursday.',
      priority: 'important' as const,
      audienceEmails: grade10ParentEmails,
    },
    {
      id: `${scope}-ann-3`,
      adminUid,
      authorUid: adminUid,
      authorName: 'Junior Wing Coordinator',
      wing: 'Junior Wing (OUP)' as const,
      title: 'Grade 3 & Grade 7 Oxford Reading Week',
      body: 'Junior Wing classes will hold daily Oxford reading stations and Mathematics fluency activities throughout this week.',
      priority: 'normal' as const,
      audienceEmails: [...grade3ParentEmails, ...grade7ParentEmails],
    },
  ];

  const sampleEncrypted = await encryptNoteText(
    'Student carries emergency Ventolin inhaler with Grade 10 Coordinator; parent signed medical consent form on file for outdoor PE periods.',
    'skyline2026'
  );

  const encryptedNotes = [
    {
      id: `${scope}-enc-1`,
      adminUid,
      authorUid: adminUid,
      studentId: `${scope}-stu-g10-04`,
      studentName: 'Daniyal Latif',
      category: 'Medical' as const,
      ciphertext: sampleEncrypted.ciphertext,
      iv: sampleEncrypted.iv,
      salt: sampleEncrypted.salt,
    },
  ];

  return {
    classes,
    students,
    assignments,
    grades,
    attendance,
    messages,
    announcements,
    encryptedNotes,
    backups: [],
  };
}
