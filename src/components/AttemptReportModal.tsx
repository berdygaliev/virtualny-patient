import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  Download,
  Printer,
  X,
  MessageSquare,
  ListChecks,
  Stethoscope,
  ClipboardCheck,
  Award,
} from 'lucide-react';
import { fetchAttemptDetails, toMillis } from '../services/firestoreService';
import type {
  AttemptAction,
  AttemptMessage,
  ClinicalCase,
  SectionEvaluation,
  SimulationAttempt,
  UserRole,
} from '../types';

interface AttemptReportModalProps {
  attempt: SimulationAttempt;
  clinicalCase?: ClinicalCase;
  viewerRole: UserRole;
  viewerUid: string;
  isBootstrapAdmin: boolean;
  onClose: () => void;
}

type ReportTab = 'evaluation' | 'comparison' | 'transcript' | 'actions';

const SECTION_LABELS: Array<{
  key: keyof NonNullable<SimulationAttempt['evaluation']>['sections'];
  title: string;
}> = [
  { key: 'anamnesis', title: '1. Сбор жалоб и анамнеза' },
  { key: 'physicalExam', title: '2. Физикальное обследование' },
  { key: 'diagnostics', title: '3. Лабораторная и инструментальная диагностика' },
  { key: 'diagnosis', title: '4. Диагноз и клиническое мышление' },
  { key: 'treatment', title: '5. Назначение лечения и маршрутизация' },
];

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getStatusDisplay(status: SectionEvaluation['status']): {
  label: string;
  textColor: string;
} {
  switch (status) {
    case 'excellent':
      return { label: 'Отлично', textColor: 'text-emerald-700' };
    case 'good':
      return { label: 'Хорошо', textColor: 'text-sky-700' };
    case 'needs_work':
      return { label: 'Требует доработки', textColor: 'text-amber-700' };
    case 'critical':
      return { label: 'Критическое упущение', textColor: 'text-red-700' };
  }
}

function formatActionTypeLabel(actionType: AttemptAction['actionType']): string {
  const map: Record<AttemptAction['actionType'], string> = {
    chat_question: 'Вопрос студента',
    patient_reply: 'Ответ пациента',
    anamnesis_note: 'Заметка по анамнезу',
    physical_exam: 'Физикальный осмотр',
    lab_test: 'Лабораторный анализ',
    instrumental_test: 'Инструментальное исследование',
    diagnosis_draft: 'Формулировка диагноза',
    treatment_draft: 'Назначение лечения',
    case_submitted: 'Завершение кейса',
    timer_expired: 'Истечение времени',
  };
  return map[actionType] || actionType;
}

