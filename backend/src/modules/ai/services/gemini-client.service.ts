import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { PromptPair } from './ai-prompt.service';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';

export interface StructuredAiResult<T> {
  data: T;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

@Injectable()
export class GeminiClientService {
  private readonly logger = new Logger(GeminiClientService.name);
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly timeoutMs: number;
  private readonly client: GoogleGenAI | null;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('ai.geminiApiKey') ?? '';
    this.defaultModel =
      this.configService.get<string>('ai.defaultModel') ?? 'gemini-2.5-flash';
    this.timeoutMs =
      this.configService.get<number>('ai.timeoutMs') ?? 20_000;

    if (this.apiKey.trim()) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey.trim() });
    } else {
      this.client = null;
      this.logger.warn(
        'GEMINI_API_KEY not configured — AI intelligence jobs will be skipped until configured',
      );
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async generateStructured<T>(
    prompt: PromptPair,
    schema: z.ZodType<T>,
  ): Promise<StructuredAiResult<T>> {
    if (!this.client) {
      throw new AppError(
        ErrorCodes.AI_NOT_CONFIGURED,
        'Gemini AI is not configured on the server',
        503,
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.client.models.generateContent({
        model: this.defaultModel,
        contents: prompt.userContent,
        config: {
          systemInstruction: prompt.systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.2,
          abortSignal: controller.signal,
        },
      });

      const rawText = (response.text ?? '')
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      if (!rawText) {
        throw new Error('Gemini returned an empty response');
      }

      const parsedJson = JSON.parse(rawText);
      const validated = schema.safeParse(parsedJson);
      if (!validated.success) {
        throw new Error(
          `Gemini output failed Zod validation: ${validated.error.issues
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ')}`,
        );
      }

      return {
        data: validated.data,
        model: this.defaultModel,
        promptTokens: response.usageMetadata?.promptTokenCount ?? 0,
        completionTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
