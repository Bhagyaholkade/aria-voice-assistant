
import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Conversation } from './entities/conversation.entity.js';
import { Message } from './entities/message.entity.js';

@Injectable()
export class ConversationsService {
  constructor(
    @InjectRepository(Conversation)
    private readonly conversationRepository: Repository<Conversation>,

    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
  ) {}

  // Create a new conversation
  async createConversation() {
    const conversation = this.conversationRepository.create({
      title: 'New conversation',
    });

    return this.conversationRepository.save(conversation);
  }

  // Get all conversations
  async getAllConversations() {
    return this.conversationRepository.find({
      order: {
        updatedAt: 'DESC',
      },
    });
  }

  // Get one conversation with its messages
  async getConversationById(id: string) {
    const conversation = await this.conversationRepository.findOne({
      where: { id },
      relations: {
        messages: true,
      },
      order: {
        messages: {
          createdAt: 'ASC',
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  // Rename a conversation
  async renameConversation(id: string, title: string) {
    const conversation = await this.conversationRepository.findOne({
      where: { id },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    conversation.title = title.trim();

    return this.conversationRepository.save(conversation);
  }

  // Delete a conversation
  async deleteConversation(id: string) {
    const conversation = await this.conversationRepository.findOne({
      where: { id },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    await this.conversationRepository.remove(conversation);

    return {
      message: 'Conversation deleted successfully',
    };
  }


  // Save a user or assistant message
  async addMessage(
    conversationId: string,
    role: 'user' | 'assistant',
    content: string,
    language: string | null = null,
    inputType: 'text' | 'voice' = 'text',
  ) {
    const conversation = await this.conversationRepository.findOne({
      where: { id: conversationId },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    const message = this.messageRepository.create({
      conversationId,
      role,
      content,
      language,
      inputType,
    });

    const savedMessage = await this.messageRepository.save(message);

    // Update conversation's last activity time
    conversation.updatedAt = new Date();
    await this.conversationRepository.save(conversation);

    return savedMessage;
  }

}
