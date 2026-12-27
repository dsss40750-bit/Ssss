import type { AiAttachment, AiChatMessage } from '../contract/types.ts';

export const MAX_CHAT_HISTORY_TURNS = 20;

export interface ApiChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AlternatingGeminiTurn {
  role: 'user' | 'model';
  text: string;
}

export interface WorkspaceSummaryInput {
  todayDate?: string;
  tomorrowDate?: string;
  todayHijri?: string;
  tomorrowHijri?: string;
  todayWeekdayAr?: string;
  todayWeekdayEn?: string;
  activeStudyPlan?: {
    id?: string;
    name: string;
    startDate: string;
    endDate: string;
    weeklyOffDays: number[];
  } | null;
  studyPlans?: Array<{
    id: string;
    title: string;
    startDate: string;
    endDate: string;
    active: boolean;
    lectureCount?: number;
    subjectNames?: string[];
  }>;
  subjects?: Array<{
    id?: string;
    name: string;
    instructor?: string;
  }>;
  lectures?: Array<{
    id?: string;
    subjectName: string;
    dayOfWeek: number;
    dayNameAr?: string;
    startTime: string;
    endTime: string;
    room?: string;
    instructor?: string;
    group?: string;
  }>;
  calendarEvents?: Array<{
    id: string;
    type: 'exam' | 'assignment' | 'occasion' | 'activity';
    title: string;
    subjectName?: string;
    startDate: string;
    endDate?: string;
    completed?: boolean;
    bgStyle?: string;
  }>;
  exams?: Array<{
    id?: string;
    subjectName: string;
    title?: string;
    examDate: string;
    examTime: string;
  }>;
  tasks?: Array<{
    id?: string;
    title: string;
    dueDate: string;
    completed: boolean;
  }>;
  documents?: Array<{
    id?: string;
    name: string;
    pageCount?: number;
    subjectName?: string;
  }>;
}

const DAY_NAMES_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function formatAssistantMessageForHistory(msg: Pick<AiChatMessage, 'role' | 'content' | 'executedActions'>): string {
  const base = (msg.content ?? '').trim();
  if (msg.role !== 'assistant' || !msg.executedActions || msg.executedActions.length === 0) {
    return base;
  }
  const actionSummaries = msg.executedActions
    .map((act) => {
      const details = act.details && act.details.length > 0 ? ` (${act.details.slice(0, 4).join('، ')})` : '';
      return `${act.summary}${details}`;
    })
    .filter(Boolean)
    .join(' | ');
  if (!actionSummaries) return base;
  return base ? `${base}\n[الإجراءات المنفذة في قاعدة البيانات: ${actionSummaries}]` : `[الإجراءات المنفذة في قاعدة البيانات: ${actionSummaries}]`;
}

export function prepareHistoryForApi(
  messages: AiChatMessage[],
  limit = MAX_CHAT_HISTORY_TURNS
): ApiChatHistoryTurn[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const safeLimit = Math.max(1, Math.min(40, limit));
  return messages
    .slice(-safeLimit)
    .map((msg) => ({
      role: msg.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: formatAssistantMessageForHistory(msg).slice(0, 8000),
    }))
    .filter((turn) => Boolean(turn.content.trim()));
}

