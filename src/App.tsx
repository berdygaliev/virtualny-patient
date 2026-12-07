import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  LogIn,
  LogOut,
  Loader2,
  Stethoscope,
  Clock,
  Brain,
  ClipboardList,
  UserCog,
  X,
} from 'lucide-react';
import { auth, googleProvider, BOOTSTRAP_ADMIN_EMAIL } from './firebase';
import {
  createSimulationAttempt,
  ensureUserProfile,
  subscribeAttempts,
  subscribeCases,
  updateMyProfileDetails,
} from './services/firestoreService';
import { HERO_CLINIC_IMAGE } from './data/seedCases';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TeacherStudio } from './components/TeacherStudio';
import { StudentPortal } from './components/StudentPortal';
import { StudentSimulationWorkspace } from './components/StudentSimulationWorkspace';
import { AttemptReportModal } from './components/AttemptReportModal';
import type { ClinicalCase, SimulationAttempt, UserProfile, UserRole } from './types';

function MainApp() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  // Teacher can switch workspace view between 'teacher' and 'student' (toolbar below header)
  const [workspaceMode, setWorkspaceMode] = useState<UserRole>('student');

  const [cases, setCases] = useState<ClinicalCase[]>([]);
  const [attempts, setAttempts] = useState<SimulationAttempt[]>([]);

  const [activeSimulation, setActiveSimulation] = useState<{
    clinicalCase: ClinicalCase;
    attempt: SimulationAttempt;
  } | null>(null);

  const [justCompletedAttempt, setJustCompletedAttempt] = useState<SimulationAttempt | null>(null);

  // Profile editor modal
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGroup, setEditGroup] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const isBootstrapAdmin =
    Boolean(authUser?.emailVerified) && authUser?.email === BOOTSTRAP_ADMIN_EMAIL;

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthError('');
      if (user && user.email) {
        try {
          const prof = await ensureUserProfile(
            user.uid,
            user.email,
            user.displayName || user.email.split('@')[0]
          );
          setProfile(prof);
          setWorkspaceMode(prof.role);
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Не удалось загрузить профиль пользователя.'
          );
        }
      } else {
        setProfile(null);
        setCases([]);
        setAttempts([]);
        setActiveSimulation(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !profile) return;
    const effectiveRole: UserRole =
      profile.role === 'teacher' ? workspaceMode : 'student';

    const unsubCases = subscribeCases(
      effectiveRole,
      profile.uid,
      isBootstrapAdmin,
      setCases
    );
    const unsubAttempts = subscribeAttempts(
      effectiveRole,
      profile.uid,
      isBootstrapAdmin,
      setAttempts
    );

    return () => {
      unsubCases();
      unsubAttempts();
    };
  }, [authReady, profile, workspaceMode, isBootstrapAdmin]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Не удалось выполнить вход через Google.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setActiveSimulation(null);
    await signOut(auth);
  };

  const handleOpenProfileEditor = () => {
    if (!profile) return;
    setEditName(profile.displayName);
    setEditGroup(profile.groupName);
    setProfileModalOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!profile) return;
    setSavingProfile(true);
    try {
      await updateMyProfileDetails(profile.uid, editName, editGroup);
      setProfile({
        ...profile,
        displayName: editName.trim() || profile.displayName,
        groupName: editGroup.trim() || profile.groupName,
      });
      setProfileModalOpen(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePreviewAsStudent = async (clinicalCase: ClinicalCase) => {
    if (!profile) return;
    const attempt = await createSimulationAttempt(clinicalCase, profile);
    setActiveSimulation({ clinicalCase, attempt });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-sky-600" />
          Загрузка клинической платформы...
        </div>
      </div>
    );
  }

  // Full-screen active simulation cockpit
  if (activeSimulation && profile) {
    return (
      <StudentSimulationWorkspace
        clinicalCase={activeSimulation.clinicalCase}
        attempt={activeSimulation.attempt}
        onExit={() => setActiveSimulation(null)}
        onCompleted={(completed) => {
          setActiveSimulation(null);
          setJustCompletedAttempt(completed);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            ClinSim
          </a>

          {/* Zone 2: Concise single-line nav links */}
          {!profile ? (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                Этапы приема
              </a>
              <a href="#patient-ai" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                Виртуальный пациент
              </a>
              <a href="#evaluation" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                Оценка ИИ
              </a>
              <a href="#reports" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
                Отчеты
              </a>
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <button
                type="button"
                onClick={handleOpenProfileEditor}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                {profile.displayName}
              </button>
              <span className="text-slate-400 whitespace-nowrap shrink-0">
                {profile.groupName}
              </span>
            </nav>
          )}

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {!profile ? (
              <button
                type="button"
                disabled={signingIn}
                onClick={handleSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                Войти через Google
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-4 h-4" />
                Выйти
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-4">
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {authError}
          </div>
        </div>
      )}

      {/* Main Viewport */}
      {!profile ? (
        <main id="top" className="flex-1">
          {/* Hero Split */}
          <section className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                <div className="text-xs font-medium text-sky-700">
                  Клинический тренажер для медицинского образования
                </div>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-900 tracking-tight leading-[1.15] [text-wrap:balance]">
                  Виртуальный пациент для отработки клинического мышления
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  Преподаватель задает клинический сценарий, тон и характер пациента с помощью ИИ. Студент проводит прием в условиях таймера: собирает анамнез без медицинских подсказок, назначает обследования, ставит диагноз и получает детальный разбор каждого шага.
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={handleSignIn}
                    className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {signingIn ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                    Начать работу через Google
                  </button>
                  <a
                    href="#workflow"
                    className="px-5 py-3 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    Как проходит симуляция
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img
                    src={HERO_CLINIC_IMAGE}
                    alt="Клиническая консультация с виртуальным пациентом"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* 4-column workflow strip below hero */}
            <div
              id="workflow"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-12 pt-10 border-t border-slate-200"
            >
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                <Stethoscope className="w-5 h-5 text-sky-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  01. Реалистичный опрос
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Пациент говорит бытовым языком, не использует медицинские термины и не подсказывает диагноз.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                <ClipboardList className="w-5 h-5 text-sky-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  02. Осмотр и анализы
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Студент самостоятельно выбирает физикальные пробы, лабораторные и инструментальные тесты.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                <Clock className="w-5 h-5 text-sky-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  03. Контроль времени
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Преподаватель задает лимит времени на консультацию. По истечении таймера кейс автоматически сдается.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                <Brain className="w-5 h-5 text-sky-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  04. Оценка ИИ и отчет
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  ИИ выставляет баллы по 5 разделам, а преподаватель видит полную хронологию действий студента.
                </p>
              </div>
            </div>
          </section>

          {/* Architectural Details Section */}
          <section id="patient-ai" className="bg-white border-y border-slate-200 py-14">
            <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Настройка личности пациента
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Для каждого кейса преподаватель определяет стиль речи (лаконичный, обстоятельный, бытовой), тон (тревожный, раздражительный, спокойный) и характерные черты поведения.
                </p>
              </div>
              <div id="evaluation" className="space-y-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Пошаговая аттестация по ОСКЭ
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  После завершения приема ИИ оценивает сбор жалоб и анамнеза, физикальное обследование, рациональность диагностики, формулировку диагноза и план лечения (до 100 баллов).
                </p>
              </div>
              <div id="reports" className="space-y-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Протокол действий для преподавателя
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  В журнале попыток доступна полная стенограмма диалога, поминутный хронологический журнал всех назначений, сравнение с эталоном и экспорт отчета в файл или на печать.
                </p>
              </div>
            </div>
          </section>
        </main>
      ) : (
        <main className="flex-1">
          {/* Workspace Toolbar (Mode Switch + Profile Button placed BELOW header per Top Bar Contract) */}
          <div className="bg-white border-b border-slate-200 px-4 sm:px-8 py-2.5">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span>
                  Роль: <strong className="text-slate-800">{profile.role === 'teacher' ? 'Преподаватель' : 'Студент'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleOpenProfileEditor}
                  className="inline-flex items-center gap-1.5 text-sky-700 hover:underline font-medium"
                >
                  <UserCog className="w-3.5 h-3.5" />
                  Настроить имя и группу
                </button>
              </div>

              {profile.role === 'teacher' && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('teacher')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      workspaceMode === 'teacher'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Кабинет преподавателя
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('student')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      workspaceMode === 'student'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Режим студента
                  </button>
                </div>
              )}
            </div>
          </div>

          {profile.role === 'teacher' && workspaceMode === 'teacher' ? (
            <TeacherStudio
              currentUser={profile}
              isBootstrapAdmin={isBootstrapAdmin}
              cases={cases}
              attempts={attempts}
              onPreviewCaseAsStudent={handlePreviewAsStudent}
            />
          ) : (
            <StudentPortal
              currentUser={profile}
              isBootstrapAdmin={isBootstrapAdmin}
              cases={cases}
              attempts={attempts}
              onStartSimulation={(clinicalCase, attempt) =>
                setActiveSimulation({ clinicalCase, attempt })
              }
            />
          )}
        </main>
      )}

      <footer className="bg-white border-t border-slate-200 px-4 sm:px-8 py-5 text-xs text-slate-500 no-print">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>ClinSim — Образовательная клиническая симуляция</span>
          <span>Обучение сбору анамнеза, диагностике и клиническому мышлению</span>
        </div>
      </footer>

      {/* Profile Editor Modal */}
      {profileModalOpen && profile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Профиль участника
              </h2>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ФИО
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Учебная группа или кафедра
                </label>
                <input
                  type="text"
                  value={editGroup}
                  onChange={(e) => setEditGroup(e.target.value)}
                  placeholder="Например: ОМ-402"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={savingProfile}
                onClick={handleSaveProfile}
                className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
              >
                {savingProfile ? 'Сохранение...' : 'Сохранить'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Immediate AI Feedback Modal right after completing a simulation */}
      {justCompletedAttempt && profile && (
        <AttemptReportModal
          attempt={justCompletedAttempt}
          clinicalCase={cases.find((c) => c.id === justCompletedAttempt.caseId)}
          viewerRole="student"
          viewerUid={profile.uid}
          isBootstrapAdmin={isBootstrapAdmin}
          onClose={() => setJustCompletedAttempt(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
