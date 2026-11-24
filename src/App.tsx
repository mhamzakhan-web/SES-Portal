import React, { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  BarChart3,
  ClipboardCheck,
  GraduationCap,
  LogOut,
  MessageSquare,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { buildInitialSesDataset, getUserScopePrefix } from './data/seedData';
import {
  checkIfWorkspaceHasData,
  createAnnouncementRecord,
  createAssignment,
  createCloudBackupRecord,
  createEncryptedNoteRecord,
  createSchoolClass,
  createStudentsBatch,
  deleteAssignment,
  deleteEncryptedNoteRecord,
  markMessageRead,
  resetWorkspaceWithSeedDataset,
  saveAttendanceBatch,
  saveClassGradingScale,
  seedDatasetToFirestore,
  sendMessageRecord,
  subscribeWorkspaceCollections,
  updateAssignment,
  updateSchoolClassSubjects,
  upsertGradeRecord,
  upsertUserProfile,
} from './services/firestoreService';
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
  UserRole,
} from './types/school';
import { computeChecksum } from './utils/crypto';
import { AdminDashboard } from './components/AdminDashboard';
import { TeacherWorkspace } from './components/TeacherWorkspace';
import { ParentPortal } from './components/ParentPortal';
import { CommunicationHub } from './components/CommunicationHub';
import { SecurityAndFreeTier } from './components/SecurityAndFreeTier';
import { SesCrest } from './components/SesCrest';
import { LoginScreen } from './components/LoginScreen';
import { ErrorBoundary } from './components/ErrorBoundary';

type NavTab = 'admin' | 'teacher_attendance' | 'teacher_gradebook' | 'parent' | 'messages' | 'security';

const BOOTSTRAPPED_ADMIN_EMAIL = 'hamzakhan.94@gmail.com';

const EMPTY_DATASET: SchoolDataset = {
  classes: [],
  students: [],
  assignments: [],
  grades: [],
  attendance: [],
  messages: [],
  announcements: [],
  encryptedNotes: [],
  backups: [],
};

