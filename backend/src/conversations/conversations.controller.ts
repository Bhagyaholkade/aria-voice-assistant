
import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
} from '@nestjs/common';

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

  @Patch(':id')
  renameConversation(
    @Param('id') id: string,
    @Body('title') title: string,
  ) {
    return this.conversationsService.renameConversation(id, title);
  }

  @Delete(':id')
  deleteConversation(@Param('id') id: string) {
    return this.conversationsService.deleteConversation(id);
  }
}
