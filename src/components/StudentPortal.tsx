import { useMemo, useState } from 'react';
import { Play, FileText, Search, Clock, CheckCircle2, Loader2 } from 'lucide-react';
import { createSimulationAttempt, toMillis } from '../services/firestoreService';
import { PATIENT_AVATAR_MAP } from '../data/seedCases';
import { AttemptReportModal } from './AttemptReportModal';
import type { ClinicalCase, SimulationAttempt, UserProfile } from '../types';

interface StudentPortalProps {
  currentUser: UserProfile;
  isBootstrapAdmin: boolean;
  cases: ClinicalCase[];
  attempts: SimulationAttempt[];
  onStartSimulation: (clinicalCase: ClinicalCase, attempt: SimulationAttempt) => void;
}

type StudentTab = 'catalog' | 'history';

function getDifficultyLabel(diff: ClinicalCase['difficulty']): string {
  switch (diff) {
    case 'basic':
      return 'Базовый';
    case 'intermediate':
      return 'Средний';
    case 'advanced':
      return 'Продвинутый';
  }
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function StudentPortal({
  currentUser,
  isBootstrapAdmin,
  cases,
  attempts,
  onStartSimulation,
}: StudentPortalProps) {
  const [activeTab, setActiveTab] = useState<StudentTab>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [startingCaseId, setStartingCaseId] = useState<string | null>(null);
  const [selectedAttempt, setSelectedAttempt] = useState<SimulationAttempt | null>(null);

  const publishedCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases
      .filter((c) => c.isPublished)
      .filter(
        (c) =>
          !q ||
          c.title.toLowerCase().includes(q) ||
          c.specialty.toLowerCase().includes(q) ||
          c.patientName.toLowerCase().includes(q)
      );
  }, [cases, searchQuery]);

  const myCompleted = useMemo(
    () => attempts.filter((a) => a.status !== 'in_progress'),
    [attempts]
  );

  const handleStart = async (clinicalCase: ClinicalCase) => {
    setStartingCaseId(clinicalCase.id);
    try {
      const attempt = await createSimulationAttempt(clinicalCase, currentUser);
      onStartSimulation(clinicalCase, attempt);
    } finally {
      setStartingCaseId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Клинические тренажеры
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
            Проведите опрос виртуального пациента, назначьте физикальные, лабораторные и инструментальные исследования, поставьте диагноз и назначьте лечение.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start md:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'catalog'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Доступные кейсы ({publishedCases.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Мои результаты ({myCompleted.length})
          </button>
        </div>
      </div>

      {activeTab === 'catalog' && (
        <>
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по специальности или сценарию..."
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {publishedCases.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
              Опубликованных клинических кейсов пока нет. Преподаватель скоро добавит задания.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {publishedCases.map((c) => {
                const avatarSrc = PATIENT_AVATAR_MAP[c.avatarKey] || PATIENT_AVATAR_MAP.middle_aged;
                const prevAttempts = myCompleted.filter((a) => a.caseId === c.id);
                const bestScore =
                  prevAttempts.length > 0
                    ? Math.max(...prevAttempts.map((a) => a.evaluation?.totalScore ?? 0))
                    : null;

                return (
                  <article
                    key={c.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-4">
                      {/* Unboxed metadata */}
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{c.specialty}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getDifficultyLabel(c.difficulty)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {c.timeLimitMinutes > 0 ? `${c.timeLimitMinutes} мин` : 'Без лимита'}
                        </span>
                      </div>

                      <div className="flex items-start gap-3.5">
                        <img
                          src={avatarSrc}
                          alt={c.patientName}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <h2 className="text-base font-semibold text-slate-900 leading-snug">
                            {c.title}
                          </h2>
                          <div className="text-xs text-slate-500 mt-1">
                            {c.patientName}, {c.patientAge} лет
                          </div>
                        </div>
                      </div>

                      <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">
                        «{c.chiefComplaintBrief}»
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {bestScore !== null ? `Лучший балл: ${bestScore}/100` : 'Не пройден'}
                      </span>
                      <button
                        type="button"
                        disabled={startingCaseId === c.id}
                        onClick={() => handleStart(c)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {startingCaseId === c.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        Начать прием
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {attempts.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Вы еще не проходили клинические кейсы. Перейдите во вкладку «Доступные кейсы», чтобы начать.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-4">Клинический кейс</th>
                    <th className="py-3.5 px-4">Дата</th>
                    <th className="py-3.5 px-4">Статус</th>
                    <th className="py-3.5 px-4 text-right">Время</th>
                    <th className="py-3.5 px-4 text-right">Балл ИИ</th>
                    <th className="py-3.5 px-4 text-right">Обратная связь</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attempts.map((att) => {
                    const started = toMillis(att.startedAt)
                      ? new Date(toMillis(att.startedAt)).toLocaleString('ru-RU', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—';
                    return (
                      <tr key={att.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{att.caseTitle}</div>
                          <div className="text-xs text-slate-500">
                            Ваш диагноз: {att.submittedDiagnosis?.primary || '—'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {started}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                          {att.status === 'completed' && (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Завершен
                            </span>
                          )}
                          {att.status === 'timed_out' && (
                            <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                              <Clock className="w-3.5 h-3.5" />
                              По таймеру
                            </span>
                          )}
                          {att.status === 'in_progress' && (
                            <span className="text-sky-700 font-medium">В процессе</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {formatDuration(att.durationSeconds)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {att.evaluation ? `${att.evaluation.totalScore} / 100` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedAttempt(att)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Разбор ИИ
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {selectedAttempt && (
        <AttemptReportModal
          attempt={selectedAttempt}
          clinicalCase={cases.find((c) => c.id === selectedAttempt.caseId)}
          viewerRole="student"
          viewerUid={currentUser.uid}
          isBootstrapAdmin={isBootstrapAdmin}
          onClose={() => setSelectedAttempt(null)}
        />
      )}
    </div>
  );
}
