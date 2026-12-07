import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Send,
  Clock,
  Stethoscope,
  FlaskConical,
  Activity,
  ClipboardEdit,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  Plus,
  MessageSquare,
  NotebookPen,
} from 'lucide-react';
import {
  appendAttemptAction,
  appendAttemptMessage,
  finalizeSimulationAttempt,
  makeSafeId,
  updateAttemptProgress,
} from '../services/firestoreService';
import { PATIENT_AVATAR_MAP } from '../data/seedCases';
import type {
  AttemptAction,
  AttemptEvaluation,
  AttemptMessage,
  ClinicalCase,
  OrderedFinding,
  SimulationAttempt,
  SubmittedDiagnosis,
  SubmittedTreatment,
} from '../types';

interface StudentSimulationWorkspaceProps {
  clinicalCase: ClinicalCase;
  attempt: SimulationAttempt;
  onExit: () => void;
  onCompleted: (completedAttempt: SimulationAttempt) => void;
}

type LeftViewTab = 'chat' | 'notes';
type RightDeckTab = 'physical' | 'lab' | 'instrumental' | 'decision';

const QUICK_QUESTIONS = [
  'Расскажите подробнее, что именно и как давно вас беспокоит?',
  'Усиливается ли это при движении, дыхании или нагрузке?',
  'Принимали ли вы уже какие-нибудь лекарства и помогли ли они?',
  'Есть ли у вас хронические болезни или аллергия на лекарства?',
];

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function StudentSimulationWorkspace({
  clinicalCase,
  attempt,
  onExit,
  onCompleted,
}: StudentSimulationWorkspaceProps) {
  const [leftTab, setLeftTab] = useState<LeftViewTab>('chat');
  const [rightTab, setRightTab] = useState<RightDeckTab>('physical');

  const [elapsedSeconds, setElapsedSeconds] = useState<number>(attempt.durationSeconds || 0);
  const [messages, setMessages] = useState<Array<{ id: string; sender: 'student' | 'patient'; text: string; elapsedSeconds: number }>>([]);
  const [actionsLog, setActionsLog] = useState<AttemptAction[]>([]);

  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState('');

  const [summaryNotes, setSummaryNotes] = useState(attempt.studentSummaryNotes || '');
  const [orderedPhysical, setOrderedPhysical] = useState<OrderedFinding[]>(attempt.orderedPhysicalExams || []);
  const [orderedLab, setOrderedLab] = useState<OrderedFinding[]>(attempt.orderedLabTests || []);
  const [orderedInstrumental, setOrderedInstrumental] = useState<OrderedFinding[]>(attempt.orderedInstrumentalTests || []);

  const [customPhysicalInput, setCustomPhysicalInput] = useState('');
  const [customLabInput, setCustomLabInput] = useState('');
  const [customInstInput, setCustomInstInput] = useState('');
  const [loadingCustomTest, setLoadingCustomTest] = useState(false);

  const [diagnosis, setDiagnosis] = useState<SubmittedDiagnosis>(
    attempt.submittedDiagnosis || { primary: '', differential: '', reasoning: '' }
  );
  const [treatment, setTreatment] = useState<SubmittedTreatment>(
    attempt.submittedTreatment || { medications: '', nonPharmacological: '', monitoring: '' }
  );

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const hasSubmittedRef = useRef(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef(elapsedSeconds);
  elapsedRef.current = elapsedSeconds;

  const actionsCountRef = useRef(attempt.actionsCount || 0);
  const messagesCountRef = useRef(attempt.messagesCount || 0);

  // Latest state refs for auto-submit on timer expiration
  const stateRef = useRef({
    summaryNotes,
    orderedPhysical,
    orderedLab,
    orderedInstrumental,
    diagnosis,
    treatment,
    messages,
    actionsLog,
  });
  stateRef.current = {
    summaryNotes,
    orderedPhysical,
    orderedLab,
    orderedInstrumental,
    diagnosis,
    treatment,
    messages,
    actionsLog,
  };

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sendingChat]);

  const recordAction = useCallback(
    async (
      actionType: AttemptAction['actionType'],
      title: string,
      detail: string,
      extraAttemptPatch: Parameters<typeof updateAttemptProgress>[1] = {}
    ) => {
      actionsCountRef.current += 1;
      const act = await appendAttemptAction(
        attempt.id,
        attempt.studentId,
        attempt.teacherId,
        actionType,
        title,
        detail,
        elapsedRef.current
      );
      setActionsLog((prev) => [...prev, act]);
      await updateAttemptProgress(attempt.id, {
        ...extraAttemptPatch,
        durationSeconds: elapsedRef.current,
        actionsCount: actionsCountRef.current,
        messagesCount: messagesCountRef.current,
      });
    },
    [attempt.id, attempt.studentId, attempt.teacherId]
  );

  const handleFinalize = useCallback(
    async (timedOut: boolean) => {
      if (hasSubmittedRef.current) return;
      hasSubmittedRef.current = true;
      setSubmitting(true);
      setSubmitError('');

      const snap = stateRef.current;
      const finalDuration = elapsedRef.current;

      try {
        // Log final action BEFORE status transitions out of in_progress
        actionsCountRef.current += 1;
        const finalAct = await appendAttemptAction(
          attempt.id,
          attempt.studentId,
          attempt.teacherId,
          timedOut ? 'timer_expired' : 'case_submitted',
          timedOut ? 'Истекло время прохождения кейса' : 'Студент завершил прием и отправил решение',
          `Диагноз: ${snap.diagnosis.primary || 'не указан'}`,
          finalDuration
        );
        const fullActions = [...snap.actionsLog, finalAct];

        // Request AI Evaluation from backend
        const evalResp = await fetch('/api/attempt/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            caseData: clinicalCase,
            messages: snap.messages,
            actions: fullActions,
            studentSummaryNotes: snap.summaryNotes,
            orderedPhysicalExams: snap.orderedPhysical,
            orderedLabTests: snap.orderedLab,
            orderedInstrumentalTests: snap.orderedInstrumental,
            submittedDiagnosis: snap.diagnosis,
            submittedTreatment: snap.treatment,
            durationSeconds: finalDuration,
            timedOut,
          }),
        });
        const evalData = await evalResp.json();
        if (!evalResp.ok) {
          throw new Error(evalData.error || 'Не удалось получить оценку от ИИ.');
        }

        const evaluation = evalData as AttemptEvaluation;
        const finalStatus = timedOut ? 'timed_out' : 'completed';

        await finalizeSimulationAttempt(attempt.id, {
          status: finalStatus,
          durationSeconds: finalDuration,
          studentSummaryNotes: snap.summaryNotes,
          orderedPhysicalExams: snap.orderedPhysical,
          orderedLabTests: snap.orderedLab,
          orderedInstrumentalTests: snap.orderedInstrumental,
          submittedDiagnosis: snap.diagnosis,
          submittedTreatment: snap.treatment,
          messagesCount: messagesCountRef.current,
          actionsCount: actionsCountRef.current,
          evaluation,
        });

        onCompleted({
          ...attempt,
          status: finalStatus,
          durationSeconds: finalDuration,
          studentSummaryNotes: snap.summaryNotes,
          orderedPhysicalExams: snap.orderedPhysical,
          orderedLabTests: snap.orderedLab,
          orderedInstrumentalTests: snap.orderedInstrumental,
          submittedDiagnosis: snap.diagnosis,
          submittedTreatment: snap.treatment,
          messagesCount: messagesCountRef.current,
          actionsCount: actionsCountRef.current,
          evaluation,
        });
      } catch (err) {
        hasSubmittedRef.current = false;
        setSubmitting(false);
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Ошибка при завершении и оценке кейса. Попробуйте снова.'
        );
      }
    },
    [attempt, clinicalCase, onCompleted]
  );

  // Live timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (hasSubmittedRef.current) return;
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        if (
          clinicalCase.timeLimitMinutes > 0 &&
          next >= clinicalCase.timeLimitMinutes * 60
        ) {
          void handleFinalize(true);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clinicalCase.timeLimitMinutes, handleFinalize]);

  const handleSendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || sendingChat || hasSubmittedRef.current) return;

    if (!textOverride) setChatInput('');
    setChatError('');
    setSendingChat(true);

    const currentSec = elapsedRef.current;
    const tempStudentId = makeSafeId('tmp_s');
    const updatedHistory = [
      ...messages,
      { id: tempStudentId, sender: 'student' as const, text, elapsedSeconds: currentSec },
    ];
    setMessages(updatedHistory);

    try {
      messagesCountRef.current += 1;
      await appendAttemptMessage(
        attempt.id,
        attempt.studentId,
        attempt.teacherId,
        'student',
        text,
        currentSec
      );
      await recordAction('chat_question', 'Вопрос виртуальному пациенту', text);

      const resp = await fetch('/api/patient/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseData: {
            patientName: clinicalCase.patientName,
            patientAge: clinicalCase.patientAge,
            patientGender: clinicalCase.patientGender,
            communicationStyle: clinicalCase.communicationStyle,
            communicationTone: clinicalCase.communicationTone,
            personalityTraits: clinicalCase.personalityTraits,
            chiefComplaintBrief: clinicalCase.chiefComplaintBrief,
            patientBackstory: clinicalCase.patientBackstory,
            anamnesisHiddenDetails: clinicalCase.anamnesisHiddenDetails,
          },
          history: messages.map((m) => ({ sender: m.sender, text: m.text })),
          studentMessage: text,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Ошибка ответа пациента');
      }

      const replySec = elapsedRef.current;
      const replyText = data.reply as string;
      const tempPatientId = makeSafeId('tmp_p');
      setMessages((prev) => [
        ...prev,
        { id: tempPatientId, sender: 'patient', text: replyText, elapsedSeconds: replySec },
      ]);

      messagesCountRef.current += 1;
      await appendAttemptMessage(
        attempt.id,
        attempt.studentId,
        attempt.teacherId,
        'patient',
        replyText,
        replySec
      );
      await recordAction('patient_reply', 'Ответ виртуального пациента', replyText);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Не удалось получить ответ пациента.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSaveNotes = async () => {
    await recordAction(
      'anamnesis_note',
      'Обновлены заметки по жалобам и анамнезу',
      summaryNotes.trim() || '(очищено)',
      { studentSummaryNotes: summaryNotes }
    );
  };

  const handleOrderPhysical = async (examId: string) => {
    if (orderedPhysical.some((e) => e.id === examId)) return;
    const item = clinicalCase.physicalExams.find((e) => e.id === examId);
    if (!item) return;

    const finding: OrderedFinding = {
      id: item.id,
      name: item.name,
      category: item.category,
      result: item.finding,
      orderedAtSeconds: elapsedRef.current,
    };
    const nextList = [...orderedPhysical, finding];
    setOrderedPhysical(nextList);
    await recordAction('physical_exam', item.name, item.finding, {
      orderedPhysicalExams: nextList,
    });
  };

  const handleOrderLab = async (testId: string) => {
    if (orderedLab.some((t) => t.id === testId)) return;
    const item = clinicalCase.labTests.find((t) => t.id === testId);
    if (!item) return;

    const finding: OrderedFinding = {
      id: item.id,
      name: item.name,
      category: item.category,
      result: item.result,
      referenceRange: item.referenceRange,
      orderedAtSeconds: elapsedRef.current,
    };
    const nextList = [...orderedLab, finding];
    setOrderedLab(nextList);
    await recordAction(
      'lab_test',
      item.name,
      `${item.result} (норма: ${item.referenceRange})`,
      { orderedLabTests: nextList }
    );
  };

  const handleOrderInstrumental = async (testId: string) => {
    if (orderedInstrumental.some((t) => t.id === testId)) return;
    const item = clinicalCase.instrumentalTests.find((t) => t.id === testId);
    if (!item) return;

    const finding: OrderedFinding = {
      id: item.id,
      name: item.name,
      category: item.category,
      result: item.result,
      orderedAtSeconds: elapsedRef.current,
    };
    const nextList = [...orderedInstrumental, finding];
    setOrderedInstrumental(nextList);
    await recordAction('instrumental_test', item.name, item.result, {
      orderedInstrumentalTests: nextList,
    });
  };

  const handleOrderCustom = async (testType: 'physical' | 'lab' | 'instrumental') => {
    const rawName =
      testType === 'physical'
        ? customPhysicalInput
        : testType === 'lab'
          ? customLabInput
          : customInstInput;
    const testName = rawName.trim();
    if (!testName || loadingCustomTest) return;

    setLoadingCustomTest(true);
    try {
      const resp = await fetch('/api/case/custom-finding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseData: {
            correctDiagnosis: clinicalCase.correctDiagnosis,
            vitalSigns: clinicalCase.vitalSigns,
            patientBackstory: clinicalCase.patientBackstory,
            anamnesisHiddenDetails: clinicalCase.anamnesisHiddenDetails,
          },
          testType,
          testName,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Не удалось выполнить назначение.');

      const finding: OrderedFinding = {
        id: makeSafeId('cust'),
        name: testName,
        category: 'Дополнительное назначение',
        result: data.result || 'Без патологических отклонений',
        referenceRange: data.referenceRange,
        orderedAtSeconds: elapsedRef.current,
        isCustom: true,
      };

      if (testType === 'physical') {
        const next = [...orderedPhysical, finding];
        setOrderedPhysical(next);
        setCustomPhysicalInput('');
        await recordAction('physical_exam', `${testName} (доп.)`, finding.result, {
          orderedPhysicalExams: next,
        });
      } else if (testType === 'lab') {
        const next = [...orderedLab, finding];
        setOrderedLab(next);
        setCustomLabInput('');
        await recordAction('lab_test', `${testName} (доп.)`, finding.result, {
          orderedLabTests: next,
        });
      } else {
        const next = [...orderedInstrumental, finding];
        setOrderedInstrumental(next);
        setCustomInstInput('');
        await recordAction('instrumental_test', `${testName} (доп.)`, finding.result, {
          orderedInstrumentalTests: next,
        });
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Ошибка дополнительного назначения.');
    } finally {
      setLoadingCustomTest(false);
    }
  };

  const hasTimeLimit = clinicalCase.timeLimitMinutes > 0;
  const remainingSeconds = hasTimeLimit
    ? Math.max(0, clinicalCase.timeLimitMinutes * 60 - elapsedSeconds)
    : 0;
  const isLowTime = hasTimeLimit && remainingSeconds <= 120;
  const isCriticalTime = hasTimeLimit && remainingSeconds <= 30;
  const avatarSrc = PATIENT_AVATAR_MAP[clinicalCase.avatarKey] || PATIENT_AVATAR_MAP.middle_aged;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Simulation Top Control Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Выйти
            </button>
            <div className="h-5 w-px bg-slate-200 hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-slate-900 truncate">
                {clinicalCase.title}
              </h1>
              <div className="text-xs text-slate-500 truncate">
                {clinicalCase.specialty} · Пациент: {clinicalCase.patientName}, {clinicalCase.patientAge} лет
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold tabular-nums ${
                isCriticalTime
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : isLowTime
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              {hasTimeLimit ? (
                <span>Осталось: {formatTimer(remainingSeconds)}</span>
              ) : (
                <span>Время: {formatTimer(elapsedSeconds)}</span>
              )}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleFinalize(false)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Оценка ИИ...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Завершить и сдать кейс
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {submitError && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {submitError}
          </div>
        </div>
      )}

      {/* Two-Zone Sandbox Layout */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT ZONE: Virtual Patient Consultation Room (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden min-h-[620px] max-h-[calc(100vh-120px)]">
          {/* Patient Header + Vitals */}
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex items-start gap-4">
              <img
                src={avatarSrc}
                alt={clinicalCase.patientName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {clinicalCase.patientName}
                  </h2>
                  <span className="text-xs text-slate-500">
                    {clinicalCase.patientAge} лет · {clinicalCase.patientGender === 'female' ? 'Женский' : 'Мужской'}
                  </span>
                </div>
                <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">
                  «{clinicalCase.chiefComplaintBrief}»
                </p>
              </div>
            </div>

            {/* Vitals Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 block">АД</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {clinicalCase.vitalSigns.bloodPressure}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">ЧСС</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {clinicalCase.vitalSigns.heartRate}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">ЧДД</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {clinicalCase.vitalSigns.respiratoryRate}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Температура</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {clinicalCase.vitalSigns.temperature}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">SpO2</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {clinicalCase.vitalSigns.spo2}
                </span>
              </div>
            </div>
          </div>

          {/* Left Zone Switch: Chat vs Summary Notes */}
          <div className="px-5 py-2 border-b border-slate-200 bg-slate-50 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setLeftTab('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                leftTab === 'chat'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Беседа с пациентом ({messages.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('notes')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                leftTab === 'notes'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <NotebookPen className="w-3.5 h-3.5" />
              Резюме жалоб и анамнеза
            </button>
          </div>

          {leftTab === 'chat' ? (
            <>
              {/* Chat Stream */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {messages.length === 0 && (
                  <div className="py-6 text-center space-y-4">
                    <p className="text-sm text-slate-500 max-w-md mx-auto">
                      Начните сбор жалоб и анамнеза. Задавайте вопросы простым и уважительным языком — виртуальный пациент отвечает как реальный человек.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {QUICK_QUESTIONS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleSendMessage(q)}
                          className="text-left text-xs px-3 py-2 bg-[#F8FAFC] hover:bg-sky-50 border border-slate-200 hover:border-sky-200 text-slate-700 rounded-lg transition-colors"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.sender === 'student' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="text-[11px] text-slate-400 mb-1 flex items-center gap-1.5">
                      <span>{m.sender === 'student' ? 'Вы (врач)' : clinicalCase.patientName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatTimer(m.elapsedSeconds)}</span>
                    </div>
                    <div
                      className={`max-w-[85%] px-4 py-2.5 rounded-xl text-sm leading-relaxed whitespace-pre-line ${
                        m.sender === 'student'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 text-slate-900 border border-slate-200'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}

                {sendingChat && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                    Пациент обдумывает ответ...
                  </div>
                )}
                {chatError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                    {chatError}
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              {/* Chat Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMessage();
                }}
                className="p-4 border-t border-slate-200 bg-white flex items-center gap-3"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={sendingChat || submitting}
                  placeholder="Задайте вопрос пациенту (жалобы, анамнез, лекарства, образ жизни)..."
                  className="flex-1 px-4 py-2.5 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || sendingChat || submitting}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-lg transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                  Спросить
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 p-5 flex flex-col gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Структурированное резюме жалоб и анамнеза
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Зафиксируйте основные жалобы, анамнез заболевания (Anamnesis morbi) и анамнез жизни (Anamnesis vitae), которые вы выявили в ходе беседы.
                </p>
              </div>
              <textarea
                value={summaryNotes}
                onChange={(e) => setSummaryNotes(e.target.value)}
                placeholder="Основные жалобы: ...&#10;Начало и развитие заболевания: ...&#10;Хронические болезни, операции, аллергии, вредные привычки: ..."
                className="flex-1 min-h-[260px] w-full p-4 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  Сохранить заметки в журнал
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT ZONE: Clinical Examinations, Diagnostics, Diagnosis & Treatment (5 cols) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden min-h-[620px] max-h-[calc(100vh-120px)]">
          {/* Deck Tabs */}
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setRightTab('physical')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                rightTab === 'physical'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Stethoscope className="w-3.5 h-3.5" />
              Осмотр ({orderedPhysical.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('lab')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                rightTab === 'lab'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Анализы ({orderedLab.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('instrumental')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                rightTab === 'instrumental'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Инструмент. ({orderedInstrumental.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('decision')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                rightTab === 'decision'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardEdit className="w-3.5 h-3.5" />
              Диагноз и лечение
            </button>
          </div>

          {/* Deck Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* TAB: PHYSICAL EXAM */}
            {rightTab === 'physical' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Выберите необходимые разделы физикального обследования. Все действия фиксируются в журнале и оцениваются ИИ.
                </p>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {clinicalCase.physicalExams.map((exam) => {
                    const done = orderedPhysical.find((e) => e.id === exam.id);
                    return (
                      <div key={exam.id} className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs text-slate-400">{exam.category}</div>
                            <div className="text-sm font-medium text-slate-900">{exam.name}</div>
                          </div>
                          {done ? (
                            <span className="text-xs font-medium text-emerald-700 shrink-0">
                              Проведен
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOrderPhysical(exam.id)}
                              className="px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors shrink-0"
                            >
                              Провести осмотр
                            </button>
                          )}
                        </div>
                        {done && (
                          <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs text-slate-800 leading-relaxed">
                            {done.result}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Custom physical exam results */}
                {orderedPhysical.filter((p) => p.isCustom).length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">Дополнительные осмотры</div>
                    {orderedPhysical
                      .filter((p) => p.isCustom)
                      .map((p) => (
                        <div key={p.id} className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs space-y-1">
                          <div className="font-medium text-slate-900">{p.name}</div>
                          <div className="text-slate-700">{p.result}</div>
                        </div>
                      ))}
                  </div>
                )}

                <div className="pt-2 flex gap-2">
                  <input
                    type="text"
                    value={customPhysicalInput}
                    onChange={(e) => setCustomPhysicalInput(e.target.value)}
                    placeholder="Другой осмотр или проба..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={loadingCustomTest || !customPhysicalInput.trim()}
                    onClick={() => handleOrderCustom('physical')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Провести
                  </button>
                </div>
              </div>
            )}

            {/* TAB: LAB TESTS */}
            {rightTab === 'lab' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Назначайте лабораторные анализы обоснованно — лишние и нецелесообразные назначения учитываются при оценке.
                </p>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {clinicalCase.labTests.map((test) => {
                    const done = orderedLab.find((t) => t.id === test.id);
                    return (
                      <div key={test.id} className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs text-slate-400">{test.category}</div>
                            <div className="text-sm font-medium text-slate-900">{test.name}</div>
                          </div>
                          {done ? (
                            <span className="text-xs font-medium text-emerald-700 shrink-0">
                              Готов
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOrderLab(test.id)}
                              className="px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors shrink-0"
                            >
                              Назначить
                            </button>
                          )}
                        </div>
                        {done && (
                          <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs space-y-1">
                            <div className="font-mono text-slate-900">{done.result}</div>
                            <div className="text-slate-500">Референс: {done.referenceRange}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {orderedLab.filter((t) => t.isCustom).length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">Дополнительные анализы</div>
                    {orderedLab
                      .filter((t) => t.isCustom)
                      .map((t) => (
                        <div key={t.id} className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs space-y-1">
                          <div className="font-medium text-slate-900">{t.name}</div>
                          <div className="font-mono text-slate-700">{t.result}</div>
                          {t.referenceRange && (
                            <div className="text-slate-500">Референс: {t.referenceRange}</div>
                          )}
                        </div>
                      ))}
                  </div>
                )}

                <div className="pt-2 flex gap-2">
                  <input
                    type="text"
                    value={customLabInput}
                    onChange={(e) => setCustomLabInput(e.target.value)}
                    placeholder="Назначить другой анализ..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={loadingCustomTest || !customLabInput.trim()}
                    onClick={() => handleOrderCustom('lab')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Назначить
                  </button>
                </div>
              </div>
            )}

            {/* TAB: INSTRUMENTAL TESTS */}
            {rightTab === 'instrumental' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Выберите необходимые инструментальные исследования для подтверждения диагноза.
                </p>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {clinicalCase.instrumentalTests.map((test) => {
                    const done = orderedInstrumental.find((t) => t.id === test.id);
                    return (
                      <div key={test.id} className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs text-slate-400">{test.category}</div>
                            <div className="text-sm font-medium text-slate-900">{test.name}</div>
                          </div>
                          {done ? (
                            <span className="text-xs font-medium text-emerald-700 shrink-0">
                              Выполнено
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOrderInstrumental(test.id)}
                              className="px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors shrink-0"
                            >
                              Назначить
                            </button>
                          )}
                        </div>
                        {done && (
                          <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs text-slate-800 leading-relaxed">
                            {done.result}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {orderedInstrumental.filter((t) => t.isCustom).length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">Дополнительные исследования</div>
                    {orderedInstrumental
                      .filter((t) => t.isCustom)
                      .map((t) => (
                        <div key={t.id} className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs space-y-1">
                          <div className="font-medium text-slate-900">{t.name}</div>
                          <div className="text-slate-700">{t.result}</div>
                        </div>
                      ))}
                  </div>
                )}

                <div className="pt-2 flex gap-2">
                  <input
                    type="text"
                    value={customInstInput}
                    onChange={(e) => setCustomInstInput(e.target.value)}
                    placeholder="Другое исследование (КТ, МРТ, УЗИ)..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={loadingCustomTest || !customInstInput.trim()}
                    onClick={() => handleOrderCustom('instrumental')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Назначить
                  </button>
                </div>
              </div>
            )}

            {/* TAB: DIAGNOSIS & TREATMENT */}
            {rightTab === 'decision' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Основной клинический диагноз
                  </label>
                  <input
                    type="text"
                    value={diagnosis.primary}
                    onChange={(e) => setDiagnosis({ ...diagnosis, primary: e.target.value })}
                    onBlur={() =>
                      void recordAction(
                        'diagnosis_draft',
                        'Обновлен основной диагноз',
                        diagnosis.primary || '(очищено)',
                        { submittedDiagnosis: diagnosis }
                      )
                    }
                    placeholder="Сформулируйте полный основной диагноз..."
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Дифференциальный диагноз
                  </label>
                  <textarea
                    rows={2}
                    value={diagnosis.differential}
                    onChange={(e) => setDiagnosis({ ...diagnosis, differential: e.target.value })}
                    placeholder="Какие состояния вы исключили и почему..."
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Обоснование диагноза
                  </label>
                  <textarea
                    rows={2}
                    value={diagnosis.reasoning}
                    onChange={(e) => setDiagnosis({ ...diagnosis, reasoning: e.target.value })}
                    placeholder="На основании жалоб, осмотра и результатов диагностики..."
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Медикаментозная терапия (препараты, дозировки, путь введения)
                    </label>
                    <textarea
                      rows={3}
                      value={treatment.medications}
                      onChange={(e) => setTreatment({ ...treatment, medications: e.target.value })}
                      onBlur={() =>
                        void recordAction(
                          'treatment_draft',
                          'Обновлен план лечения',
                          treatment.medications || '(очищено)',
                          { submittedTreatment: treatment }
                        )
                      }
                      placeholder="Укажите препараты, дозы и кратность..."
                      className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Режим и немедикаментозные рекомендации
                    </label>
                    <textarea
                      rows={2}
                      value={treatment.nonPharmacological}
                      onChange={(e) =>
                        setTreatment({ ...treatment, nonPharmacological: e.target.value })
                      }
                      placeholder="Режим, диета, оксигенотерапия, образ жизни..."
                      className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Тактика маршрутизации и контроль
                    </label>
                    <textarea
                      rows={2}
                      value={treatment.monitoring}
                      onChange={(e) => setTreatment({ ...treatment, monitoring: e.target.value })}
                      placeholder="Экстренная госпитализация / амбулаторное наблюдение, критерии контроля..."
                      className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>

                <div className="pt-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleFinalize(false)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        ИИ проверяет ваши действия...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Завершить прием и получить оценку ИИ
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
