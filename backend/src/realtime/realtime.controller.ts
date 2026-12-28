import {
  BadRequestException,
  Body,
  Controller,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { ConversationsService } from '../conversations/conversations.service.js';
import { detectLanguage, toLanguage } from './languages.js';
import { LlmService } from './llm.service.js';
import { SarvamService } from './sarvam.service.js';
import { TtsService } from './tts.service.js';

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // ~25 s of browser audio is far smaller
const AUDIO_TYPES = /^(audio\/(webm|ogg|wav|x-wav|mpeg|mp4)|video\/webm)(;|$)/;

// Pipeline: transcribe (STT + language detection) -> chat (LLM_PROVIDER) -> tts
@Controller('realtime')
export class RealtimeController {
  constructor(
    private readonly llmService: LlmService,
    private readonly sarvamService: SarvamService,
    private readonly ttsService: TtsService,
    private readonly conversationsService: ConversationsService,
  ) {}

  // 1. Speech -> text, plus the detected language and its confidence.
  @Post('transcribe')
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: { fileSize: MAX_AUDIO_BYTES },
      fileFilter: (_req, file, done) =>
        AUDIO_TYPES.test(file.mimetype)
          ? done(null, true)
          : done(new BadRequestException(`Unsupported audio type: ${file.mimetype}`), false),
    }),
  )
  transcribe(@UploadedFile() audio?: { buffer: Buffer; mimetype: string; size: number }) {
    if (!audio?.size) throw new BadRequestException('audio file is required');
    return this.sarvamService.transcribe(audio.buffer, audio.mimetype);
  }

  // 2. Streams the AI reply as plain text while it is generated.
  // The reply language is sent back in the X-Language header.
  @Post('chat')
  async chat(
    @Body('conversationId') conversationId: string,
    @Body('message') message: string,
    @Body('language') requestedLanguage: string | undefined,
    @Body('inputType') requestedInputType: string | undefined,
    @Res() res: Response,
  ) {
    const text = message?.trim();

    if (!conversationId || !text) {
      return res
        .status(400)
        .json({ message: 'conversationId and message are required' });
    }

    // Voice input sends the STT-detected language; typed text is detected here.
    const language = toLanguage(requestedLanguage) ?? detectLanguage(text);
    const inputType = requestedInputType === 'voice' ? 'voice' : 'text';

    const conversation =
      await this.conversationsService.getConversationById(conversationId);

    await this.conversationsService.addMessage(conversationId, 'user', text, language, inputType);

    // Full history in every language, so context survives language switches.
    const history = [
      ...conversation.messages.map(({ role, content }) => ({ role, content })),
      { role: 'user' as const, content: text },
    ];

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Language', language);

    // Stop generating if the client disconnects.
    const abort = new AbortController();
    res.on('close', () => abort.abort());

    let reply = '';

    try {
      for await (const chunk of this.llmService.stream(
        history,
        language,
        abort.signal,
      )) {
        reply += chunk;
        res.write(chunk);
      }
    } catch (error) {
      if (!abort.signal.aborted) {
        console.error('LLM streaming error:', error);
      }
    }

    if (reply.trim()) {
      await this.conversationsService.addMessage(
        conversationId,
        'assistant',
        reply,
        language,
        inputType,
      );
    }

    res.end();
  }

  // 3. Text -> speech in the given language, using the TTS_PROVIDER from .env.
  @Post(['tts', 'speak'])
  async tts(
    @Body('text') text: string,
    @Body('language') language: string | undefined,
    @Res() res: Response,
  ) {
    if (!text?.trim()) throw new BadRequestException('text is required');
    if (text.length > 2500) throw new BadRequestException('text is too long (max 2500 characters)');

    const { audio, mimeType } = await this.ttsService.synthesize(
      text.trim(),
      toLanguage(language) ?? detectLanguage(text),
    );

    res.setHeader('Content-Type', mimeType);
    res.send(audio);
  }
}
