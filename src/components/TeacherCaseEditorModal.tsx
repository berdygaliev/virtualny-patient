import { useState } from 'react';
import { Sparkles, Plus, Trash2, X, Loader2 } from 'lucide-react';
import { makeSafeId, saveClinicalCase } from '../services/firestoreService';
import type {
  CaseDifficulty,
  ClinicalCase,
  InstrumentalTestItem,
  LabTestItem,
  PhysicalExamItem,
} from '../types';

interface TeacherCaseEditorModalProps {
  existingCase?: ClinicalCase | null;
  teacherId: string;
  teacherName: string;
  onClose: () => void;
  onSaved: () => void;
}

const STYLE_PRESETS = [
  'Разговорный, бытовой, без сложных слов',
  'Лаконичный, короткие односложные ответы',
  'Обстоятельный, с подробными житейскими отступлениями',
  'Сдержанный, отвечает только на прямые вопросы',
  'Эмоциональный, образный',
];

const TONE_PRESETS = [
  'Тревожный и встревоженный',
  'Спокойный и доброжелательный',
  'Раздраженный и нетерпеливый',
  'Подавленный, уставший',
  'Настороженный и недоверчивый',
];

function createEmptyDraft(teacherId: string, teacherName: string): Omit<ClinicalCase, 'createdAt' | 'updatedAt'> {
  return {
    id: makeSafeId('case'),
    teacherId,
    teacherName,
    title: '',
    specialty: 'Терапия',
    difficulty: 'intermediate',
    isPublished: true,
    timeLimitMinutes: 15,
    patientName: '',
    patientAge: 45,
    patientGender: 'male',
    avatarKey: 'middle_aged',
    communicationStyle: STYLE_PRESETS[0],
    communicationTone: TONE_PRESETS[0],
    personalityTraits: 'Слегка преуменьшает боль, путает названия домашних лекарств.',
    chiefComplaintBrief: '',
    patientBackstory: '',
    anamnesisHiddenDetails: '',
    vitalSigns: {
      bloodPressure: '120/80 мм рт. ст.',
      heartRate: '78 уд/мин',
      respiratoryRate: '16 в мин',
      temperature: '36.6 °C',
      spo2: '98%',
    },
    physicalExams: [],
    labTests: [],
    instrumentalTests: [],
    correctDiagnosis: '',
    differentialDiagnoses: [],
    correctTreatment: '',
    evaluationRubric: {
      anamnesisFocus: '',
      physicalFocus: '',
      diagnosticsFocus: '',
      diagnosisFocus: '',
      treatmentFocus: '',
    },
  };
}

