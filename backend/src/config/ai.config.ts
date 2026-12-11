import { registerAs } from '@nestjs/config';

export default registerAs('ai', () => ({
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  defaultModel: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
  timeoutMs: parseInt(process.env.AI_TIMEOUT_MS ?? '20000', 10),
}));
