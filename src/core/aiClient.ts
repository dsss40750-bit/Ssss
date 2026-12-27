import {
  unifiedAiService,
  loadCustomGeminiKey,
  saveCustomGeminiKey,
  type AiClientResult,
  type ExtractedSchedulePayload,
  type OpenPageAiMode,
  type OpenPageAiResponse,
} from './unifiedAiService.ts';

export type {
  AiClientResult,
  ExtractedSchedulePayload,
  OpenPageAiMode,
  OpenPageAiResponse,
};

export { loadCustomGeminiKey, saveCustomGeminiKey };

export const aiClient = {
  assistOpenPage: unifiedAiService.assistOpenPage,
  generateFlashcardsFromText: unifiedAiService.generateFlashcardsFromText,
  translateExcerpt: unifiedAiService.translateExcerpt,
  translateRegionImage: unifiedAiService.translateRegionImage,
  generateStudyPlan: unifiedAiService.generateStudyPlan,
  parseScheduleImage: unifiedAiService.parseScheduleImage,
  streamAssistantChat: unifiedAiService.streamUnifiedChat,
};
