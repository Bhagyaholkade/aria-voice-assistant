
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import type { Relation } from 'typeorm';
import { Conversation } from './conversation.entity.js';

@Entity('messages')
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'enum',
    enum: ['user', 'assistant'],
  })
  role: 'user' | 'assistant';

  @Column({
    type: 'longtext',
  })
  content: string;

  // Language of the message, e.g. "kn-IN" (null for older messages).
  @Column({ type: 'varchar', length: 10, nullable: true })
  language: string | null;

  // Whether the user typed or spoke this turn.
  @Column({ type: 'enum', enum: ['text', 'voice'], default: 'text' })
  inputType: 'text' | 'voice';

  @CreateDateColumn()
  createdAt: Date;

  @ManyToOne(
    () => Conversation,
    (conversation) => conversation.messages,
    {
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'conversationId' })
  conversation: Relation<Conversation>;

  @Column()
  conversationId: string;
}
