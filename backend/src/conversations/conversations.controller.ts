import { Controller, Get, Param, Post } from '@nestjs/common';

import { ConversationsService } from './conversations.service.js';

@Controller('conversations')
export class ConversationsController {
  constructor(
    private readonly conversationsService: ConversationsService,
  ) {}

  @Post()
  createConversation() {
    return this.conversationsService.createConversation();
  }

  @Get()
  getAllConversations() {
    return this.conversationsService.getAllConversations();
  }

  @Get(':id')
  getConversationById(@Param('id') id: string) {
    return this.conversationsService.getConversationById(id);
  }
}
