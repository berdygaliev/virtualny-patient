import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  Play,
  FileText,
  Users,
  BookOpen,
  BarChart3,
  CheckCircle2,
  Clock,
  Loader2,
} from 'lucide-react';
import {
  deleteClinicalCase,
  saveClinicalCase,
  seedTemplateCases,
  setUserRoleByAdmin,
  subscribeAllUserProfiles,
  toMillis,
} from '../services/firestoreService';
import { SEED_CASES, PATIENT_AVATAR_MAP } from '../data/seedCases';
import { TeacherCaseEditorModal } from './TeacherCaseEditorModal';
import { AttemptReportModal } from './AttemptReportModal';
import type { ClinicalCase, SimulationAttempt, UserProfile } from '../types';

interface TeacherStudioProps {
  currentUser: UserProfile;
  isBootstrapAdmin: boolean;
  cases: ClinicalCase[];
  attempts: SimulationAttempt[];
  onPreviewCaseAsStudent: (clinicalCase: ClinicalCase) => void;
}

type StudioTab = 'cases' | 'results' | 'users';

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

export function TeacherStudio({
  currentUser,
  isBootstrapAdmin,
  cases,
  attempts,
  onPreviewCaseAsStudent,
}: TeacherStudioProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('cases');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<ClinicalCase | null>(null);
  const [selectedAttempt, setSelectedAttempt] = useState<SimulationAttempt | null>(null);

  const [caseSearch, setCaseSearch] = useState('');
  const [resultSearch, setResultSearch] = useState('');
  const [resultCaseFilter, setResultCaseFilter] = useState('all');
  const [seeding, setSeeding] = useState(false);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);

  useEffect(() => {
    if (!isBootstrapAdmin) return;
    const unsub = subscribeAllUserProfiles(setAllUsers);
    return () => unsub();
  }, [isBootstrapAdmin]);

  const completedAttempts = useMemo(
    () => attempts.filter((a) => a.status !== 'in_progress'),
    [attempts]
  );

  const avgScore = useMemo(() => {
    const scored = completedAttempts.filter((a) => a.evaluation);
    if (scored.length === 0) return null;
    const total = scored.reduce((sum, a) => sum + (a.evaluation?.totalScore || 0), 0);
    return Math.round(total / scored.length);
  }, [completedAttempts]);

  const filteredCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    if (!q) return cases;
    return cases.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.specialty.toLowerCase().includes(q) ||
        c.patientName.toLowerCase().includes(q) ||
        c.correctDiagnosis.toLowerCase().includes(q)
    );
  }, [cases, caseSearch]);

  const filteredAttempts = useMemo(() => {
    const q = resultSearch.trim().toLowerCase();
    return attempts.filter((a) => {
      if (resultCaseFilter !== 'all' && a.caseId !== resultCaseFilter) return false;
      if (!q) return true;
      return (
        a.studentName.toLowerCase().includes(q) ||
        a.studentGroup.toLowerCase().includes(q) ||
        a.caseTitle.toLowerCase().includes(q)
      );
    });
  }, [attempts, resultSearch, resultCaseFilter]);

  const handleSeedCases = async () => {
    setSeeding(true);
    try {
      await seedTemplateCases(SEED_CASES, currentUser.uid, currentUser.displayName);
    } finally {
      setSeeding(false);
    }
  };

  const handleTogglePublish = async (c: ClinicalCase) => {
    await saveClinicalCase({ ...c, isPublished: !c.isPublished }, false);
  };

  const handleDeleteCase = async (caseId: string) => {
    await deleteClinicalCase(caseId);
  };

  const handleRoleToggle = async (target: UserProfile) => {
    if (target.uid === currentUser.uid) return;
    setUpdatingRoleUid(target.uid);
    try {
      const nextRole = target.role === 'teacher' ? 'student' : 'teacher';
      await setUserRoleByAdmin(target.uid, nextRole, currentUser.uid);
    } finally {
      setUpdatingRoleUid(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Studio Header & Metrics Row */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Кабинет преподавателя
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
            Создавайте клинические кейсы с помощью ИИ, настраивайте характер и лимит времени виртуального пациента и изучайте подробные отчеты студентов.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {cases.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedCases}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
              Загрузить 3 примера кейсов
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingCase(null);
              setEditorOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Создать кейс с ИИ
          </button>
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Всего кейсов</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {cases.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Опубликовано для студентов</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {cases.filter((c) => c.isPublished).length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Завершенных прохождений</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {completedAttempts.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Средний балл студентов</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
            {avgScore !== null ? `${avgScore} / 100` : '—'}
          </div>
        </div>
      </div>

      {/* Workspace Segmented Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('cases')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'cases'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Клинические кейсы ({cases.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('results')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'results'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Результаты студентов ({attempts.length})
          </button>
          {isBootstrapAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'users'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              Роли и пользователи ({allUsers.length})
            </button>
          )}
        </div>

        {activeTab === 'cases' && (
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={caseSearch}
              onChange={(e) => setCaseSearch(e.target.value)}
              placeholder="Поиск по названию, диагнозу..."
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        )}

        {activeTab === 'results' && (
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={resultSearch}
                onChange={(e) => setResultSearch(e.target.value)}
                placeholder="Поиск студента или группы..."
                className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <select
              value={resultCaseFilter}
              onChange={(e) => setResultCaseFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="all">Все кейсы</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tab 1: Cases List */}
      {activeTab === 'cases' && (
        <>
          {filteredCases.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                Клинические кейсы пока не созданы
              </h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Сгенерируйте первый клинический сценарий с помощью ИИ или загрузите три готовых демонстрационных кейса (кардиология, пульмонология, хирургия).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCase(null);
                    setEditorOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Создать кейс с ИИ
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedCases}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  {seeding && <Loader2 className="w-4 h-4 animate-spin" />}
                  Загрузить 3 готовых кейса
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredCases.map((c) => {
                const avatarSrc = PATIENT_AVATAR_MAP[c.avatarKey] || PATIENT_AVATAR_MAP.middle_aged;
                const caseAttemptsCount = attempts.filter((a) => a.caseId === c.id).length;
                return (
                  <article
                    key={c.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-4">
                      {/* Quiet 1-line unboxed metadata */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-700">{c.specialty}</span>
                          <span aria-hidden="true">·</span>
                          <span>{getDifficultyLabel(c.difficulty)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {c.timeLimitMinutes > 0 ? `${c.timeLimitMinutes} мин` : 'Без таймера'}
                          </span>
                        </div>
                        <span
                          className={`font-medium ${
                            c.isPublished ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {c.isPublished ? 'Опубликован' : 'Черновик'}
                        </span>
                      </div>

                      <div className="flex items-start gap-4">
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
                            Пациент: {c.patientName}, {c.patientAge} лет · Стиль: {c.communicationStyle}
                          </div>
                        </div>
                      </div>

                      <p className="text-sm text-slate-600 line-clamp-2">
                        {c.chiefComplaintBrief}
                      </p>

                      <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                        <div>
                          <span className="font-medium text-slate-700">Тон и характер: </span>
                          {c.communicationTone} — {c.personalityTraits}
                        </div>
                        <div>
                          <span className="font-medium text-slate-700">Эталонный диагноз: </span>
                          {c.correctDiagnosis}
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-500 tabular-nums">
                        Попыток студентов: {caseAttemptsCount}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onPreviewCaseAsStudent(c)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Тест кейса
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(c)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {c.isPublished ? 'Скрыть' : 'Опубликовать'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCase(c);
                            setEditorOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Изменить
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCase(c.id)}
                          aria-label="Удалить кейс"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Tab 2: Student Results Table */}
      {activeTab === 'results' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredAttempts.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Пока нет зафиксированных попыток прохождения кейсов студентами.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-4">Студент</th>
                    <th className="py-3.5 px-4">Клинический кейс</th>
                    <th className="py-3.5 px-4">Статус</th>
                    <th className="py-3.5 px-4 text-right">Время</th>
                    <th className="py-3.5 px-4 text-right">Вопросы / Действия</th>
                    <th className="py-3.5 px-4 text-right">Балл ИИ</th>
                    <th className="py-3.5 px-4 text-right">Отчет</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAttempts.map((att) => {
                    const started = toMillis(att.startedAt)
                      ? new Date(toMillis(att.startedAt)).toLocaleDateString('ru-RU')
                      : '—';
                    return (
                      <tr key={att.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">{att.studentName}</div>
                          <div className="text-xs text-slate-500">
                            {att.studentGroup} · {started}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="text-slate-800 truncate">{att.caseTitle}</div>
                          <div className="text-xs text-slate-500 truncate">
                            Диагноз студента: {att.submittedDiagnosis?.primary || '—'}
                          </div>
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
                              Таймер истек
                            </span>
                          )}
                          {att.status === 'in_progress' && (
                            <span className="text-sky-700 font-medium">В процессе</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {formatDuration(att.durationSeconds)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {att.messagesCount} / {att.actionsCount}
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
                            Подробный отчет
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

      {/* Tab 3: Users & Roles Management (Bootstrap Admin only) */}
      {activeTab === 'users' && isBootstrapAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Управление ролями преподавателей и студентов
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Новые пользователи по умолчанию регистрируются как студенты. Вы можете выдать права преподавателя коллегам в один клик.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Имя пользователя</th>
                  <th className="py-3 px-4">Группа / Подразделение</th>
                  <th className="py-3 px-4">Текущая роль</th>
                  <th className="py-3 px-4 text-right">Действие</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{u.displayName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{u.groupName}</td>
                    <td className="py-3 px-4 text-xs font-medium">
                      {u.role === 'teacher' ? (
                        <span className="text-sky-700">Преподаватель</span>
                      ) : (
                        <span className="text-slate-600">Студент</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {u.uid === currentUser.uid ? (
                        <span className="text-xs text-slate-400">Главный администратор</span>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingRoleUid === u.uid}
                          onClick={() => handleRoleToggle(u)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                        >
                          {updatingRoleUid === u.uid
                            ? 'Сохранение...'
                            : u.role === 'teacher'
                              ? 'Сделать студентом'
                              : 'Назначить преподавателем'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editorOpen && (
        <TeacherCaseEditorModal
          existingCase={editingCase}
          teacherId={currentUser.uid}
          teacherName={currentUser.displayName}
          onClose={() => setEditorOpen(false)}
          onSaved={() => setEditorOpen(false)}
        />
      )}

      {selectedAttempt && (
        <AttemptReportModal
          attempt={selectedAttempt}
          clinicalCase={cases.find((c) => c.id === selectedAttempt.caseId)}
          viewerRole="teacher"
          viewerUid={currentUser.uid}
          isBootstrapAdmin={isBootstrapAdmin}
          onClose={() => setSelectedAttempt(null)}
        />
      )}
    </div>
  );
}