export function TeacherCaseEditorModal({
  existingCase,
  teacherId,
  teacherName,
  onClose,
  onSaved,
}: TeacherCaseEditorModalProps) {
  const isNew = !existingCase;
  const [draft, setDraft] = useState<Omit<ClinicalCase, 'createdAt' | 'updatedAt'>>(() =>
    existingCase
      ? {
          id: existingCase.id,
          teacherId: existingCase.teacherId,
          teacherName: existingCase.teacherName,
          title: existingCase.title,
          specialty: existingCase.specialty,
          difficulty: existingCase.difficulty,
          isPublished: existingCase.isPublished,
          timeLimitMinutes: existingCase.timeLimitMinutes,
          patientName: existingCase.patientName,
          patientAge: existingCase.patientAge,
          patientGender: existingCase.patientGender,
          avatarKey: existingCase.avatarKey,
          communicationStyle: existingCase.communicationStyle,
          communicationTone: existingCase.communicationTone,
          personalityTraits: existingCase.personalityTraits,
          chiefComplaintBrief: existingCase.chiefComplaintBrief,
          patientBackstory: existingCase.patientBackstory,
          anamnesisHiddenDetails: existingCase.anamnesisHiddenDetails,
          vitalSigns: { ...existingCase.vitalSigns },
          physicalExams: [...existingCase.physicalExams],
          labTests: [...existingCase.labTests],
          instrumentalTests: [...existingCase.instrumentalTests],
          correctDiagnosis: existingCase.correctDiagnosis,
          differentialDiagnoses: [...existingCase.differentialDiagnoses],
          correctTreatment: existingCase.correctTreatment,
          evaluationRubric: { ...existingCase.evaluationRubric },
        }
      : createEmptyDraft(teacherId, teacherName)
  );

  const [aiTopic, setAiTopic] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [diffText, setDiffText] = useState(
    (existingCase?.differentialDiagnoses || []).join('\n')
  );

  const handleGenerateWithAI = async () => {
    if (!aiTopic.trim()) {
      setErrorMsg('Введите клинический сценарий, диагноз или жалобу для генерации.');
      return;
    }
    setGenerating(true);
    setErrorMsg('');
    try {
      const resp = await fetch('/api/case/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: aiTopic.trim(),
          specialty: draft.specialty,
          difficulty: draft.difficulty,
          patientAge: draft.patientAge || null,
          patientGender: draft.patientGender,
          communicationStyle: draft.communicationStyle,
          communicationTone: draft.communicationTone,
          personalityTraits: draft.personalityTraits,
          timeLimitMinutes: draft.timeLimitMinutes,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Не удалось сгенерировать кейс');
      }

      setDraft((prev) => ({
        ...prev,
        title: data.title || prev.title,
        specialty: data.specialty || prev.specialty,
        patientName: data.patientName || prev.patientName,
        patientAge: Number(data.patientAge) || prev.patientAge,
        patientGender: data.patientGender === 'female' ? 'female' : 'male',
        avatarKey: data.avatarKey || prev.avatarKey,
        chiefComplaintBrief: data.chiefComplaintBrief || '',
        patientBackstory: data.patientBackstory || '',
        anamnesisHiddenDetails: data.anamnesisHiddenDetails || '',
        vitalSigns: data.vitalSigns || prev.vitalSigns,
        physicalExams: Array.isArray(data.physicalExams) ? data.physicalExams : [],
        labTests: Array.isArray(data.labTests) ? data.labTests : [],
        instrumentalTests: Array.isArray(data.instrumentalTests) ? data.instrumentalTests : [],
        correctDiagnosis: data.correctDiagnosis || '',
        differentialDiagnoses: Array.isArray(data.differentialDiagnoses) ? data.differentialDiagnoses : [],
        correctTreatment: data.correctTreatment || '',
        evaluationRubric: data.evaluationRubric || prev.evaluationRubric,
      }));
      setDiffText((data.differentialDiagnoses || []).join('\n'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка генерации кейса.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!draft.title.trim() || !draft.patientName.trim() || !draft.correctDiagnosis.trim()) {
      setErrorMsg('Заполните название кейса, имя пациента и эталонный диагноз.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const diffs = diffText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15);
      await saveClinicalCase(
        {
          ...draft,
          differentialDiagnoses: diffs,
        },
        isNew
      );
      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка сохранения кейса.');
    } finally {
      setSaving(false);
    }
  };

  const addPhysicalExam = () => {
    const item: PhysicalExamItem = {
      id: makeSafeId('pe'),
      name: '',
      category: 'Общий статус',
      finding: '',
      isKey: true,
    };
    setDraft((p) => ({ ...p, physicalExams: [...p.physicalExams, item] }));
  };

  const addLabTest = () => {
    const item: LabTestItem = {
      id: makeSafeId('lab'),
      name: '',
      category: 'Биохимия',
      result: '',
      referenceRange: '',
      isKey: true,
    };
    setDraft((p) => ({ ...p, labTests: [...p.labTests, item] }));
  };

  const addInstrumentalTest = () => {
    const item: InstrumentalTestItem = {
      id: makeSafeId('inst'),
      name: '',
      category: 'Функциональная диагностика',
      result: '',
      isKey: true,
    };
    setDraft((p) => ({ ...p, instrumentalTests: [...p.instrumentalTests, item] }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {isNew ? 'Создание клинического кейса' : 'Редактирование клинического кейса'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть редактор"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {errorMsg}
            </div>
          )}

          {/* AI Case Generator Panel */}
          <section className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Генерация кейса с помощью ИИ
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Задайте диагноз, клиническую ситуацию, характер пациента и время — ИИ заполнит весь сценарий, анализы и критерии оценки.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Например: Острый пиелонефрит у беременной 27 лет, или Язвенное кровотечение..."
                className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerateWithAI}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Генерация...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Сгенерировать кейс ИИ
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Section 1: General & Timer & Persona */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
              01. Параметры симуляции и настройка личности пациента
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Название кейса для студента (без спойлера диагноза)
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="Острая боль в правом подреберье у женщины 42 лет"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Специальность
                </label>
                <input
                  type="text"
                  value={draft.specialty}
                  onChange={(e) => setDraft({ ...draft, specialty: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Сложность
                  </label>
                  <select
                    value={draft.difficulty}
                    onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as CaseDifficulty })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="basic">Базовый</option>
                    <option value="intermediate">Средний</option>
                    <option value="advanced">Продвинутый</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Таймер (мин, 0 = без лимита)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={draft.timeLimitMinutes}
                    onChange={(e) => setDraft({ ...draft, timeLimitMinutes: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Имя пациента
                </label>
                <input
                  type="text"
                  value={draft.patientName}
                  onChange={(e) => setDraft({ ...draft, patientName: e.target.value })}
                  placeholder="Иван Петрович Смирнов"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Возраст
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={draft.patientAge}
                    onChange={(e) => setDraft({ ...draft, patientAge: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Пол
                  </label>
                  <select
                    value={draft.patientGender}
                    onChange={(e) =>
                      setDraft({ ...draft, patientGender: e.target.value as 'male' | 'female' })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="male">Мужской</option>
                    <option value="female">Женский</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Портрет
                  </label>
                  <select
                    value={draft.avatarKey}
                    onChange={(e) => setDraft({ ...draft, avatarKey: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="young_adult">Молодой</option>
                    <option value="middle_aged">Средних лет</option>
                    <option value="senior">Пожилой</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Стиль общения пациента
                </label>
                <input
                  type="text"
                  list="style-presets"
                  value={draft.communicationStyle}
                  onChange={(e) => setDraft({ ...draft, communicationStyle: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <datalist id="style-presets">
                  {STYLE_PRESETS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Тон общения пациента
                </label>
                <input
                  type="text"
                  list="tone-presets"
                  value={draft.communicationTone}
                  onChange={(e) => setDraft({ ...draft, communicationTone: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <datalist id="tone-presets">
                  {TONE_PRESETS.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Характер и поведенческие особенности (как пациент ведет себя на приеме)
                </label>
                <input
                  type="text"
                  value={draft.personalityTraits}
                  onChange={(e) => setDraft({ ...draft, personalityTraits: e.target.value })}
                  placeholder="Например: стесняется говорить о симптомах, боится госпитализации, перебивает"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Patient Legend & Vitals */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
              02. Легенда пациента и витальные показатели
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Первичная жалоба (видна студенту при входе)
                </label>
                <textarea
                  rows={2}
                  value={draft.chiefComplaintBrief}
                  onChange={(e) => setDraft({ ...draft, chiefComplaintBrief: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Анамнез жизни и образ жизни (раскрывается при расспросе)
                  </label>
                  <textarea
                    rows={4}
                    value={draft.patientBackstory}
                    onChange={(e) => setDraft({ ...draft, patientBackstory: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Детали болезни (раскрываются только при прицельных вопросах)
                  </label>
                  <textarea
                    rows={4}
                    value={draft.anamnesisHiddenDetails}
                    onChange={(e) => setDraft({ ...draft, anamnesisHiddenDetails: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">АД</label>
                  <input
                    type="text"
                    value={draft.vitalSigns.bloodPressure}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        vitalSigns: { ...draft.vitalSigns, bloodPressure: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">ЧСС</label>
                  <input
                    type="text"
                    value={draft.vitalSigns.heartRate}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        vitalSigns: { ...draft.vitalSigns, heartRate: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">ЧДД</label>
                  <input
                    type="text"
                    value={draft.vitalSigns.respiratoryRate}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        vitalSigns: { ...draft.vitalSigns, respiratoryRate: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Температура</label>
                  <input
                    type="text"
                    value={draft.vitalSigns.temperature}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        vitalSigns: { ...draft.vitalSigns, temperature: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">SpO2</label>
                  <input
                    type="text"
                    value={draft.vitalSigns.spo2}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        vitalSigns: { ...draft.vitalSigns, spo2: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Physical, Lab, Instrumental */}
          <section className="space-y-5">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
              03. Физикальные, лабораторные и инструментальные данные
            </h3>

            {/* Physical Exams */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Физикальные обследования ({draft.physicalExams.length})
                </span>
                <button
                  type="button"
                  onClick={addPhysicalExam}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Добавить осмотр
                </button>
              </div>
              {draft.physicalExams.map((item, idx) => (
                <div key={item.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => {
                      const next = [...draft.physicalExams];
                      next[idx] = { ...item, name: e.target.value };
                      setDraft({ ...draft, physicalExams: next });
                    }}
                    placeholder="Название осмотра"
                    className="md:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <input
                    type="text"
                    value={item.finding}
                    onChange={(e) => {
                      const next = [...draft.physicalExams];
                      next[idx] = { ...item, finding: e.target.value };
                      setDraft({ ...draft, physicalExams: next });
                    }}
                    placeholder="Объективная находка"
                    className="md:col-span-6 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <label className="md:col-span-1 flex items-center gap-1 text-xs text-slate-600 pt-1.5">
                    <input
                      type="checkbox"
                      checked={item.isKey}
                      onChange={(e) => {
                        const next = [...draft.physicalExams];
                        next[idx] = { ...item, isKey: e.target.checked };
                        setDraft({ ...draft, physicalExams: next });
                      }}
                    />
                    Ключ.
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        physicalExams: draft.physicalExams.filter((_, i) => i !== idx),
                      })
                    }
                    className="md:col-span-1 p-1.5 text-slate-400 hover:text-red-600 justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Lab Tests */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Лабораторные анализы ({draft.labTests.length})
                </span>
                <button
                  type="button"
                  onClick={addLabTest}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Добавить анализ
                </button>
              </div>
              {draft.labTests.map((item, idx) => (
                <div key={item.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => {
                      const next = [...draft.labTests];
                      next[idx] = { ...item, name: e.target.value };
                      setDraft({ ...draft, labTests: next });
                    }}
                    placeholder="Название анализа"
                    className="md:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <input
                    type="text"
                    value={item.result}
                    onChange={(e) => {
                      const next = [...draft.labTests];
                      next[idx] = { ...item, result: e.target.value };
                      setDraft({ ...draft, labTests: next });
                    }}
                    placeholder="Результат"
                    className="md:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <input
                    type="text"
                    value={item.referenceRange}
                    onChange={(e) => {
                      const next = [...draft.labTests];
                      next[idx] = { ...item, referenceRange: e.target.value };
                      setDraft({ ...draft, labTests: next });
                    }}
                    placeholder="Норма"
                    className="md:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <label className="md:col-span-1 flex items-center gap-1 text-xs text-slate-600 pt-1.5">
                    <input
                      type="checkbox"
                      checked={item.isKey}
                      onChange={(e) => {
                        const next = [...draft.labTests];
                        next[idx] = { ...item, isKey: e.target.checked };
                        setDraft({ ...draft, labTests: next });
                      }}
                    />
                    Ключ.
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        labTests: draft.labTests.filter((_, i) => i !== idx),
                      })
                    }
                    className="md:col-span-1 p-1.5 text-slate-400 hover:text-red-600 justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Instrumental Tests */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Инструментальные исследования ({draft.instrumentalTests.length})
                </span>
                <button
                  type="button"
                  onClick={addInstrumentalTest}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Добавить исследование
                </button>
              </div>
              {draft.instrumentalTests.map((item, idx) => (
                <div key={item.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => {
                      const next = [...draft.instrumentalTests];
                      next[idx] = { ...item, name: e.target.value };
                      setDraft({ ...draft, instrumentalTests: next });
                    }}
                    placeholder="Название исследования"
                    className="md:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <input
                    type="text"
                    value={item.result}
                    onChange={(e) => {
                      const next = [...draft.instrumentalTests];
                      next[idx] = { ...item, result: e.target.value };
                      setDraft({ ...draft, instrumentalTests: next });
                    }}
                    placeholder="Заключение"
                    className="md:col-span-6 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <label className="md:col-span-1 flex items-center gap-1 text-xs text-slate-600 pt-1.5">
                    <input
                      type="checkbox"
                      checked={item.isKey}
                      onChange={(e) => {
                        const next = [...draft.instrumentalTests];
                        next[idx] = { ...item, isKey: e.target.checked };
                        setDraft({ ...draft, instrumentalTests: next });
                      }}
                    />
                    Ключ.
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        instrumentalTests: draft.instrumentalTests.filter((_, i) => i !== idx),
                      })
                    }
                    className="md:col-span-1 p-1.5 text-slate-400 hover:text-red-600 justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Section 4: Reference Diagnosis & Treatment */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
              04. Эталонный диагноз, лечение и публикация
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Эталонный основной диагноз
                </label>
                <input
                  type="text"
                  value={draft.correctDiagnosis}
                  onChange={(e) => setDraft({ ...draft, correctDiagnosis: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Дифференциальные диагнозы (по одному на строке)
                  </label>
                  <textarea
                    rows={4}
                    value={diffText}
                    onChange={(e) => setDiffText(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Эталонный план лечения
                  </label>
                  <textarea
                    rows={4}
                    value={draft.correctTreatment}
                    onChange={(e) => setDraft({ ...draft, correctTreatment: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer pt-2">
                <input
                  type="checkbox"
                  checked={draft.isPublished}
                  onChange={(e) => setDraft({ ...draft, isPublished: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600"
                />
                Опубликовать кейс для студентов сразу после сохранения
              </label>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Сохранить кейс
          </button>
        </div>
      </div>
    </div>
  );
}
