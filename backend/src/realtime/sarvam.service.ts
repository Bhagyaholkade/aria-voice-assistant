import { BadGatewayException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { detectLanguage, toLanguage, type LanguageCode } from './languages.js';
import type { ChatMessage, LlmEvent, LlmProvider, ToolCall } from './llm.service.js';
import { readLines } from './ollama.service.js';
import type { TtsProvider } from './tts.service.js';

const SARVAM_URL = 'https://api.sarvam.ai';
const TIMEOUT_MS = 30_000;

// Below this confidence the detected language is not trusted (our own threshold;
// Sarvam documents the 0-1 value but no cut-off).
const MIN_LANGUAGE_PROBABILITY = 0.5;

// Aria's female voice for each language and TTS model. bulbul:v4-flash voices are made for
// one language and style: "edtech" (teaching) where Sarvam offers one, else "conversational".
// All were checked: female pitch range and 98-100% clear in a speech-to-text round trip.
// Override with SARVAM_TTS_VOICES in .env, e.g. "en-IN:ritu_en_edtech,kn-IN:sahana_kn_customer".
const FEMALE_VOICES: Record<string, Partial<Record<LanguageCode, string>>> = {
  'bulbul:v4-flash': {
    'en-IN': 'aparna_en_edtech', // Sarvam's top EdTech/tutor pick for English
    'hi-IN': 'ishita_hi_edtech',
    'kn-IN': 'chaitra_kn_conversation',
    'mr-IN': 'ishita_mr_conversational',
    'gu-IN': 'pooja_gu_conversational',
  },
  // Sarvam's "Speaker selection by language" recommendations for bulbul:v3.
  'bulbul:v3': {
    'en-IN': 'ishita',
    'kn-IN': 'ishita',
    'hi-IN': 'priya',
    'mr-IN': 'priya',
    'gu-IN': 'priya',
    'ta-IN': 'ishita',
  },
};

const EXTENSIONS: Record<string, string> = {
  webm: 'webm',
  ogg: 'ogg',
  wav: 'wav',
  'x-wav': 'wav',
  mpeg: 'mp3',
  mp4: 'm4a',
};

export type Transcription = {
  transcript: string;
  languageCode: LanguageCode | null;
  languageProbability: number | null;
  // True when the speech or its language could not be recognised reliably.
  unclear: boolean;
};

@Injectable()
export class SarvamService implements TtsProvider, LlmProvider {
  constructor(private readonly configService: ConfigService) {}

  // Speech -> text. Sarvam also detects which language was spoken.
  async transcribe(audio: Buffer, mimeType: string): Promise<Transcription> {
    const subtype = mimeType.split(';')[0].split('/')[1];
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(audio)], { type: mimeType }),
      `speech.${EXTENSIONS[subtype] ?? 'webm'}`,
    );
    form.append('model', this.configService.get('SARVAM_STT_MODEL', 'saaras:v4'));
    form.append('mode', 'transcribe');
    form.append('language_code', 'unknown'); // automatic language detection

    const data = await (await this.post('/speech-to-text', { body: form })).json();
    const transcript: string = (data.transcript ?? '').trim();
    const probability: number | null = data.language_probability ?? null;
    const detected = toLanguage(data.language_code);

    // Sarvam's answer is used when confident; otherwise fall back to the script
    // of the transcript only if it is clearly Kannada/Devanagari/Gujarati/Tamil.
    const lowConfidence = probability !== null && probability < MIN_LANGUAGE_PROBABILITY;
    const fromScript = detectLanguage(transcript);
    const languageCode =
      detected && !lowConfidence ? detected : fromScript !== 'en-IN' ? fromScript : null;

    return {
      transcript,
      languageCode,
      languageProbability: probability,
      unclear: !transcript || !languageCode,
    };
  }

  // Picks the model and female voice for a language (falls back to bulbul:v3 when the
  // configured model has no voice for it, e.g. Tamil on bulbul:v4-flash).
  private voiceFor(language: LanguageCode) {
    const model = this.configService.get('SARVAM_TTS_MODEL', 'bulbul:v4-flash');
    const overrides = Object.fromEntries(
      (this.configService.get<string>('SARVAM_TTS_VOICES') ?? '')
        .split(',')
        .map((pair) => pair.split(':').map((part) => part.trim()))
        .filter(([lang, voice]) => lang && voice),
    );
    const speaker = overrides[language] ?? FEMALE_VOICES[model]?.[language];
    return speaker
      ? { model, speaker }
      : { model: 'bulbul:v3', speaker: FEMALE_VOICES['bulbul:v3'][language] ?? 'ishita' };
  }

  // Text -> speech (Ogg Opus) in Aria's female voice for the language.
  async synthesize(text: string, language: LanguageCode) {
    const { model, speaker } = this.voiceFor(language);
    const response = await this.post('/text-to-speech', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        language_code: language,
        model,
        speaker,
        // Calm, unhurried tutor pace (Sarvam suggests 0.8-1.0 for teaching and conversation).
        // Pitch is left at the voice's natural 0 and temperature at Sarvam's default 0.6.
        pace: Number(this.configService.get('SARVAM_TTS_PACE', 0.95)),
        // Reads numbers, dates and mixed-script text the way a person would say them.
        enable_preprocessing: true,
        // Opus is ~5x smaller than WAV, so audio downloads (and starts playing) much sooner.
        output_audio_codec: 'opus',
        speech_sample_rate: 24000,
      }),
    });
    const data = await response.json();

    return { audio: Buffer.from(data.audios.join(''), 'base64'), mimeType: 'audio/ogg' };
  }

  // Chat reply from Sarvam's LLM, streamed (OpenAI-style server-sent events).
  // Yields answer text as it arrives, or the tool calls the model wants to make.
  async *stream(
    messages: ChatMessage[],
    signal: AbortSignal,
    tools?: unknown[],
  ): AsyncGenerator<LlmEvent> {
    const response = await this.post(
      '/v2/chat/completions',
      {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.configService.get('SARVAM_LLM_MODEL', 'sarvam-105b-conversations'),
          messages,
          stream: true,
          temperature: 0.6,
          top_p: 1,
          max_tokens: 2048, // room for a code example plus its explanation
          ...(tools?.length ? { tools, tool_choice: 'auto' } : {}),
        }),
      },
      signal,
    );

    // Tool calls arrive in pieces (by index) and are complete at the end of the stream.
    const calls: ToolCall[] = [];

    for await (const line of readLines(response.body!)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;

      const delta = JSON.parse(data).choices?.[0]?.delta;
      // Only the answer is used; any reasoning (delta.reasoning_content) is skipped.
      if (delta?.content) yield { type: 'text', text: delta.content };

      for (const part of delta?.tool_calls ?? []) {
        const call = (calls[part.index ?? 0] ??= { id: '', name: '', arguments: '' });
        call.id += part.id ?? '';
        call.name += part.function?.name ?? '';
        call.arguments += part.function?.arguments ?? '';
      }
    }

    if (calls.length) yield { type: 'tool_calls', calls: calls.filter(Boolean) };
  }

  private async post(path: string, init: RequestInit, signal?: AbortSignal) {
    const apiKey = this.configService.get<string>('SARVAM_API_KEY');
    if (!apiKey) {
      throw new InternalServerErrorException('SARVAM_API_KEY is missing in .env');
    }

    let response: Response;
    try {
      response = await fetch(SARVAM_URL + path, {
        ...init,
        method: 'POST',
        headers: { ...init.headers, 'api-subscription-key': apiKey },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS * 2)])
          : AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      console.error(`Sarvam ${path} unreachable:`, (error as Error).message);
      throw new BadGatewayException('Could not reach Sarvam. Check your internet connection.');
    }

    if (!response.ok) {
      console.error(`Sarvam ${path} error ${response.status}:`, await response.text());
      throw new BadGatewayException(`Sarvam request failed (${response.status})`);
    }

    return response;
  }
}
