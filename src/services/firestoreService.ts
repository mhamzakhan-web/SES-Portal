import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Announcement,
  Assignment,
  AttendanceRecord,
  CloudBackup,
  EncryptedNote,
  GradeRecord,
  GradingScale,
  Message,
  SchoolClass,
  SchoolDataset,
  Student,
  UserProfile,
} from '../types/school';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  if (!cleaned || !ID_REGEX.test(cleaned)) {
    return `id-${Date.now()}`;
  }
  return cleaned;
}

export function clampText(val: string | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export async function upsertUserProfile(profile: Omit<UserProfile, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `users/${profile.uid}`;
  const ref = doc(db, 'users', profile.uid);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        displayName: clampText(profile.displayName, 120) || 'SES Member',
        wing: clampText(profile.wing || 'All Campus', 80),
        linkedStudentIds: (profile.linkedStudentIds ?? []).slice(0, 10),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: sanitizeId(profile.uid),
        displayName: clampText(profile.displayName, 120) || 'SES Member',
        email: clampText(profile.email, 160),
        role: profile.role,
        wing: clampText(profile.wing || 'All Campus', 80),
        linkedStudentIds: (profile.linkedStudentIds ?? []).slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeWorkspaceCollections(
  uid: string,
  onUpdate: (partial: Partial<SchoolDataset>) => void
): Unsubscribe[] {
  const unsubs: Unsubscribe[] = [];

  const attach = <T>(
    colName: keyof SchoolDataset,
    field: string,
    op: '==' | 'array-contains',
    value: string
  ) => {
    const q = query(collection(db, colName), where(field, op, value));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as T[];
        onUpdate({ [colName]: items } as Partial<SchoolDataset>);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, colName);
      }
    );
    unsubs.push(unsub);
  };

  attach<SchoolClass>('classes', 'adminUid', '==', uid);
  attach<Student>('students', 'adminUid', '==', uid);
  attach<Assignment>('assignments', 'adminUid', '==', uid);
  attach<GradeRecord>('grades', 'adminUid', '==', uid);
  attach<AttendanceRecord>('attendance', 'adminUid', '==', uid);
  attach<Message>('messages', 'adminUid', '==', uid);
  attach<Announcement>('announcements', 'adminUid', '==', uid);
  attach<EncryptedNote>('encryptedNotes', 'adminUid', '==', uid);
  attach<CloudBackup>('backups', 'adminUid', '==', uid);

  return unsubs;
}

export async function checkIfWorkspaceHasData(uid: string): Promise<boolean> {
  try {
    const snap = await getDocs(query(collection(db, 'classes'), where('adminUid', '==', uid)));
    return !snap.empty;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'classes');
  }
}

