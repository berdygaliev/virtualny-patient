export type UserRole = 'student' | 'teacher';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  groupName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CaseDifficulty = 'basic' | 'intermediate' | 'advanced';

export interface VitalSigns {
  bloodPressure: string;
  heartRate: string;
  respiratoryRate: string;
  temperature: string;
  spo2: string;
}

export interface PhysicalExamItem {
  id: string;
  name: string;
  category: string;
  finding: string;
  isKey: boolean;
}

export interface LabTestItem {
  id: string;
  name: string;
  category: string;
  result: string;
  referenceRange: string;
  isKey: boolean;
}

export interface InstrumentalTestItem {
  id: string;
  name: string;
  category: string;
  result: string;
  isKey: boolean;
}

export interface EvaluationRubric {
  anamnesisFocus: string;
  physicalFocus: string;
  diagnosticsFocus: string;
  diagnosisFocus: string;
  treatmentFocus: string;
}

export interface ClinicalCase {
  id: string;
  teacherId: string;
  teacherName: string;
  title: string;
  specialty: string;
  difficulty: CaseDifficulty;
  isPublished: boolean;
  timeLimitMinutes: number;
  patientName: string;
  patientAge: number;
  patientGender: 'male' | 'female';
  avatarKey: string;
  communicationStyle: string;
  communicationTone: string;
  personalityTraits: string;
  chiefComplaintBrief: string;
  patientBackstory: string;
  anamnesisHiddenDetails: string;
  vitalSigns: VitalSigns;
  physicalExams: PhysicalExamItem[];
  labTests: LabTestItem[];
  instrumentalTests: InstrumentalTestItem[];
  correctDiagnosis: string;
  differentialDiagnoses: string[];
  correctTreatment: string;
  evaluationRubric: EvaluationRubric;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderedFinding {
  id: string;
  name: string;
  category: string;
  result: string;
  referenceRange?: string;
  orderedAtSeconds: number;
  isCustom?: boolean;
}

export interface SubmittedDiagnosis {
  primary: string;
  differential: string;
  reasoning: string;
}

export interface SubmittedTreatment {
  medications: string;
  nonPharmacological: string;
  monitoring: string;
}

export interface SectionEvaluation {
  score: number;
  maxScore: number;
  status: 'excellent' | 'good' | 'needs_work' | 'critical';
  feedback: string;
  missedItems: string[];
  unnecessaryActions: string[];
}

export interface AttemptEvaluation {
  totalScore: number;
  sections: {
    anamnesis: SectionEvaluation;
    physicalExam: SectionEvaluation;
    diagnostics: SectionEvaluation;
    diagnosis: SectionEvaluation;
    treatment: SectionEvaluation;
  };
  overallSummary: string;
  strengths: string[];
  criticalErrors: string[];
  recommendations: string[];
}

export type AttemptStatus = 'in_progress' | 'completed' | 'timed_out';

export interface SimulationAttempt {
  id: string;
  caseId: string;
  caseTitle: string;
  teacherId: string;
  studentId: string;
  studentName: string;
  studentGroup: string;
  status: AttemptStatus;
  timeLimitMinutes: number;
  durationSeconds: number;
  studentSummaryNotes: string;
  orderedPhysicalExams: OrderedFinding[];
  orderedLabTests: OrderedFinding[];
  orderedInstrumentalTests: OrderedFinding[];
  submittedDiagnosis: SubmittedDiagnosis;
  submittedTreatment: SubmittedTreatment;
  messagesCount: number;
  actionsCount: number;
  evaluation?: AttemptEvaluation;
  startedAt?: unknown;
  completedAt?: unknown;
  updatedAt?: unknown;
}

export interface AttemptMessage {
  id: string;
  attemptId: string;
  studentId: string;
  teacherId: string;
  sender: 'student' | 'patient';
  text: string;
  elapsedSeconds: number;
  createdAt?: unknown;
}

export type ActionEventType =
  | 'chat_question'
  | 'patient_reply'
  | 'anamnesis_note'
  | 'physical_exam'
  | 'lab_test'
  | 'instrumental_test'
  | 'diagnosis_draft'
  | 'treatment_draft'
  | 'case_submitted'
  | 'timer_expired';

export interface AttemptAction {
  id: string;
  attemptId: string;
  studentId: string;
  teacherId: string;
  actionType: ActionEventType;
  title: string;
  detail: string;
  elapsedSeconds: number;
  createdAt?: unknown;
}
