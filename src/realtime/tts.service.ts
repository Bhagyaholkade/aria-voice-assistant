import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { LanguageCode } from './languages.js';
import { SarvamService } from './sarvam.service.js';

// Any text-to-speech engine (Sarvam today; e.g. a local Maya 2 server later)
// implements this, and is selected with TTS_PROVIDER in .env.
export interface TtsProvider {
  synthesize(
    text: string,
    language: LanguageCode,
  ): Promise<{ audio: Buffer; mimeType: string }>;
}

@Injectable()
export class TtsService {
  private readonly provider: TtsProvider;

  constructor(configService: ConfigService, sarvam: SarvamService) {
    const providers: Record<string, TtsProvider> = { sarvam };
    const name = configService.get<string>('TTS_PROVIDER', 'sarvam');

    if (!providers[name]) {
      throw new Error(`Unknown TTS_PROVIDER "${name}". Available: ${Object.keys(providers).join(', ')}`);
    }
    this.provider = providers[name];
  }

  synthesize(text: string, language: LanguageCode) {
    return this.provider.synthesize(text, language);
  }
}
