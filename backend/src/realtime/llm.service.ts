import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { LANGUAGES, type LanguageCode } from './languages.js';
import { OllamaService } from './ollama.service.js';
import { SarvamService } from './sarvam.service.js';
import { TOOL_DEFINITIONS, ToolsService } from './tools.service.js';

export type ToolCall = { id: string; name: string; arguments: string };

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: unknown[] }
  | { role: 'tool'; content: string; tool_call_id: string };

// What a provider streams back: answer text, or a request to run tools.
export type LlmEvent = { type: 'text'; text: string } | { type: 'tool_calls'; calls: ToolCall[] };

// Any chat model (Sarvam cloud, local Ollama, ...) implements this,
// and is selected with LLM_PROVIDER (and LLM_FALLBACK) in .env.
// Providers that cannot call tools simply ignore `tools`.
export interface LlmProvider {
  stream(messages: ChatMessage[], signal: AbortSignal, tools?: unknown[]): AsyncGenerator<LlmEvent>;
}

const MAX_TOOL_ROUNDS = 3;

const systemPrompt = (language: LanguageCode) => {
  const name = LANGUAGES[language];
  const now = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'full',
    timeStyle: 'short',
  });

  return [
    'You are Aria, a warm, caring and friendly tutor and voice assistant, as knowledgeable and accurate as a top AI assistant.',
    'Speak like a kind teacher talking to a student: encouraging, patient and natural, never robotic or overly formal.',
    'You understand English, Kannada, Hindi, Marathi, Gujarati and Tamil, including code-mixed speech.',
    'Always answer in the language of the latest message, even if earlier messages were in another language, and remember everything said earlier in the conversation.',
    'Keep common English technical words (like Python, computer, internet) as people normally say them. Do not translate unnecessarily.',
    'Give correct, clear answers. For greetings or small talk reply in one or two sentences; when asked to explain something, give a clear explanation of about three to six sentences.',
    `The current date and time in India is ${now}. Mention it only when the user asks about the date, day or time.`,
    'For weather questions call the get_weather tool and answer from its result; ask which city if the user did not say. Do not mention the weather unless asked.',
    'You cannot access news, sports scores, prices or other live information yet; say so honestly instead of guessing.',
    // Code is shown on screen but never read aloud (the frontend skips code blocks when speaking).
    'When the user asks for code, an example, or how something works in programming, include a short, correct, runnable code example in a markdown code block with the language name (for example ```javascript), with brief code comments in English. Explain the code in the user\'s language in plain sentences before and after the block, and say that the code is shown on the screen. Show one concept at a time and keep each example under about 25 lines.',
    // Text written for speech: these help the voice sound natural.
    'Outside code blocks your reply is spoken aloud by a voice engine, so write the way a person speaks: short, complete sentences, with commas where a speaker would naturally pause.',
    'No markdown headings, bold text, bullet points, numbered lists, emojis, brackets or symbols like * # / ; write units in words (for example "24 degrees", "20 percent").',
    // The reply language goes last so it outweighs the language of earlier turns.
    `IMPORTANT: the user's latest message is in ${name}, so your whole reply must be in natural, grammatically correct ${name}` +
      (language === 'en-IN'
        ? ' (if they wrote Hindi, Kannada, Marathi or Gujarati in English letters, like Hinglish, reply in that same style).'
        : `, written in the ${name} script.`),
  ].join(' ');
};

@Injectable()
export class LlmService {
  private readonly provider: LlmProvider;
  private readonly fallback?: LlmProvider;

  constructor(
    configService: ConfigService,
    sarvam: SarvamService,
    ollama: OllamaService,
    private readonly tools: ToolsService,
  ) {
    const providers: Record<string, LlmProvider> = { sarvam, ollama };
    const pick = (key: string, defaultName?: string) => {
      const name = configService.get<string>(key, defaultName ?? '');
      if (!name) return undefined;
      if (!providers[name]) {
        throw new Error(`Unknown ${key} "${name}". Available: ${Object.keys(providers).join(', ')}`);
      }
      return providers[name];
    };

    this.provider = pick('LLM_PROVIDER', 'sarvam')!;
    const fallback = pick('LLM_FALLBACK');
    this.fallback = fallback !== this.provider ? fallback : undefined;
  }

  // Streams the reply in the given language, using the recent conversation as context.
  // If the main provider fails before answering, the fallback provider is used.
  async *stream(history: ChatMessage[], language: LanguageCode, signal: AbortSignal) {
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt(language) },
      ...history.slice(-20),
    ];

    let answered = false;
    try {
      for await (const text of this.answer(this.provider, messages, signal)) {
        answered = true;
        yield text;
      }
    } catch (error) {
      if (signal.aborted || answered || !this.fallback) throw error;
      console.warn('Main LLM failed, using fallback:', (error as Error).message);
      yield* this.answer(this.fallback, messages, signal);
    }
  }

  // Runs the model, executing any tools it asks for, until it gives a text answer.
  private async *answer(provider: LlmProvider, messages: ChatMessage[], signal: AbortSignal) {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      let calls: ToolCall[] = [];
      const tools = round < MAX_TOOL_ROUNDS ? TOOL_DEFINITIONS : undefined;

      for await (const event of provider.stream(messages, signal, tools)) {
        if (event.type === 'text') yield event.text;
        else calls = event.calls;
      }
      if (!calls.length) return;

      const results = await Promise.all(
        calls.map(async (call) => ({
          role: 'tool' as const,
          tool_call_id: call.id,
          content: await this.tools.run(call.name, call.arguments),
        })),
      );

      messages = [
        ...messages,
        {
          role: 'assistant',
          content: null,
          tool_calls: calls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: call.arguments },
          })),
        },
        ...results,
      ];
    }
  }
}
