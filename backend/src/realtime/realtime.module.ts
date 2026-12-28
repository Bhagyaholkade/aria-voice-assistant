
import { Module } from '@nestjs/common';

import { OllamaService } from './ollama.service.js';
import { SarvamService } from './sarvam.service.js';
import { TtsService } from './tts.service.js';
import { LlmService } from './llm.service.js';
import { ToolsService } from './tools.service.js';
import { RealtimeController } from './realtime.controller.js';
import { ConversationsModule } from '../conversations/conversations.module.js';

@Module({
  imports: [ConversationsModule],
  controllers: [RealtimeController],
  providers: [OllamaService, SarvamService, TtsService, LlmService, ToolsService],
})
export class RealtimeModule {}