export function AttemptReportModal({
  attempt,
  clinicalCase,
  viewerRole,
  viewerUid,
  isBootstrapAdmin,
  onClose,
}: AttemptReportModalProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>('evaluation');
  const [messages, setMessages] = useState<AttemptMessage[]>([]);
  const [actions, setActions] = useState<AttemptAction[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [detailsError, setDetailsError] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingDetails(true);
    setDetailsError('');
    fetchAttemptDetails(attempt.id, viewerRole, viewerUid, isBootstrapAdmin)
      .then(({ messages: msgs, actions: acts }) => {
        if (!active) return;
        setMessages(msgs);
        setActions(acts);
        setLoadingDetails(false);
      })
      .catch((err) => {
        if (!active) return;
        setDetailsError(err instanceof Error ? err.message : 'Не удалось загрузить детали действий.');
        setLoadingDetails(false);
      });
    return () => {
      active = false;
    };
  }, [attempt.id, viewerRole, viewerUid, isBootstrapAdmin]);

  const handleDownloadTxt = () => {
    const ev = attempt.evaluation;
    const lines: string[] = [
      `ОТЧЕТ О ПРОХОЖДЕНИИ КЛИНИЧЕСКОГО КЕЙСА`,
      `==================================================`,
      `Кейс: ${attempt.caseTitle}`,
      `Студент: ${attempt.studentName} (${attempt.studentGroup})`,
      `Статус: ${attempt.status === 'timed_out' ? 'Завершен по истечении времени' : 'Завершен студентом'}`,
      `Затраченное время: ${formatDuration(attempt.durationSeconds)} (лимит: ${attempt.timeLimitMinutes > 0 ? `${attempt.timeLimitMinutes} мин` : 'без ограничения'})`,
      `Итоговый балл: ${ev ? `${ev.totalScore} / 100` : '—'}`,
      ``,
      `1. ОЦЕНКА ИИ ПО РАЗДЕЛАМ`,
      `--------------------------------------------------`,
    ];

    if (ev) {
      lines.push(`Общее резюме: ${ev.overallSummary}`);
      lines.push('');
      for (const sec of SECTION_LABELS) {
        const data = ev.sections[sec.key];
        lines.push(`${sec.title}: ${data.score}/${data.maxScore} (${getStatusDisplay(data.status).label})`);
        lines.push(`Обратная связь: ${data.feedback}`);
        if (data.missedItems.length > 0) {
          lines.push(`Упущено: ${data.missedItems.join('; ')}`);
        }
        if (data.unnecessaryActions.length > 0) {
          lines.push(`Лишние действия: ${data.unnecessaryActions.join('; ')}`);
        }
        lines.push('');
      }
    }

    lines.push(`2. РЕШЕНИЕ СТУДЕНТА`);
    lines.push(`--------------------------------------------------`);
    lines.push(`Заметки по анамнезу: ${attempt.studentSummaryNotes || '(нет)'}`);
    lines.push(`Физикальные осмотры: ${attempt.orderedPhysicalExams.map((e) => e.name).join(', ') || '(нет)'}`);
    lines.push(`Лабораторные анализы: ${attempt.orderedLabTests.map((t) => t.name).join(', ') || '(нет)'}`);
    lines.push(`Инструментальные исследования: ${attempt.orderedInstrumentalTests.map((t) => t.name).join(', ') || '(нет)'}`);
    lines.push(`Основной диагноз: ${attempt.submittedDiagnosis?.primary || '(не указан)'}`);
    lines.push(`Дифференциальный диагноз: ${attempt.submittedDiagnosis?.differential || '(не указан)'}`);
    lines.push(`Обоснование: ${attempt.submittedDiagnosis?.reasoning || '(не указано)'}`);
    lines.push(`Медикаментозное лечение: ${attempt.submittedTreatment?.medications || '(не указано)'}`);
    lines.push(`Немедикаментозное лечение: ${attempt.submittedTreatment?.nonPharmacological || '(не указано)'}`);
    lines.push(`Мониторинг и маршрутизация: ${attempt.submittedTreatment?.monitoring || '(не указано)'}`);
    lines.push('');

    lines.push(`3. СТЕНОГРАММА ДИАЛОГА (${messages.length} сообщений)`);
    lines.push(`--------------------------------------------------`);
    for (const m of messages) {
      lines.push(`[${formatDuration(m.elapsedSeconds)}] ${m.sender === 'student' ? 'Студент' : 'Пациент'}: ${m.text}`);
    }
    lines.push('');

    lines.push(`4. ХРОНОЛОГИЧЕСКИЙ ЖУРНАЛ ДЕЙСТВИЙ (${actions.length} событий)`);
    lines.push(`--------------------------------------------------`);
    for (const a of actions) {
      lines.push(`[${formatDuration(a.elapsedSeconds)}] ${formatActionTypeLabel(a.actionType)} — ${a.title}${a.detail ? ` | ${a.detail}` : ''}`);
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `report_${attempt.studentName.replace(/\s+/g, '_')}_${attempt.id}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const ev = attempt.evaluation;
  const startedDate = toMillis(attempt.startedAt)
    ? new Date(toMillis(attempt.startedAt)).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Только что';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
              <span>{attempt.studentName}</span>
              <span aria-hidden="true">·</span>
              <span>{attempt.studentGroup}</span>
              <span aria-hidden="true">·</span>
              <span>{startedDate}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Время: {formatDuration(attempt.durationSeconds)}
              </span>
              {attempt.status === 'timed_out' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 font-medium">Завершен по таймеру</span>
                </>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 truncate">
              {attempt.caseTitle}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0 no-print">
            {ev && (
              <div className="pr-3 border-r border-slate-200 text-right">
                <div className="text-xs text-slate-500">Итоговый балл</div>
                <div className="text-2xl font-bold text-slate-900 tabular-nums">
                  {ev.totalScore} <span className="text-sm font-normal text-slate-400">/ 100</span>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Скачать отчет
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              Печать
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть отчет"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center gap-1 overflow-x-auto no-print">
          <button
            type="button"
            onClick={() => setActiveTab('evaluation')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'evaluation'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Award className="w-4 h-4" />
            Оценка ИИ по разделам
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('comparison')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'comparison'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            Назначения и эталон
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transcript')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'transcript'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            Стенограмма диалога ({messages.length || attempt.messagesCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('actions')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'actions'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListChecks className="w-4 h-4" />
            Журнал всех действий ({actions.length || attempt.actionsCount})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'evaluation' && (
            <>
              {!ev ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Попытка еще не завершена или оценка ИИ отсутствует.
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Summary Block */}
                  <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-5">
                    <div className="text-xs font-medium text-slate-500 mb-1.5">
                      Заключение клинического эксперта ИИ
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed">
                      {ev.overallSummary}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-5 pt-5 border-t border-slate-200">
                      <div>
                        <div className="text-xs font-semibold text-emerald-700 mb-2">
                          Сильные стороны
                        </div>
                        {ev.strengths.length > 0 ? (
                          <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                            {ev.strengths.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-400">Не отмечены</p>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-red-700 mb-2">
                          Критические ошибки и риски
                        </div>
                        {ev.criticalErrors.length > 0 ? (
                          <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                            {ev.criticalErrors.map((e, idx) => (
                              <li key={idx}>{e}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-400">Критических ошибок не выявлено</p>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-sky-700 mb-2">
                          Рекомендации студенту
                        </div>
                        {ev.recommendations.length > 0 ? (
                          <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                            {ev.recommendations.map((r, idx) => (
                              <li key={idx}>{r}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-400">Нет дополнительных рекомендаций</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 5 Section Breakdown */}
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                    {SECTION_LABELS.map(({ key, title }) => {
                      const sec = ev.sections[key];
                      const statusMeta = getStatusDisplay(sec.status);
                      return (
                        <div key={key} className="p-5">
                          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                            <div className="flex items-center gap-2.5">
                              {sec.status === 'excellent' || sec.status === 'good' ? (
                                <CheckCircle2 className={`w-4 h-4 shrink-0 ${statusMeta.textColor}`} />
                              ) : (
                                <AlertCircle className={`w-4 h-4 shrink-0 ${statusMeta.textColor}`} />
                              )}
                              <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                            </div>
                            <div className="flex items-center gap-3 text-xs">
                              <span className={`font-medium ${statusMeta.textColor}`}>
                                {statusMeta.label}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                {sec.score} / {sec.maxScore}
                              </span>
                            </div>
                          </div>

                          <p className="text-sm text-slate-700 leading-relaxed mb-3">
                            {sec.feedback}
                          </p>

                          {(sec.missedItems.length > 0 || sec.unnecessaryActions.length > 0) && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
                              {sec.missedItems.length > 0 && (
                                <div>
                                  <span className="font-medium text-amber-800 block mb-1">
                                    Что упущено:
                                  </span>
                                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                                    {sec.missedItems.map((item, idx) => (
                                      <li key={idx}>{item}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {sec.unnecessaryActions.length > 0 && (
                                <div>
                                  <span className="font-medium text-red-800 block mb-1">
                                    Лишние / необоснованные действия:
                                  </span>
                                  <ul className="list-disc pl-4 space-y-1 text-slate-600">
                                    {sec.unnecessaryActions.map((item, idx) => (
                                      <li key={idx}>{item}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'comparison' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border border-slate-200 rounded-lg p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Stethoscope className="w-4 h-4 text-sky-600" />
                    Ответы студента
                  </h3>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Заметки по анамнезу</div>
                    <p className="text-sm text-slate-800 whitespace-pre-line">
                      {attempt.studentSummaryNotes || 'Не заполнены'}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-medium text-slate-500 mb-1">Основной диагноз</div>
                    <p className="text-sm font-medium text-slate-900">
                      {attempt.submittedDiagnosis?.primary || 'Не указан'}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Дифференциальный ряд</div>
                    <p className="text-sm text-slate-700 whitespace-pre-line">
                      {attempt.submittedDiagnosis?.differential || 'Не указан'}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Обоснование диагноза</div>
                    <p className="text-sm text-slate-700 whitespace-pre-line">
                      {attempt.submittedDiagnosis?.reasoning || 'Не указано'}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-medium text-slate-500 mb-1">Медикаментозная терапия</div>
                    <p className="text-sm text-slate-800 whitespace-pre-line">
                      {attempt.submittedTreatment?.medications || 'Не назначена'}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Режим и немедикаментозные меры</div>
                    <p className="text-sm text-slate-700 whitespace-pre-line">
                      {attempt.submittedTreatment?.nonPharmacological || 'Не указаны'}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Мониторинг и маршрутизация</div>
                    <p className="text-sm text-slate-700 whitespace-pre-line">
                      {attempt.submittedTreatment?.monitoring || 'Не указаны'}
                    </p>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-5 bg-[#F8FAFC] space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Эталон клинического кейса
                  </h3>
                  {clinicalCase ? (
                    <>
                      <div>
                        <div className="text-xs font-medium text-slate-500 mb-1">Эталонный диагноз</div>
                        <p className="text-sm font-semibold text-emerald-800">
                          {clinicalCase.correctDiagnosis}
                        </p>
                      </div>
                      <div>
                        <div className="text-xs font-medium text-slate-500 mb-1">Дифференциальные диагнозы</div>
                        <ul className="list-disc pl-4 text-sm text-slate-700 space-y-1">
                          {clinicalCase.differentialDiagnoses.map((d, i) => (
                            <li key={i}>{d}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="pt-3 border-t border-slate-200">
                        <div className="text-xs font-medium text-slate-500 mb-1">Эталонная тактика лечения</div>
                        <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                          {clinicalCase.correctTreatment}
                        </p>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">
                      Эталон кейса недоступен (возможно, кейс был удален).
                    </p>
                  )}
                </div>
              </div>

              {/* Ordered exams & tests summary */}
              <div className="border border-slate-200 rounded-lg p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Выполненные осмотры и назначенные исследования
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-700 mb-2">
                      Физикальные ({attempt.orderedPhysicalExams.length})
                    </div>
                    {attempt.orderedPhysicalExams.length === 0 ? (
                      <p className="text-slate-400">Не проводились</p>
                    ) : (
                      <ul className="space-y-2">
                        {attempt.orderedPhysicalExams.map((e, i) => (
                          <li key={i} className="pb-2 border-b border-slate-100 last:border-b-0">
                            <div className="font-medium text-slate-900">{e.name}</div>
                            <div className="text-slate-500 mt-0.5">{e.result}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700 mb-2">
                      Лабораторные ({attempt.orderedLabTests.length})
                    </div>
                    {attempt.orderedLabTests.length === 0 ? (
                      <p className="text-slate-400">Не назначались</p>
                    ) : (
                      <ul className="space-y-2">
                        {attempt.orderedLabTests.map((t, i) => (
                          <li key={i} className="pb-2 border-b border-slate-100 last:border-b-0">
                            <div className="font-medium text-slate-900">{t.name}</div>
                            <div className="text-slate-500 mt-0.5">{t.result}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700 mb-2">
                      Инструментальные ({attempt.orderedInstrumentalTests.length})
                    </div>
                    {attempt.orderedInstrumentalTests.length === 0 ? (
                      <p className="text-slate-400">Не назначались</p>
                    ) : (
                      <ul className="space-y-2">
                        {attempt.orderedInstrumentalTests.map((t, i) => (
                          <li key={i} className="pb-2 border-b border-slate-100 last:border-b-0">
                            <div className="font-medium text-slate-900">{t.name}</div>
                            <div className="text-slate-500 mt-0.5">{t.result}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'transcript' && (
            <div className="space-y-3">
              {loadingDetails ? (
                <div className="py-10 text-center text-sm text-slate-500">Загрузка стенограммы...</div>
              ) : detailsError ? (
                <div className="py-6 text-sm text-red-700">{detailsError}</div>
              ) : messages.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Студент не задал вопросов виртуальному пациенту.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {messages.map((m) => (
                    <div key={m.id} className="p-4 flex items-start gap-4">
                      <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0 pt-0.5">
                        [{formatDuration(m.elapsedSeconds)}]
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={`text-xs font-semibold mb-1 ${m.sender === 'student' ? 'text-sky-700' : 'text-slate-700'}`}>
                          {m.sender === 'student' ? 'Студент' : 'Виртуальный пациент'}
                        </div>
                        <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                          {m.text}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'actions' && (
            <div>
              {loadingDetails ? (
                <div className="py-10 text-center text-sm text-slate-500">Загрузка хронологии действий...</div>
              ) : detailsError ? (
                <div className="py-6 text-sm text-red-700">{detailsError}</div>
              ) : actions.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Зафиксированные действия отсутствуют.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4 whitespace-nowrap">Время</th>
                        <th className="py-3 px-4 whitespace-nowrap">Тип действия</th>
                        <th className="py-3 px-4">Действие</th>
                        <th className="py-3 px-4">Детали / Результат</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {actions.map((act) => (
                        <tr key={act.id} className="hover:bg-slate-50/70 align-top">
                          <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              {formatDuration(act.elapsedSeconds)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                            {formatActionTypeLabel(act.actionType)}
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-slate-900">
                            {act.title}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 max-w-md break-words whitespace-pre-line">
                            {act.detail || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