export async function seedDatasetToFirestore(dataset: SchoolDataset): Promise<void> {
  type SeedOp = { col: string; id: string; data: Record<string, unknown> };
  const commitStage = async (stageName: string, ops: SeedOp[]) => {
    if (ops.length === 0) return;
    const chunkSize = 380;
    try {
      for (let i = 0; i < ops.length; i += chunkSize) {
        const batch = writeBatch(db);
        const slice = ops.slice(i, i + chunkSize);
        for (const item of slice) {
          batch.set(doc(db, item.col, sanitizeId(item.id)), {
            ...item.data,
            id: sanitizeId(item.id),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `seedDataset/${stageName}`);
    }
  };

  // Ordered dependency stages so Firestore Security Rules `exists()` checks on parent classes/students pass cleanly
  await commitStage(
    'classes',
    dataset.classes.map((c) => ({ col: 'classes', id: c.id, data: { ...c } }))
  );

  await commitStage(
    'students',
    dataset.students.map((s) => ({ col: 'students', id: s.id, data: { ...s } }))
  );

  await commitStage('assignments_announcements', [
    ...dataset.assignments.map((a) => ({ col: 'assignments', id: a.id, data: { ...a } })),
    ...dataset.announcements.map((ann) => ({ col: 'announcements', id: ann.id, data: { ...ann } })),
  ]);

  await commitStage('records', [
    ...dataset.grades.map((g) => ({ col: 'grades', id: g.id, data: { ...g } })),
    ...dataset.attendance.map((att) => ({ col: 'attendance', id: att.id, data: { ...att } })),
    ...dataset.messages.map((m) => ({ col: 'messages', id: m.id, data: { ...m } })),
    ...dataset.encryptedNotes.map((note) => ({ col: 'encryptedNotes', id: note.id, data: { ...note } })),
  ]);
}

export async function saveClassGradingScale(classId: string, gradingScale: GradingScale): Promise<void> {
  const cleanId = sanitizeId(classId);
  try {
    await updateDoc(doc(db, 'classes', cleanId), {
      gradingScale,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classes/${cleanId}`);
  }
}

export async function updateSchoolClassSubjects(classId: string, subjects: string[]): Promise<void> {
  const cleanId = sanitizeId(classId);
  const cleanSubjects = Array.from(new Set(subjects.map((s) => clampText(s, 60)).filter(Boolean))).slice(0, 20);
  if (cleanSubjects.length === 0) return;
  try {
    await updateDoc(doc(db, 'classes', cleanId), {
      subjects: cleanSubjects,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classes/${cleanId}`);
  }
}

export async function createSchoolClass(cls: Omit<SchoolClass, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cleanId = sanitizeId(cls.id);
  const cleanSubjects = Array.from(
    new Set((cls.subjects ?? ['English', 'Mathematics', 'Science']).map((s) => clampText(s, 60)).filter(Boolean))
  ).slice(0, 20);
  try {
    await setDoc(doc(db, 'classes', cleanId), {
      ...cls,
      id: cleanId,
      name: clampText(cls.name, 120),
      code: clampText(cls.code, 32),
      teacherName: clampText(cls.teacherName, 120),
      gradeLevel: clampText(cls.gradeLevel, 40),
      stream: clampText(cls.stream, 64),
      room: clampText(cls.room, 40),
      schedule: clampText(cls.schedule, 80),
      subjects: cleanSubjects.length > 0 ? cleanSubjects : ['General'],
      parentEmails: (cls.parentEmails ?? []).slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `classes/${cleanId}`);
  }
}

export async function createStudent(student: Omit<Student, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cleanId = sanitizeId(student.id);
  const primaryClassId = sanitizeId(student.classId || student.classIds[0] || '');
  const rawEmail = clampText(student.parentEmail, 160);
  const safeParentEmail = rawEmail.length >= 3 ? rawEmail : 'guardian@example.com';
  try {
    await setDoc(doc(db, 'students', cleanId), {
      ...student,
      id: cleanId,
      fullName: clampText(student.fullName, 120) || 'Student',
      studentCode: clampText(student.studentCode, 32) || cleanId.slice(0, 16),
      gradeLevel: clampText(student.gradeLevel, 40) || 'Grade 1',
      stream: clampText(student.stream, 64),
      parentName: clampText(student.parentName, 120) || 'Guardian',
      parentEmail: safeParentEmail,
      classId: primaryClassId,
      classIds: primaryClassId ? [primaryClassId] : student.classIds.slice(0, 20),
      teacherUids: student.teacherUids.slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `students/${cleanId}`);
  }
}

export async function createStudentsBatch(
  students: Array<Omit<Student, 'createdAt' | 'updatedAt'>>,
  classId?: string,
  classParentEmails?: string[]
): Promise<void> {
  try {
    const chunkSize = 380;
    for (let i = 0; i < students.length; i += chunkSize) {
      const batch = writeBatch(db);
      const slice = students.slice(i, i + chunkSize);
      for (const student of slice) {
        const cleanId = sanitizeId(student.id);
        const primaryClassId = sanitizeId(student.classId || student.classIds[0] || classId || '');
        const rawEmail = clampText(student.parentEmail, 160);
        const safeParentEmail = rawEmail.length >= 3 ? rawEmail : 'guardian@example.com';
        batch.set(doc(db, 'students', cleanId), {
          ...student,
          id: cleanId,
          fullName: clampText(student.fullName, 120) || 'Student',
          studentCode: clampText(student.studentCode, 32) || cleanId.slice(0, 16),
          gradeLevel: clampText(student.gradeLevel, 40) || 'Grade 1',
          stream: clampText(student.stream, 64),
          parentName: clampText(student.parentName, 120) || 'Guardian',
          parentEmail: safeParentEmail,
          classId: primaryClassId,
          classIds: primaryClassId ? [primaryClassId] : [],
          teacherUids: student.teacherUids.slice(0, 20),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (i === 0 && classId && classParentEmails) {
        const safeEmails = classParentEmails
          .map((e) => clampText(e, 160))
          .filter((e) => e.length >= 3)
          .slice(0, 120);
        batch.update(doc(db, 'classes', sanitizeId(classId)), {
          parentEmails: safeEmails,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'studentsBatch');
  }
}

export async function createAssignment(assignment: Omit<Assignment, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cleanId = sanitizeId(assignment.id);
  try {
    await setDoc(doc(db, 'assignments', cleanId), {
      ...assignment,
      id: cleanId,
      subject: clampText(assignment.subject || 'General', 60),
      title: clampText(assignment.title, 140),
      dueDate: clampText(assignment.dueDate, 32),
      examTime: clampText(assignment.examTime, 40),
      venue: clampText(assignment.venue, 80),
      syllabus: clampText(assignment.syllabus, 300),
      parentEmails: (assignment.parentEmails ?? []).slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `assignments/${cleanId}`);
  }
}

export async function updateAssignment(
  assignmentId: string,
  updates: Partial<
    Pick<
      Assignment,
      'classId' | 'subject' | 'title' | 'category' | 'maxPoints' | 'weight' | 'dueDate' | 'examTime' | 'venue' | 'syllabus'
    >
  >
): Promise<void> {
  const cleanId = sanitizeId(assignmentId);
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.classId !== undefined) payload.classId = sanitizeId(updates.classId);
    if (updates.subject !== undefined) payload.subject = clampText(updates.subject || 'General', 60);
    if (updates.title !== undefined) payload.title = clampText(updates.title, 140);
    if (updates.category !== undefined) payload.category = updates.category;
    if (updates.maxPoints !== undefined) payload.maxPoints = Math.min(1000, Math.max(1, Number(updates.maxPoints) || 100));
    if (updates.weight !== undefined) payload.weight = Math.min(100, Math.max(0, Number(updates.weight) || 0));
    if (updates.dueDate !== undefined) payload.dueDate = clampText(updates.dueDate, 32);
    if (updates.examTime !== undefined) payload.examTime = clampText(updates.examTime, 40);
    if (updates.venue !== undefined) payload.venue = clampText(updates.venue, 80);
    if (updates.syllabus !== undefined) payload.syllabus = clampText(updates.syllabus, 300);

    await updateDoc(doc(db, 'assignments', cleanId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `assignments/${cleanId}`);
  }
}

export async function deleteAssignment(assignmentId: string): Promise<void> {
  const cleanId = sanitizeId(assignmentId);
  try {
    await deleteDoc(doc(db, 'assignments', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `assignments/${cleanId}`);
  }
}

export async function upsertGradeRecord(grade: Omit<GradeRecord, 'createdAt' | 'updatedAt'>, exists: boolean): Promise<void> {
  const cleanId = sanitizeId(grade.id);
  try {
    if (exists) {
      await updateDoc(doc(db, 'grades', cleanId), {
        score: Math.min(1000, Math.max(0, Number(grade.score) || 0)),
        feedback: clampText(grade.feedback, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'grades', cleanId), {
        ...grade,
        id: cleanId,
        score: Math.min(1000, Math.max(0, Number(grade.score) || 0)),
        feedback: clampText(grade.feedback, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `grades/${cleanId}`);
  }
}

export async function saveAttendanceBatch(
  records: Array<{ record: Omit<AttendanceRecord, 'createdAt' | 'updatedAt'>; exists: boolean }>
): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const item of records) {
      const cleanId = sanitizeId(item.record.id);
      const ref = doc(db, 'attendance', cleanId);
      if (item.exists) {
        batch.update(ref, {
          status: item.record.status,
          note: clampText(item.record.note, 300),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          ...item.record,
          id: cleanId,
          note: clampText(item.record.note, 300),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'attendance');
  }
}

export async function sendMessageRecord(msg: Omit<Message, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cleanId = sanitizeId(msg.id);
  try {
    await setDoc(doc(db, 'messages', cleanId), {
      ...msg,
      id: cleanId,
      senderName: clampText(msg.senderName, 120),
      recipientEmail: clampText(msg.recipientEmail, 160),
      studentName: clampText(msg.studentName, 120),
      subject: clampText(msg.subject, 160),
      body: clampText(msg.body, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `messages/${cleanId}`);
  }
}

export async function markMessageRead(messageId: string): Promise<void> {
  const cleanId = sanitizeId(messageId);
  try {
    await updateDoc(doc(db, 'messages', cleanId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `messages/${cleanId}`);
  }
}

export async function createAnnouncementRecord(ann: Omit<Announcement, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cleanId = sanitizeId(ann.id);
  try {
    await setDoc(doc(db, 'announcements', cleanId), {
      ...ann,
      id: cleanId,
      authorName: clampText(ann.authorName, 120),
      title: clampText(ann.title, 160),
      body: clampText(ann.body, 2000),
      audienceEmails: (ann.audienceEmails ?? []).slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `announcements/${cleanId}`);
  }
}

export async function createEncryptedNoteRecord(note: Omit<EncryptedNote, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cleanId = sanitizeId(note.id);
  try {
    await setDoc(doc(db, 'encryptedNotes', cleanId), {
      ...note,
      id: cleanId,
      studentName: clampText(note.studentName, 120),
      ciphertext: clampText(note.ciphertext, 16000),
      iv: clampText(note.iv, 128),
      salt: clampText(note.salt, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `encryptedNotes/${cleanId}`);
  }
}

export async function deleteEncryptedNoteRecord(noteId: string): Promise<void> {
  const cleanId = sanitizeId(noteId);
  try {
    await deleteDoc(doc(db, 'encryptedNotes', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `encryptedNotes/${cleanId}`);
  }
}

export async function createCloudBackupRecord(backup: Omit<CloudBackup, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cleanId = sanitizeId(backup.id);
  try {
    await setDoc(doc(db, 'backups', cleanId), {
      ...backup,
      id: cleanId,
      createdByName: clampText(backup.createdByName, 120),
      summary: clampText(backup.summary, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `backups/${cleanId}`);
  }
}

export async function resetWorkspaceWithSeedDataset(
  adminUid: string,
  newDataset: SchoolDataset
): Promise<void> {
  const cols: Array<keyof Omit<SchoolDataset, 'backups'>> = [
    'grades',
    'attendance',
    'assignments',
    'students',
    'classes',
    'messages',
    'announcements',
    'encryptedNotes',
  ];

  try {
    const deleteRefs: Array<ReturnType<typeof doc>> = [];
    for (const colName of cols) {
      const snap = await getDocs(query(collection(db, colName), where('adminUid', '==', adminUid)));
      for (const d of snap.docs) {
        deleteRefs.push(doc(db, colName, d.id));
      }
    }

    const chunkSize = 400;
    for (let i = 0; i < deleteRefs.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const ref of deleteRefs.slice(i, i + chunkSize)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    await seedDatasetToFirestore(newDataset);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'resetWorkspace');
  }
}
