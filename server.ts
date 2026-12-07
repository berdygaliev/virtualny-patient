import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { GenerateContentResponse } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Проверьте ключ GEMINI_API_KEY в панели Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message: 'Превышен лимит запросов к Gemini API. Попробуйте снова через несколько секунд.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'Внутренняя ошибка при обращении к Gemini API.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // 1. AI Clinical Case Generator (Teacher)
  app.post('/api/case/generate', async (req, res) => {
    try {
      const {
        topic,
        specialty,
        difficulty,
        patientAge,
        patientGender,
        communicationStyle,
        communicationTone,
        personalityTraits,
        timeLimitMinutes,
      } = req.body as {
        topic?: string;
        specialty?: string;
        difficulty?: string;
        patientAge?: number | null;
        patientGender?: string;
        communicationStyle?: string;
        communicationTone?: string;
        personalityTraits?: string;
        timeLimitMinutes?: number;
      };

      if (!topic || !topic.trim()) {
        res.status(400).json({ error: 'Укажите тему, жалобу или диагноз для генерации кейса.' });
        return;
      }

      const ai = getAiClient();

      const promptText = `
Создай детальный, клинически достоверный учебный кейс виртуального пациента на русском языке для студентов медицинского вуза.

Параметры от преподавателя:
- Клинический сценарий / тема / диагноз: ${topic}
- Специальность: ${specialty || 'Терапия'}
- Уровень сложности: ${difficulty || 'intermediate'}
- Предпочитаемый возраст пациента: ${patientAge ? `${patientAge} лет` : 'подбери клинически типичный'}
- Пол пациента: ${patientGender === 'female' ? 'женский' : patientGender === 'male' ? 'мужской' : 'подбери клинически типичный'}
- Стиль общения пациента: ${communicationStyle || 'разговорный, бытовой'}
- Тон общения пациента: ${communicationTone || 'взволнованный, настороженный'}
- Характер и особенности поведения: ${personalityTraits || 'слегка преуменьшает симптомы, не помнит точные названия лекарств'}
- Ограничение времени: ${timeLimitMinutes ?? 15} мин

Критически важные требования к содержанию:
1. "title" должен отражать клиническую задачу БЕЗ спойлера точного диагноза в названии (например: "Острая боль в грудной клетке у мужчины 54 лет" или "Длительный кашель и лихорадка у женщины 38 лет").
2. "chiefComplaintBrief" — короткая первичная жалоба, которую студент видит при входе в кабинет (1-2 предложения обывательским языком).
3. "patientBackstory" и "anamnesisHiddenDetails" должны быть написаны так, чтобы виртуальный пациент мог отвечать на вопросы студента живым бытовым языком, без медицинских терминов.
4. В "physicalExams" включи 6–8 обследований (часть из них — ключевые для данного диагноза с isKey: true, часть — нормальные/вспомогательные с isKey: false).
5. В "labTests" включи 6–8 лабораторных анализов (часть ключевых с патологией или значимой нормой isKey: true, часть — дистракторы/необязательные с isKey: false).
6. В "instrumentalTests" включи 4–6 инструментальных исследований (часть ключевых isKey: true, часть — вспомогательных/лишних isKey: false).
7. "correctDiagnosis", "differentialDiagnoses", "correctTreatment" и "evaluationRubric" должны соответствовать современным клиническим рекомендациям.
`;

      const response: GenerateContentResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: promptText,
        config: {
          systemInstruction:
            'Ты — опытный врач-методист и профессор клинической симуляции. Генерируй структурированные, реалистичные медицинские кейсы строго на русском языке в формате JSON.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              specialty: { type: Type.STRING },
              patientName: { type: Type.STRING },
              patientAge: { type: Type.INTEGER },
              patientGender: { type: Type.STRING },
              chiefComplaintBrief: { type: Type.STRING },
              patientBackstory: { type: Type.STRING },
              anamnesisHiddenDetails: { type: Type.STRING },
              vitalSigns: {
                type: Type.OBJECT,
                properties: {
                  bloodPressure: { type: Type.STRING },
                  heartRate: { type: Type.STRING },
                  respiratoryRate: { type: Type.STRING },
                  temperature: { type: Type.STRING },
                  spo2: { type: Type.STRING },
                },
                required: ['bloodPressure', 'heartRate', 'respiratoryRate', 'temperature', 'spo2'],
              },
              physicalExams: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    finding: { type: Type.STRING },
                    isKey: { type: Type.BOOLEAN },
                  },
                  required: ['id', 'name', 'category', 'finding', 'isKey'],
                },
              },
              labTests: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    result: { type: Type.STRING },
                    referenceRange: { type: Type.STRING },
                    isKey: { type: Type.BOOLEAN },
                  },
                  required: ['id', 'name', 'category', 'result', 'referenceRange', 'isKey'],
                },
              },
              instrumentalTests: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    result: { type: Type.STRING },
                    isKey: { type: Type.BOOLEAN },
                  },
                  required: ['id', 'name', 'category', 'result', 'isKey'],
                },
              },
              correctDiagnosis: { type: Type.STRING },
              differentialDiagnoses: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctTreatment: { type: Type.STRING },
              evaluationRubric: {
                type: Type.OBJECT,
                properties: {
                  anamnesisFocus: { type: Type.STRING },
                  physicalFocus: { type: Type.STRING },
                  diagnosticsFocus: { type: Type.STRING },
                  diagnosisFocus: { type: Type.STRING },
                  treatmentFocus: { type: Type.STRING },
                },
                required: [
                  'anamnesisFocus',
                  'physicalFocus',
                  'diagnosticsFocus',
                  'diagnosisFocus',
                  'treatmentFocus',
                ],
              },
            },
            required: [
              'title',
              'specialty',
              'patientName',
              'patientAge',
              'patientGender',
              'chiefComplaintBrief',
              'patientBackstory',
              'anamnesisHiddenDetails',
              'vitalSigns',
              'physicalExams',
              'labTests',
              'instrumentalTests',
              'correctDiagnosis',
              'differentialDiagnoses',
              'correctTreatment',
              'evaluationRubric',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      // Normalize gender & avatarKey
      const normalizedGender = parsed.patientGender === 'female' ? 'female' : 'male';
      let avatarKey = 'middle_aged';
      if (Number(parsed.patientAge) >= 58) {
        avatarKey = 'senior';
      } else if (Number(parsed.patientAge) <= 36) {
        avatarKey = 'young_adult';
      }

      res.json({
        ...parsed,
        patientGender: normalizedGender,
        avatarKey,
      });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Virtual Patient Roleplay Chat (Student <-> Patient)
  app.post('/api/patient/chat', async (req, res) => {
    try {
      const { caseData, history, studentMessage } = req.body as {
        caseData?: {
          patientName: string;
          patientAge: number;
          patientGender: string;
          communicationStyle: string;
          communicationTone: string;
          personalityTraits: string;
          chiefComplaintBrief: string;
          patientBackstory: string;
          anamnesisHiddenDetails: string;
        };
        history?: Array<{ sender: 'student' | 'patient'; text: string }>;
        studentMessage?: string;
      };

      if (!caseData || !studentMessage || !studentMessage.trim()) {
        res.status(400).json({ error: 'Не переданы данные пациента или текст сообщения.' });
        return;
      }

      const ai = getAiClient();

      const systemInstruction = `
Ты играешь роль РЕАЛЬНОГО пациента на приеме у врача (студента-медика).
Твои анкетные данные:
- Имя: ${caseData.patientName}
- Возраст: ${caseData.patientAge} лет
- Пол: ${caseData.patientGender === 'female' ? 'женский' : 'мужской'}

Твой стиль речи, тон и характер (строго соблюдай):
- Стиль общения: ${caseData.communicationStyle}
- Тон общения: ${caseData.communicationTone}
- Характер и особенности поведения: ${caseData.personalityTraits}

Клиническая легенда (используй только факты отсюда; не придумывай симптомы, противоречащие легенде):
- Первичная жалоба: ${caseData.chiefComplaintBrief}
- Биография и образ жизни: ${caseData.patientBackstory}
- Детали истории болезни (раскрывай ТОЛЬКО когда студент задает соответствующие вопросы!): ${caseData.anamnesisHiddenDetails}

АБСОЛЮТНЫЕ ЗАПРЕТЫ (НИКОГДА НЕ НАРУШАЙ):
1. НИКОГДА не используй медицинскую терминологию, латынь или врачебные формулировки (запрещены слова вроде "иррадиирует", "диспноэ", "пальпация", "анамнез", "инфаркт", "пневмония", "лейкоцитоз", "субфебрильная", "тахикардия", "ишемия" и т.п. — за исключением бытовых названий лекарств или болезней, которые обычный человек мог слышать в поликлинике, если это прямо указано в легенде, и даже тогда говори неуверенно: "какие-то таблетки от давления в синей коробке", "раньше говорили, что желудок барахлит").
2. НИКОГДА не давай экспертных ответов или подсказок о своем здоровье, диагнозе или тактике лечения. Если студент спрашивает "как вы думаете, что у вас?", "какой диагноз?", "нужно ли вам сделать ЭКГ?" — отвечай как обычный человек: "Доктор, я не разбираюсь в медицине, поэтому и пришел к вам за помощью".
3. Не вываливай весь анамнез сразу в одном сообщении. Отвечай естественно, по существу заданного вопроса (1–4 предложения, если только твой стиль общения не требует подробных житейских отступлений).
4. Отвечай строго от первого лица на русском языке. Не выходи из роли ни при каких обстоятельствах.
`;

      const formattedHistory = (history ?? []).map((msg) => ({
        role: msg.sender === 'student' ? ('user' as const) : ('model' as const),
        parts: [{ text: msg.text }],
      }));

      const chat = ai.chats.create({
        model: MODEL_NAME,
        history: formattedHistory,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const response: GenerateContentResponse = await chat.sendMessage({
        message: studentMessage.trim(),
      });

      const replyText = (response.text ?? '').trim();
      if (!replyText) {
        res.status(502).json({ error: 'Виртуальный пациент не смог сформировать ответ.' });
        return;
      }

      res.json({ reply: replyText });
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Custom Physical/Lab/Instrumental Finding Generator (if student types a custom order)
  app.post('/api/case/custom-finding', async (req, res) => {
    try {
      const { caseData, testType, testName } = req.body as {
        caseData?: {
          correctDiagnosis: string;
          vitalSigns: Record<string, string>;
          patientBackstory: string;
          anamnesisHiddenDetails: string;
        };
        testType?: 'physical' | 'lab' | 'instrumental';
        testName?: string;
      };

      if (!caseData || !testName || !testName.trim()) {
        res.status(400).json({ error: 'Укажите название обследования.' });
        return;
      }

      const ai = getAiClient();
      const response: GenerateContentResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `
Студент назначил дополнительное исследование, которого нет в базовом списке кейса.
Тип исследования: ${testType === 'physical' ? 'Физикальный осмотр' : testType === 'lab' ? 'Лабораторный анализ' : 'Инструментальное исследование'}
Название от студента: "${testName.trim()}"

Истинная клиническая картина пациента (СТРОГО НЕ НАЗЫВАЙ диагноз в ответе студенту!):
- Истинный диагноз (скрыт от студента): ${caseData.correctDiagnosis}
- Витальные показатели: ${JSON.stringify(caseData.vitalSigns)}
- Детали болезни: ${caseData.anamnesisHiddenDetails}

Сформируй краткий, объективный, клинически достоверный результат этого обследования на русском языке (как бланк результата или запись осмотра), согласованный с истинным состоянием пациента. Если исследование неинформативно для данной патологии, укажи физиологическую норму.
`,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              result: { type: Type.STRING },
              referenceRange: { type: Type.STRING },
            },
            required: ['result', 'referenceRange'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. AI Clinical Evaluation & Section-by-Section Feedback
  app.post('/api/attempt/evaluate', async (req, res) => {
    try {
      const {
        caseData,
        messages,
        actions,
        studentSummaryNotes,
        orderedPhysicalExams,
        orderedLabTests,
        orderedInstrumentalTests,
        submittedDiagnosis,
        submittedTreatment,
        durationSeconds,
        timedOut,
      } = req.body;

      if (!caseData) {
        res.status(400).json({ error: 'Отсутствуют данные клинического кейса для оценки.' });
        return;
      }

      const ai = getAiClient();

      const evalPrompt = `
Ты — строгий, но справедливый профессор клинической медицины и экзаменатор ОСКЭ (OSCE).
Оцени прохождение клинического кейса студентом по 5 обязательным разделам.

=== ЭТАЛОН КЕЙСА ===
Название: ${caseData.title} (${caseData.specialty})
Пациент: ${caseData.patientName}, ${caseData.patientAge} лет
Первичная жалоба: ${caseData.chiefComplaintBrief}
Полная история (анамнез): ${caseData.patientBackstory} | ${caseData.anamnesisHiddenDetails}
Ключевые физикальные осмотры (isKey=true): ${JSON.stringify((caseData.physicalExams || []).filter((i: { isKey: boolean }) => i.isKey).map((i: { name: string; finding: string }) => i.name))}
Ключевые лабораторные тесты (isKey=true): ${JSON.stringify((caseData.labTests || []).filter((i: { isKey: boolean }) => i.isKey).map((i: { name: string }) => i.name))}
Ключевые инструментальные тесты (isKey=true): ${JSON.stringify((caseData.instrumentalTests || []).filter((i: { isKey: boolean }) => i.isKey).map((i: { name: string }) => i.name))}
Эталонный диагноз: ${caseData.correctDiagnosis}
Дифференциальные диагнозы: ${JSON.stringify(caseData.differentialDiagnoses || [])}
Эталонное лечение: ${caseData.correctTreatment}
Критерии преподавателя: ${JSON.stringify(caseData.evaluationRubric || {})}

=== ДЕЙСТВИЯ СТУДЕНТА ===
Затраченное время: ${durationSeconds ?? 0} сек. (Завершено по таймеру: ${timedOut ? 'ДА' : 'НЕТ'})
Диалог с пациентом (${(messages || []).length} сообщений):
${(messages || []).map((m: { sender: string; text: string; elapsedSeconds: number }) => `[${m.elapsedSeconds}с] ${m.sender === 'student' ? 'Студент' : 'Пациент'}: ${m.text}`).join('\n')}

Заметки студента по жалобам и анамнезу:
${studentSummaryNotes || '(не заполнены)'}

Выполненные физикальные осмотры:
${JSON.stringify((orderedPhysicalExams || []).map((e: { name: string }) => e.name))}

Назначенные лабораторные анализы:
${JSON.stringify((orderedLabTests || []).map((t: { name: string }) => t.name))}

Назначенные инструментальные исследования:
${JSON.stringify((orderedInstrumentalTests || []).map((t: { name: string }) => t.name))}

Поставленный студентом диагноз:
- Основной: ${submittedDiagnosis?.primary || '(не указан)'}
- Дифференциальный: ${submittedDiagnosis?.differential || '(не указан)'}
- Обоснование: ${submittedDiagnosis?.reasoning || '(не указано)'}

Назначенное студентом лечение:
- Медикаментозное: ${submittedTreatment?.medications || '(не указано)'}
- Немедикаментозное / режим: ${submittedTreatment?.nonPharmacological || '(не указано)'}
- Мониторинг / маршрутизация: ${submittedTreatment?.monitoring || '(не указано)'}

Хронология всех действий (${(actions || []).length}):
${(actions || []).slice(0, 80).map((a: { elapsedSeconds: number; actionType: string; title: string }) => `[${a.elapsedSeconds}с] ${a.actionType}: ${a.title}`).join('\n')}

=== ИНСТРУКЦИЯ ПО ОЦЕНКЕ ===
1. Каждый из 5 разделов (anamnesis, physicalExam, diagnostics, diagnosis, treatment) оценивай от 0 до 20 баллов (maxScore всегда равен 20).
2. totalScore = сумма баллов всех 5 разделов (от 0 до 100).
3. Для каждого раздела укажи status: "excellent" (17-20), "good" (13-16), "needs_work" (8-12), "critical" (0-7).
4. Давай конкретную, аргументированную, учебную обратную связь на русском языке: что именно студент спросил/сделал правильно, какие важные вопросы или исследования упустил, какие лишние/необоснованные назначения сделал, и насколько точен диагноз и безопасно/адекватно лечение.
5. Если студент не провел расспрос, не назначил обследования или не заполнил диагноз/лечение (например, сразу нажал завершить или не успел до таймера), строго отрази это в баллах (0–5 за пустой раздел) и в обратной связи.
`;

      const sectionSchema = {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.INTEGER },
          maxScore: { type: Type.INTEGER },
          status: { type: Type.STRING },
          feedback: { type: Type.STRING },
          missedItems: { type: Type.ARRAY, items: { type: Type.STRING } },
          unnecessaryActions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['score', 'maxScore', 'status', 'feedback', 'missedItems', 'unnecessaryActions'],
      };

      const response: GenerateContentResponse = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: evalPrompt,
        config: {
          systemInstruction:
            'Ты — независимый эксперт клинической аттестации. Возвращай объективный и структурированный JSON-разбор действий студента.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              totalScore: { type: Type.INTEGER },
              sections: {
                type: Type.OBJECT,
                properties: {
                  anamnesis: sectionSchema,
                  physicalExam: sectionSchema,
                  diagnostics: sectionSchema,
                  diagnosis: sectionSchema,
                  treatment: sectionSchema,
                },
                required: ['anamnesis', 'physicalExam', 'diagnostics', 'diagnosis', 'treatment'],
              },
              overallSummary: { type: Type.STRING },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              criticalErrors: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['totalScore', 'sections', 'overallSummary', 'strengths', 'criticalErrors', 'recommendations'],
          },
        },
      });

      const evaluation = JSON.parse((response.text ?? '{}').trim());
      // Ensure maxScore=20 and valid totalScore consistency
      const sectionKeys = ['anamnesis', 'physicalExam', 'diagnostics', 'diagnosis', 'treatment'] as const;
      let computedTotal = 0;
      for (const key of sectionKeys) {
        const sec = evaluation.sections[key];
        sec.maxScore = 20;
        sec.score = Math.max(0, Math.min(20, Number(sec.score) || 0));
        if (!['excellent', 'good', 'needs_work', 'critical'].includes(sec.status)) {
          sec.status = sec.score >= 17 ? 'excellent' : sec.score >= 13 ? 'good' : sec.score >= 8 ? 'needs_work' : 'critical';
        }
        computedTotal += sec.score;
      }
      evaluation.totalScore = computedTotal;

      res.json(evaluation);
    } catch (err) {
      const { status, message } = getErrorStatusAndMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // Vite middleware in dev / static files in prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClinSim server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
