import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, BOOTSTRAP_ADMIN_EMAIL, handleFirestoreError, OperationType } from '../firebase';
import type {
  ActionEventType,
  AttemptAction,
  AttemptEvaluation,
  AttemptMessage,
  AttemptStatus,
  ClinicalCase,
  OrderedFinding,
  SimulationAttempt,
  SubmittedDiagnosis,
  SubmittedTreatment,
  UserProfile,
  UserRole,
} from '../types';
import type { SeedCaseTemplate } from '../data/seedCases';

export function makeSafeId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${randomPart}`;
}

function clampStr(val: string, maxLen: number): string {
  return (val || '').slice(0, maxLen);
}

export function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const profileRef = doc(db, 'userProfiles', uid);
  const privateRef = doc(db, 'usersPrivate', uid);
  const teacherRef = doc(db, 'teachers', uid);

  let isVerifiedTeacher = email === BOOTSTRAP_ADMIN_EMAIL;
  if (!isVerifiedTeacher) {
    try {
      const tSnap = await getDoc(teacherRef);
      if (tSnap.exists()) {
        isVerifiedTeacher = true;
      }
    } catch {
      // Non-teacher users won't have teacher allowlist doc
    }
  }

  try {
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      try {
        const privSnap = await getDoc(privateRef);
        if (!privSnap.exists()) {
          await setDoc(privateRef, {
            uid,
            email: clampStr(email, 200),
            createdAt: serverTimestamp(),
          });
        }
      } catch {
        // Ignore if already exists
      }
      if (email === BOOTSTRAP_ADMIN_EMAIL && data.role !== 'teacher') {
        await updateDoc(profileRef, {
          role: 'teacher',
          updatedAt: serverTimestamp(),
        });
        return { ...data, role: 'teacher' };
      }
      return {
        ...data,
        role: isVerifiedTeacher ? 'teacher' : data.role,
      };
    }

    const initialRole: UserRole = isVerifiedTeacher ? 'teacher' : 'student';
    const newProfile: UserProfile = {
      uid,
      displayName: clampStr(displayName || email.split('@')[0] || 'Пользователь', 120),
      role: initialRole,
      groupName: initialRole === 'teacher' ? 'Преподавательский состав' : 'Группа не указана',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(profileRef, newProfile);
    await setDoc(privateRef, {
      uid,
      email: clampStr(email, 200),
      createdAt: serverTimestamp(),
    });

    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userProfiles/${uid}`);
  }
}