export function buildAlternatingGeminiHistory(
  history: ApiChatHistoryTurn[],
  limit = MAX_CHAT_HISTORY_TURNS
): AlternatingGeminiTurn[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  const safeLimit = Math.max(1, Math.min(40, limit));
  const normalized: AlternatingGeminiTurn[] = [];

  for (const turn of history.slice(-safeLimit)) {
    const text = typeof turn?.content === 'string' ? turn.content.trim().slice(0, 8000) : '';
    if (!text) continue;
    const role: 'user' | 'model' = turn.role === 'assistant' ? 'model' : 'user';
    if (normalized.length === 0 && role !== 'user') {
      continue;
    }
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n\n${text}`.slice(0, 12000);
    } else {
      normalized.push({ role, text });
    }
  }

  return normalized;
}

export function editUserMessageAndTruncate(params: {
  messages: AiChatMessage[];
  targetMessageId: string;
  nextContent: string;
  createdAt: string;
  nextAttachments?: AiAttachment[];
}): {
  ok: boolean;
  prefixMessages: AiChatMessage[];
  editedMessage: AiChatMessage | null;
  nextMessages: AiChatMessage[];
} {
  const { messages, targetMessageId, nextContent, createdAt, nextAttachments } = params;
  const targetIdx = messages.findIndex((m) => m.id === targetMessageId && m.role === 'user');
  if (targetIdx === -1) {
    return {
      ok: false,
      prefixMessages: messages,
      editedMessage: null,
      nextMessages: messages,
    };
  }

  const original = messages[targetIdx];
  const cleanText = nextContent.trim();
  const resolvedAttachments =
    nextAttachments && nextAttachments.length > 0 ? nextAttachments : original.attachments;

  const editedMessage: AiChatMessage = {
    ...original,
    content: cleanText || original.content,
    attachments: resolvedAttachments && resolvedAttachments.length > 0 ? resolvedAttachments : undefined,
    createdAt,
  };

  const prefixMessages = messages.slice(0, targetIdx);
  return {
    ok: true,
    prefixMessages,
    editedMessage,
    nextMessages: [...prefixMessages, editedMessage],
  };
}

export function formatWorkspaceSummaryForSystemPrompt(
  ws: WorkspaceSummaryInput | null | undefined,
  language: 'ar' | 'en'
): string {
  if (!ws) return '';
  const isAr = language === 'ar';

  const lines: string[] = [];

  if (ws.todayDate) {
    lines.push(
      isAr
        ? `- التاريخ اليوم: ${ws.todayDate} (${ws.todayWeekdayAr || ''})${ws.todayHijri ? ` · الهجري: ${ws.todayHijri}` : ''}`
        : `- Today: ${ws.todayDate} (${ws.todayWeekdayEn || ''})${ws.todayHijri ? ` · Hijri: ${ws.todayHijri}` : ''}`
    );
  }

  if (ws.activeStudyPlan) {
    const offDays = (ws.activeStudyPlan.weeklyOffDays ?? [])
      .map((d) => DAY_NAMES_AR[d] ?? String(d))
      .join('، ');
    lines.push(
      isAr
        ? `- الخطة النشطة: "${ws.activeStudyPlan.name}" (${ws.activeStudyPlan.startDate} → ${ws.activeStudyPlan.endDate})${offDays ? ` · الإجازة الأسبوعية: ${offDays}` : ''}`
        : `- Active plan: "${ws.activeStudyPlan.name}" (${ws.activeStudyPlan.startDate} → ${ws.activeStudyPlan.endDate})`
    );
  }

  const allPlans = Array.isArray(ws.studyPlans) ? ws.studyPlans : [];
  if (allPlans.length > 0) {
    const plansSummary = allPlans
      .slice(0, 10)
      .map((p) => {
        const status = p.active ? (isAr ? 'نشطة' : 'active') : (isAr ? 'غير نشطة' : 'inactive');
        const count = typeof p.lectureCount === 'number' ? (isAr ? ` · ${p.lectureCount} محاضرات` : ` · ${p.lectureCount} lectures`) : '';
        return `"${p.title}" [${status}${count}, id:${p.id}]`;
      })
      .join(' | ');
    lines.push(
      isAr
        ? `- جميع الخطط الدراسية (${allPlans.length}): ${plansSummary}`
        : `- All study plans (${allPlans.length}): ${plansSummary}`
    );
  }

  const subjects = Array.isArray(ws.subjects) ? ws.subjects : [];
  if (subjects.length > 0) {
    const names = subjects
      .slice(0, 30)
      .map((s) => (s.instructor ? `${s.name} (${s.instructor})` : s.name))
      .join('، ');
    lines.push(
      isAr
        ? `- المواد المسجلة حالياً (${subjects.length}): ${names}${subjects.length > 30 ? ' ...' : ''}`
        : `- Current subjects (${subjects.length}): ${names}${subjects.length > 30 ? ' ...' : ''}`
    );
  } else {
    lines.push(isAr ? '- المواد المسجلة حالياً: لا توجد مواد بعد.' : '- Current subjects: none.');
  }

  const lectures = Array.isArray(ws.lectures) ? ws.lectures : [];
  if (lectures.length > 0) {
    const lecSummary = lectures
      .slice(0, 40)
      .map((l) => {
        const meta: string[] = [];
        if (l.group) meta.push(l.group);
        if (l.room) meta.push(l.room);
        if (l.instructor) meta.push(l.instructor);
        const extra = meta.length > 0 ? ` — ${meta.join('، ')}` : '';
        return `${l.subjectName} (${l.dayNameAr || DAY_NAMES_AR[l.dayOfWeek] || ''} ${l.startTime}-${l.endTime}${extra})`;
      })
      .join(' | ');
    lines.push(
      isAr
        ? `- المحاضرات الأسبوعية (${lectures.length}): ${lecSummary}${lectures.length > 40 ? ' ...' : ''}`
        : `- Weekly lectures (${lectures.length}): ${lecSummary}${lectures.length > 40 ? ' ...' : ''}`
    );
  }

  const events = Array.isArray(ws.calendarEvents) ? ws.calendarEvents : [];
  if (events.length > 0) {
    const holidaysAndOccasions = events.filter((ev) => ev.type === 'occasion' || ev.bgStyle === 'holiday' || ev.bgStyle === 'ramadan');
    const otherEvents = events.filter((ev) => !(ev.type === 'occasion' || ev.bgStyle === 'holiday' || ev.bgStyle === 'ramadan'));

    if (holidaysAndOccasions.length > 0) {
      const recentOcc = holidaysAndOccasions
        .slice(-12)
        .map(
          (ev) =>
            `"${ev.title}" (${ev.startDate}${ev.endDate && ev.endDate !== ev.startDate ? `→${ev.endDate}` : ''}, id:${ev.id})`
        )
        .join(' | ');
      lines.push(
        isAr
          ? `- الإجازات والأعياد والمناسبات المضافة (${holidaysAndOccasions.length}): ${recentOcc}`
          : `- Added holidays & occasions (${holidaysAndOccasions.length}): ${recentOcc}`
      );
    }

    if (otherEvents.length > 0) {
      const recentOther = otherEvents
        .slice(-10)
        .map((ev) => `"${ev.title}" [${ev.type}] (${ev.startDate}, id:${ev.id})`)
        .join(' | ');
      lines.push(
        isAr
          ? `- أحدث أحداث ومهام التقويم (${otherEvents.length}): ${recentOther}`
          : `- Recent calendar items (${otherEvents.length}): ${recentOther}`
      );
    }
  }

  const exams = Array.isArray(ws.exams) ? ws.exams : [];
  if (exams.length > 0) {
    const exSummary = exams
      .slice(0, 8)
      .map((ex) => `${ex.subjectName}${ex.title ? ` (${ex.title})` : ''} ${ex.examDate}`)
      .join(' | ');
    lines.push(
      isAr
        ? `- الاختبارات المسجلة (${exams.length}): ${exSummary}`
        : `- Registered exams (${exams.length}): ${exSummary}`
    );
  }

  const pendingTasks = (Array.isArray(ws.tasks) ? ws.tasks : []).filter((t) => !t.completed);
  if (pendingTasks.length > 0) {
    const tSummary = pendingTasks
      .slice(0, 8)
      .map((t) => `"${t.title}" (${t.dueDate})`)
      .join(' | ');
    lines.push(
      isAr
        ? `- المهام الجارية (${pendingTasks.length}): ${tSummary}`
        : `- Active tasks (${pendingTasks.length}): ${tSummary}`
    );
  }

  const docs = Array.isArray(ws.documents) ? ws.documents : [];
  if (docs.length > 0) {
    const docSummary = docs
      .slice(0, 15)
      .map((d) => {
        const cleanName = d.name.replace(/_/g, ' ');
        const meta: string[] = [];
        if (typeof d.pageCount === 'number' && d.pageCount > 0) {
          meta.push(isAr ? `${d.pageCount} ص` : `${d.pageCount}p`);
        }
        if (d.subjectName) meta.push(d.subjectName);
        if (d.id) meta.push(`id:${d.id}`);
        return meta.length > 0 ? `"${cleanName}" (${meta.join(' · ')})` : `"${cleanName}"`;
      })
      .join(' | ');
    lines.push(
      isAr
        ? `- المستندات في المكتبة (${docs.length}): ${docSummary}${docs.length > 15 ? ' ...' : ''}`
        : `- Library documents (${docs.length}): ${docSummary}${docs.length > 15 ? ' ...' : ''}`
    );
  }

  if (lines.length === 0) return '';
  return isAr
    ? `ملخص الحالة الفعلية الحالية في قاعدة بيانات الطالب (IndexedDB):\n${lines.join('\n')}`
    : `Live summary of current IndexedDB workspace state:\n${lines.join('\n')}`;
}