function MainApplication() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeRole, setActiveRole] = useState<UserRole>('admin');
  const [activeTab, setActiveTab] = useState<NavTab>('admin');
  const [messageStudentId, setMessageStudentId] = useState<string>('');

  const [dataset, setDataset] = useState<SchoolDataset>(EMPTY_DATASET);
  const [loadingData, setLoadingData] = useState(true);
  const [cloudSynced, setCloudSynced] = useState(false);

  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);
  const [lastBackupTime, setLastBackupTime] = useState<string | null>(null);

  // Listen to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Load Cloud Firestore only after Firebase Auth resolves an authenticated user
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      setCloudSynced(false);
      setDataset(EMPTY_DATASET);
      setLoadingData(false);
      return;
    }

    // Authenticated Cloud Firestore Sync
    let unsubs: Array<() => void> = [];
    let cancelled = false;

    (async () => {
      setLoadingData(true);
      try {
        const scope = getUserScopePrefix(user.uid);
        const isPrimaryAdmin = (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
        await upsertUserProfile({
          uid: user.uid,
          displayName: user.displayName || 'SES Administrator',
          email: user.email || 'skylineeducation.ajk@gmail.com',
          role: isPrimaryAdmin ? 'admin' : 'teacher',
          wing: 'All Campus',
          linkedStudentIds: [`${scope}-stu-g3-01`, `${scope}-stu-g10-01`],
        });

        const hasData = await checkIfWorkspaceHasData(user.uid);
        if (!hasData && !cancelled) {
          const initial = await buildInitialSesDataset(
            user.uid,
            user.displayName || 'SES Guardian',
            user.email || 'skylineeducation.ajk@gmail.com'
          );
          await seedDatasetToFirestore(initial);
        }

        if (!cancelled) {
          unsubs = subscribeWorkspaceCollections(user.uid, (partial) => {
            setDataset((prev) => ({ ...prev, ...partial }));
            setLoadingData(false);
          });
          setCloudSynced(true);
        }
      } catch (err) {
        console.error('Firestore initialization error:', err);
        setAuthError('Unable to initialize your cloud workspace. Please refresh and try again.');
        setLoadingData(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [authReady, user]);

  // Automated backup interval (runs only when signed in, enabled, and data loaded)
  useEffect(() => {
    if (!user || !autoBackupEnabled || loadingData || dataset.classes.length === 0) return;

    const timer = setInterval(async () => {
      const snapshotPayload = {
        classes: dataset.classes,
        students: dataset.students,
        assignments: dataset.assignments,
        grades: dataset.grades,
        attendance: dataset.attendance,
        announcements: dataset.announcements,
        encryptedNotes: dataset.encryptedNotes,
      };
      const recordCount =
        dataset.classes.length +
        dataset.students.length +
        dataset.grades.length +
        dataset.attendance.length;
      const checksum = await computeChecksum(snapshotPayload);
      const backupObj: Omit<CloudBackup, 'createdAt' | 'updatedAt'> = {
        id: `bak-auto-${Date.now()}`,
        adminUid: user.uid,
        createdByName: 'Automated Scheduler',
        trigger: 'automated',
        recordCount,
        checksum,
        summary: `Auto-snapshot · ${dataset.students.length} students · ${dataset.grades.length} grades`,
        snapshotData: snapshotPayload,
      };

      await createCloudBackupRecord(backupObj);
      setLastBackupTime(new Date().toLocaleTimeString());
    }, 15 * 60 * 1000);

    return () => clearInterval(timer);
  }, [autoBackupEnabled, loadingData, dataset, user]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setDataset(EMPTY_DATASET);
    setCloudSynced(false);
  };

  // Unified Cloud Firestore Action Handlers
  const adminUid = user?.uid ?? '';

  const handleAddStudent = async (stu: Omit<Student, 'adminUid' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const primaryClassId = stu.classId || stu.classIds[0] || '';
    const full: Omit<Student, 'createdAt' | 'updatedAt'> = {
      ...stu,
      adminUid,
      classId: primaryClassId,
      classIds: primaryClassId ? [primaryClassId] : [],
      teacherUids: [adminUid],
    };
    const targetClass = dataset.classes.find((c) => c.id === primaryClassId);
    const mergedParentEmails = targetClass
      ? Array.from(new Set([...(targetClass.parentEmails ?? []), full.parentEmail].filter(Boolean)))
      : undefined;
    await createStudentsBatch([full], primaryClassId || undefined, mergedParentEmails);
  };

  const handleAddStudentsBulk = async (
    students: Array<Omit<Student, 'adminUid' | 'createdAt' | 'updatedAt'>>,
    classId: string
  ) => {
    if (!user || students.length === 0) return;
    const fullList: Array<Omit<Student, 'createdAt' | 'updatedAt'>> = students.map((stu) => ({
      ...stu,
      adminUid,
      classId,
      classIds: [classId],
      teacherUids: [adminUid],
    }));
    const targetClass = dataset.classes.find((c) => c.id === classId);
    const mergedParentEmails = Array.from(
      new Set([...(targetClass?.parentEmails ?? []), ...fullList.map((s) => s.parentEmail)].filter(Boolean))
    );
    await createStudentsBatch(fullList, classId, mergedParentEmails);
  };

  const handleAddClass = async (cls: Omit<SchoolClass, 'adminUid' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const full: Omit<SchoolClass, 'createdAt' | 'updatedAt'> = {
      ...cls,
      adminUid,
      teacherUid: adminUid,
    };
    await createSchoolClass(full);
  };

  const handleUpdateClassSubjects = async (classId: string, subjects: string[]) => {
    if (!user) return;
    await updateSchoolClassSubjects(classId, subjects);
  };

  const handleResetToClassWiseData = async () => {
    if (!user) return;
    const seeded = await buildInitialSesDataset(
      user.uid,
      user.displayName || 'SES Administrator',
      user.email || 'skylineeducation.ajk@gmail.com'
    );
    await resetWorkspaceWithSeedDataset(user.uid, seeded);
  };

  const handleSaveAttendanceBatch = async (
    records: Array<{ record: Omit<AttendanceRecord, 'adminUid' | 'createdAt' | 'updatedAt'>; exists: boolean }>
  ) => {
    if (!user) return;
    const fullRecords = records.map((item) => ({
      exists: item.exists,
      record: {
        ...item.record,
        adminUid,
        teacherUid: item.record.teacherUid || adminUid,
      },
    }));

    await saveAttendanceBatch(fullRecords);
  };

  const handleUpsertGrade = async (
    grade: Omit<GradeRecord, 'adminUid' | 'createdAt' | 'updatedAt'>,
    exists: boolean
  ) => {
    if (!user) return;
    const full: Omit<GradeRecord, 'createdAt' | 'updatedAt'> = {
      ...grade,
      adminUid,
      teacherUid: grade.teacherUid || adminUid,
    };
    await upsertGradeRecord(full, exists);
  };

  const handleCreateAssignment = async (
    asg: Omit<Assignment, 'adminUid' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const full: Omit<Assignment, 'createdAt' | 'updatedAt'> = {
      ...asg,
      adminUid,
      teacherUid: asg.teacherUid || adminUid,
    };
    await createAssignment(full);
  };

  const handleUpdateAssignment = async (
    assignmentId: string,
    updates: Partial<
      Pick<
        Assignment,
        'classId' | 'subject' | 'title' | 'category' | 'maxPoints' | 'weight' | 'dueDate' | 'examTime' | 'venue' | 'syllabus'
      >
    >
  ) => {
    if (!user) return;
    await updateAssignment(assignmentId, updates);
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    if (!user) return;
    await deleteAssignment(assignmentId);
  };

  const handleUpdateGradingScale = async (classId: string, scale: GradingScale) => {
    if (!user) return;
    await saveClassGradingScale(classId, scale);
  };

  const handleSendMessage = async (
    msg: Omit<Message, 'adminUid' | 'senderUid' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const full: Omit<Message, 'createdAt' | 'updatedAt'> = {
      ...msg,
      adminUid,
      senderUid: adminUid,
    };
    await sendMessageRecord(full);
  };

  const handleMarkRead = async (messageId: string) => {
    if (!user) return;
    await markMessageRead(messageId);
  };

  const handleCreateAnnouncement = async (
    ann: Omit<Announcement, 'adminUid' | 'authorUid' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const full: Omit<Announcement, 'createdAt' | 'updatedAt'> = {
      ...ann,
      adminUid,
      authorUid: adminUid,
    };
    await createAnnouncementRecord(full);
  };

  const handleCreateEncryptedNote = async (
    note: Omit<EncryptedNote, 'adminUid' | 'authorUid' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const full: Omit<EncryptedNote, 'createdAt' | 'updatedAt'> = {
      ...note,
      adminUid,
      authorUid: adminUid,
    };
    await createEncryptedNoteRecord(full);
  };

  const handleDeleteEncryptedNote = async (noteId: string) => {
    if (!user) return;
    await deleteEncryptedNoteRecord(noteId);
  };

  const handleCreateCloudBackup = async (
    backup: Omit<CloudBackup, 'adminUid' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const full: Omit<CloudBackup, 'createdAt' | 'updatedAt'> = {
      ...backup,
      adminUid,
    };
    await createCloudBackupRecord(full);
    setLastBackupTime(new Date().toLocaleTimeString());
  };

  const handleRestoreBackupJson = async (restored: SchoolDataset) => {
    if (!user) return;
    const scope = getUserScopePrefix(user.uid);
    const scopeId = (rawId: string) => (rawId.startsWith(`${scope}-`) ? rawId : `${scope}-${rawId}`).slice(0, 120);

    const classIdMap = new Map<string, string>();
    for (const c of restored.classes ?? []) {
      classIdMap.set(c.id, scopeId(c.id));
    }
    const studentIdMap = new Map<string, string>();
    for (const s of restored.students ?? []) {
      studentIdMap.set(s.id, scopeId(s.id));
    }
    const assignmentIdMap = new Map<string, string>();
    for (const a of restored.assignments ?? []) {
      assignmentIdMap.set(a.id, scopeId(a.id));
    }

    const normalized: SchoolDataset = {
      classes: (restored.classes ?? []).map((c) => ({
        ...c,
        id: classIdMap.get(c.id) ?? scopeId(c.id),
        adminUid,
        teacherUid: adminUid,
      })),
      students: (restored.students ?? []).map((s) => {
        const mappedPrimary = classIdMap.get(s.classId || s.classIds[0] || '') ?? scopeId(s.classId || s.classIds[0] || 'cls-default');
        return {
          ...s,
          id: studentIdMap.get(s.id) ?? scopeId(s.id),
          adminUid,
          classId: mappedPrimary,
          classIds: [mappedPrimary],
          teacherUids: [adminUid],
        };
      }),
      assignments: (restored.assignments ?? []).map((a) => ({
        ...a,
        id: assignmentIdMap.get(a.id) ?? scopeId(a.id),
        classId: classIdMap.get(a.classId) ?? scopeId(a.classId),
        adminUid,
        teacherUid: adminUid,
      })),
      grades: (restored.grades ?? []).map((g) => ({
        ...g,
        id: scopeId(g.id),
        classId: classIdMap.get(g.classId) ?? scopeId(g.classId),
        studentId: studentIdMap.get(g.studentId) ?? scopeId(g.studentId),
        assignmentId: assignmentIdMap.get(g.assignmentId) ?? scopeId(g.assignmentId),
        adminUid,
        teacherUid: adminUid,
      })),
      attendance: (restored.attendance ?? []).map((att) => {
        const mappedCls = classIdMap.get(att.classId) ?? scopeId(att.classId);
        const mappedStu = studentIdMap.get(att.studentId) ?? scopeId(att.studentId);
        return {
          ...att,
          id: `att-${mappedCls}-${mappedStu}-${att.date}`.slice(0, 120),
          classId: mappedCls,
          studentId: mappedStu,
          adminUid,
          teacherUid: adminUid,
        };
      }),
      messages: (restored.messages ?? []).map((m) => ({
        ...m,
        id: scopeId(m.id),
        studentId: studentIdMap.get(m.studentId) ?? scopeId(m.studentId),
        adminUid,
        senderUid: adminUid,
      })),
      announcements: (restored.announcements ?? []).map((a) => ({
        ...a,
        id: scopeId(a.id),
        adminUid,
        authorUid: adminUid,
      })),
      encryptedNotes: (restored.encryptedNotes ?? []).map((n) => ({
        ...n,
        id: scopeId(n.id),
        studentId: studentIdMap.get(n.studentId) ?? scopeId(n.studentId),
        adminUid,
        authorUid: adminUid,
      })),
      backups: dataset.backups,
    };
    await resetWorkspaceWithSeedDataset(user.uid, normalized);
  };

  const handleSwitchRole = (role: UserRole) => {
    setActiveRole(role);
    if (role === 'admin') setActiveTab('admin');
    if (role === 'teacher') setActiveTab('teacher_attendance');
    if (role === 'parent') setActiveTab('parent');
  };

  const unreadCount = useMemo(
    () => dataset.messages.filter((m) => !m.read).length,
    [dataset.messages]
  );

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'admin', label: 'Admin Analytics', icon: BarChart3 },
    { id: 'teacher_attendance', label: 'Teacher Mobile Roll', icon: Smartphone },
    { id: 'teacher_gradebook', label: 'Class Gradebook', icon: ClipboardCheck },
    { id: 'parent', label: 'Parent Progress', icon: GraduationCap },
    { id: 'messages', label: unreadCount > 0 ? `Messages (${unreadCount})` : 'Messages', icon: MessageSquare },
    { id: 'security', label: 'Vault, Backups & Free', icon: ShieldCheck },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Portal';

  // Gate 1: Wait until Firebase Auth finishes resolving session state (never flash workspace)
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-7 flex flex-col items-center gap-3 text-center max-w-sm w-full">
          <SesCrest className="w-12 h-12" />
          <div className="text-sm font-bold text-[#0B1930]">Skyline Education System</div>
          <div className="text-xs text-slate-500">Verifying portal session...</div>
        </div>
      </div>
    );
  }

  // Gate 2: Require authenticated session before exposing any dashboard or student data
  if (!user) {
    return (
      <LoginScreen
        signingIn={signingIn}
        authError={authError}
        onGoogleSignIn={handleGoogleSignIn}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0B1930] text-white border-r border-slate-800 no-print">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <SesCrest className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <div className="font-display font-bold text-sm tracking-tight text-white truncate">
              Skyline Education
            </div>
            <div className="text-[11px] font-editorial italic text-amber-400 truncate">
              Sky is the Limit · SES
            </div>
          </div>
        </div>

        {/* Role Perspective Switcher */}
        <div className="p-4 border-b border-white/10 space-y-2">
          <div className="text-[11px] font-medium text-slate-400">Active Portal View</div>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900/80 rounded-lg">
            {(['admin', 'teacher', 'parent'] as const).map((role) => (
              <button
                key={role}
                onClick={() => handleSwitchRole(role)}
                className={`py-1.5 text-[11px] font-semibold rounded-md capitalize transition-colors ${
                  activeRole === role
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/10 text-amber-300'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-400' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-[11px] text-slate-400 space-y-1">
          <div className="font-semibold text-slate-200">Flagship Campus Rawalakot</div>
          <div>Ghazi-e-Millat Road · AJK 12350</div>
          <div>+92 309 9005197</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen print-layout-content">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <SesCrest className="w-7 h-7 md:hidden shrink-0" />
            <span className="text-sm font-bold text-[#0B1930] truncate whitespace-nowrap">
              {activeNavLabel}
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
            <span>Skyline Education System</span>
            <span aria-hidden="true">·</span>
            <span>{cloudSynced ? 'Cloud Firestore Live' : 'Connecting...'}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{user.displayName?.split(' ')[0] || 'Account'} ·</span> Sign Out
            </button>
          </div>
        </header>

        {authError && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {authError}
          </div>
        )}

        {/* Viewport Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto pb-24 md:pb-10 print-main">
          {loadingData ? (
            <div className="space-y-4">
              <div className="h-24 bg-slate-200/70 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="h-24 bg-slate-200/70 rounded-xl animate-pulse" />
                <div className="h-24 bg-slate-200/70 rounded-xl animate-pulse" />
                <div className="h-24 bg-slate-200/70 rounded-xl animate-pulse" />
                <div className="h-24 bg-slate-200/70 rounded-xl animate-pulse" />
              </div>
              <div className="h-64 bg-slate-200/70 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'admin' && (
                <AdminDashboard
                  dataset={dataset}
                  onAddStudent={handleAddStudent}
                  onAddStudentsBulk={handleAddStudentsBulk}
                  onAddClass={handleAddClass}
                  onUpdateClassSubjects={handleUpdateClassSubjects}
                  onCreateExam={handleCreateAssignment}
                  onUpdateExam={handleUpdateAssignment}
                  onDeleteExam={handleDeleteAssignment}
                  onResetSampleData={handleResetToClassWiseData}
                />
              )}

              {activeTab === 'teacher_attendance' && (
                <TeacherWorkspace
                  dataset={dataset}
                  initialMode="attendance"
                  onSaveAttendanceBatch={handleSaveAttendanceBatch}
                  onUpsertGrade={handleUpsertGrade}
                  onCreateAssignment={handleCreateAssignment}
                  onUpdateGradingScale={handleUpdateGradingScale}
                  onUpdateClassSubjects={handleUpdateClassSubjects}
                />
              )}

              {activeTab === 'teacher_gradebook' && (
                <TeacherWorkspace
                  dataset={dataset}
                  initialMode="gradebook"
                  onSaveAttendanceBatch={handleSaveAttendanceBatch}
                  onUpsertGrade={handleUpsertGrade}
                  onCreateAssignment={handleCreateAssignment}
                  onUpdateGradingScale={handleUpdateGradingScale}
                  onUpdateClassSubjects={handleUpdateClassSubjects}
                />
              )}

              {activeTab === 'parent' && (
                <ParentPortal
                  dataset={dataset}
                  userEmail={user?.email || 'skylineeducation.ajk@gmail.com'}
                  onNavigateMessages={(stuId) => {
                    setMessageStudentId(stuId);
                    setActiveTab('messages');
                  }}
                />
              )}

              {activeTab === 'messages' && (
                <CommunicationHub
                  dataset={dataset}
                  activeRole={activeRole}
                  userName={user?.displayName || 'SES Faculty'}
                  userEmail={user?.email || 'skylineeducation.ajk@gmail.com'}
                  preselectedStudentId={messageStudentId}
                  onSendMessage={handleSendMessage}
                  onMarkRead={handleMarkRead}
                  onCreateAnnouncement={handleCreateAnnouncement}
                />
              )}

              {activeTab === 'security' && (
                <SecurityAndFreeTier
                  dataset={dataset}
                  userName={user?.displayName || 'SES Administrator'}
                  autoBackupEnabled={autoBackupEnabled}
                  lastBackupTime={lastBackupTime}
                  onToggleAutoBackup={setAutoBackupEnabled}
                  onCreateEncryptedNote={handleCreateEncryptedNote}
                  onDeleteEncryptedNote={handleDeleteEncryptedNote}
                  onCreateCloudBackup={handleCreateCloudBackup}
                  onRestoreBackupJson={handleRestoreBackupJson}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (<= 15% sticky height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 h-16 no-print">
        {[
          { id: 'teacher_attendance' as const, label: 'Roll Call', icon: Smartphone },
          { id: 'teacher_gradebook' as const, label: 'Grades', icon: ClipboardCheck },
          { id: 'parent' as const, label: 'Portal', icon: GraduationCap },
          { id: 'messages' as const, label: 'Inbox', icon: MessageSquare },
          { id: 'security' as const, label: 'Vault', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                active ? 'text-[#0B1930]' : 'text-slate-500'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-amber-600' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApplication />
    </ErrorBoundary>
  );
}