export async function updateMyProfileDetails(
  uid: string,
  displayName: string,
  groupName: string
): Promise<void> {
  const path = `userProfiles/${uid}`;
  try {
    await updateDoc(doc(db, 'userProfiles', uid), {
      displayName: clampStr(displayName.trim() || 'Пользователь', 120),
      groupName: clampStr(groupName.trim() || 'Без группы', 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setUserRoleByAdmin(
  targetUid: string,
  newRole: UserRole,
  adminUid: string
): Promise<void> {
  const profilePath = `userProfiles/${targetUid}`;
  try {
    await updateDoc(doc(db, 'userProfiles', targetUid), {
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    const teacherRef = doc(db, 'teachers', targetUid);
    if (newRole === 'teacher') {
      await setDoc(teacherRef, {
        uid: targetUid,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(teacherRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

export function subscribeAllUserProfiles(
  callback: (profiles: UserProfile[]) => void
): Unsubscribe {
  const q = query(collection(db, 'userProfiles'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as UserProfile);
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      callback(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'userProfiles');
    }
  );
}

export function subscribeCases(
  role: UserRole,
  uid: string,
  isBootstrapAdmin: boolean,
  callback: (cases: ClinicalCase[]) => void
): Unsubscribe {
  const casesCol = collection(db, 'cases');
  let q;
  if (isBootstrapAdmin && role === 'teacher') {
    q = query(casesCol);
  } else if (role === 'teacher') {
    q = query(casesCol, where('teacherId', '==', uid));
  } else {
    q = query(casesCol, where('isPublished', '==', true));
  }

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as ClinicalCase);
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      callback(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'cases');
    }
  );
}

export async function saveClinicalCase(
  caseData: Omit<ClinicalCase, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const path = `cases/${caseData.id}`;
  const sanitized = {
    id: caseData.id,
    teacherId: caseData.teacherId,
    teacherName: clampStr(caseData.teacherName, 120),
    title: clampStr(caseData.title, 200),
    specialty: clampStr(caseData.specialty, 100),
    difficulty: caseData.difficulty,
    isPublished: Boolean(caseData.isPublished),
    timeLimitMinutes: Math.max(0, Math.min(180, Math.round(Number(caseData.timeLimitMinutes) || 0))),
    patientName: clampStr(caseData.patientName, 120),
    patientAge: Math.max(0, Math.min(120, Math.round(Number(caseData.patientAge) || 40))),
    patientGender: caseData.patientGender,
    avatarKey: clampStr(caseData.avatarKey || 'middle_aged', 64),
    communicationStyle: clampStr(caseData.communicationStyle, 120),
    communicationTone: clampStr(caseData.communicationTone, 120),
    personalityTraits: clampStr(caseData.personalityTraits, 500),
    chiefComplaintBrief: clampStr(caseData.chiefComplaintBrief, 500),
    patientBackstory: clampStr(caseData.patientBackstory, 4000),
    anamnesisHiddenDetails: clampStr(caseData.anamnesisHiddenDetails, 4000),
    vitalSigns: caseData.vitalSigns,
    physicalExams: (caseData.physicalExams || []).slice(0, 30),
    labTests: (caseData.labTests || []).slice(0, 40),
    instrumentalTests: (caseData.instrumentalTests || []).slice(0, 30),
    correctDiagnosis: clampStr(caseData.correctDiagnosis, 400),
    differentialDiagnoses: (caseData.differentialDiagnoses || []).slice(0, 15),
    correctTreatment: clampStr(caseData.correctTreatment, 3000),
    evaluationRubric: caseData.evaluationRubric,
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'cases', caseData.id), {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'cases', caseData.id), {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteClinicalCase(caseId: string): Promise<void> {
  const path = `cases/${caseId}`;
  try {
    await deleteDoc(doc(db, 'cases', caseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedTemplateCases(
  templates: SeedCaseTemplate[],
  teacherId: string,
  teacherName: string
): Promise<void> {
  for (const tpl of templates) {
    const id = makeSafeId('case');
    await saveClinicalCase(
      {
        ...tpl,
        id,
        teacherId,
        teacherName,
      },
      true
    );
  }
}

export function subscribeAttempts(
  role: UserRole,
  uid: string,
  isBootstrapAdmin: boolean,
  callback: (attempts: SimulationAttempt[]) => void
): Unsubscribe {
  const col = collection(db, 'attempts');
  let q;
  if (isBootstrapAdmin && role === 'teacher') {
    q = query(col);
  } else if (role === 'teacher') {
    q = query(col, where('teacherId', '==', uid));
  } else {
    q = query(col, where('studentId', '==', uid));
  }

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as SimulationAttempt);
      items.sort((a, b) => toMillis(b.startedAt) - toMillis(a.startedAt));
      callback(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'attempts');
    }
  );
}

export async function createSimulationAttempt(
  clinicalCase: ClinicalCase,
  student: UserProfile
): Promise<SimulationAttempt> {
  const attemptId = makeSafeId('att');
  const path = `attempts/${attemptId}`;
  const attemptPayload = {
    id: attemptId,
    caseId: clinicalCase.id,
    caseTitle: clampStr(clinicalCase.title, 200),
    teacherId: clinicalCase.teacherId,
    studentId: student.uid,
    studentName: clampStr(student.displayName, 120),
    studentGroup: clampStr(student.groupName, 80),
    status: 'in_progress' as AttemptStatus,
    timeLimitMinutes: clinicalCase.timeLimitMinutes,
    durationSeconds: 0,
    studentSummaryNotes: '',
    orderedPhysicalExams: [],
    orderedLabTests: [],
    orderedInstrumentalTests: [],
    submittedDiagnosis: { primary: '', differential: '', reasoning: '' },
    submittedTreatment: { medications: '', nonPharmacological: '', monitoring: '' },
    messagesCount: 0,
    actionsCount: 0,
    startedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'attempts', attemptId), attemptPayload);
    return attemptPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAttemptProgress(
  attemptId: string,
  patch: Partial<{
    durationSeconds: number;
    studentSummaryNotes: string;
    orderedPhysicalExams: OrderedFinding[];
    orderedLabTests: OrderedFinding[];
    orderedInstrumentalTests: OrderedFinding[];
    submittedDiagnosis: SubmittedDiagnosis;
    submittedTreatment: SubmittedTreatment;
    messagesCount: number;
    actionsCount: number;
  }>
): Promise<void> {
  const path = `attempts/${attemptId}`;
  try {
    await updateDoc(doc(db, 'attempts', attemptId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function finalizeSimulationAttempt(
  attemptId: string,
  payload: {
    status: 'completed' | 'timed_out';
    durationSeconds: number;
    studentSummaryNotes: string;
    orderedPhysicalExams: OrderedFinding[];
    orderedLabTests: OrderedFinding[];
    orderedInstrumentalTests: OrderedFinding[];
    submittedDiagnosis: SubmittedDiagnosis;
    submittedTreatment: SubmittedTreatment;
    messagesCount: number;
    actionsCount: number;
    evaluation: AttemptEvaluation;
  }
): Promise<void> {
  const path = `attempts/${attemptId}`;
  try {
    await updateDoc(doc(db, 'attempts', attemptId), {
      ...payload,
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function appendAttemptMessage(
  attemptId: string,
  studentId: string,
  teacherId: string,
  sender: 'student' | 'patient',
  text: string,
  elapsedSeconds: number
): Promise<AttemptMessage> {
  const id = makeSafeId('msg');
  const path = `attempts/${attemptId}/messages/${id}`;
  const msg: AttemptMessage = {
    id,
    attemptId,
    studentId,
    teacherId,
    sender,
    text: clampStr(text, 4000),
    elapsedSeconds: Math.max(0, Math.round(elapsedSeconds)),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'attempts', attemptId, 'messages', id), msg);
    return msg;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function appendAttemptAction(
  attemptId: string,
  studentId: string,
  teacherId: string,
  actionType: ActionEventType,
  title: string,
  detail: string,
  elapsedSeconds: number
): Promise<AttemptAction> {
  const id = makeSafeId('act');
  const path = `attempts/${attemptId}/actions/${id}`;
  const act: AttemptAction = {
    id,
    attemptId,
    studentId,
    teacherId,
    actionType,
    title: clampStr(title, 240),
    detail: clampStr(detail, 4000),
    elapsedSeconds: Math.max(0, Math.round(elapsedSeconds)),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'attempts', attemptId, 'actions', id), act);
    return act;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAttemptDetails(
  attemptId: string,
  viewerRole: UserRole,
  viewerUid: string,
  isBootstrapAdmin: boolean
): Promise<{
  messages: AttemptMessage[];
  actions: AttemptAction[];
}> {
  try {
    const msgsCol = collection(db, 'attempts', attemptId, 'messages');
    const actsCol = collection(db, 'attempts', attemptId, 'actions');

    const msgQ =
      isBootstrapAdmin && viewerRole === 'teacher'
        ? query(msgsCol)
        : viewerRole === 'teacher'
          ? query(msgsCol, where('teacherId', '==', viewerUid))
          : query(msgsCol, where('studentId', '==', viewerUid));

    const actQ =
      isBootstrapAdmin && viewerRole === 'teacher'
        ? query(actsCol)
        : viewerRole === 'teacher'
          ? query(actsCol, where('teacherId', '==', viewerUid))
          : query(actsCol, where('studentId', '==', viewerUid));

    const [msgSnap, actSnap] = await Promise.all([getDocs(msgQ), getDocs(actQ)]);
    const messages = msgSnap.docs.map((d) => d.data() as AttemptMessage);
    const actions = actSnap.docs.map((d) => d.data() as AttemptAction);

    messages.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt) || a.elapsedSeconds - b.elapsedSeconds);
    actions.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt) || a.elapsedSeconds - b.elapsedSeconds);

    return { messages, actions };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `attempts/${attemptId}/details`);
  }
}
