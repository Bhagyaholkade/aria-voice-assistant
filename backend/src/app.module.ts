
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConversationsModule } from './conversations/conversations.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';

@Module({
imports: [
  ConfigModule.forRoot({
    isGlobal: true,
  }),

  TypeOrmModule.forRootAsync({
    inject: [ConfigService],
    useFactory: (configService: ConfigService) => ({
      type: 'mysql',
      host: configService.get<string>('DB_HOST'),
      port: configService.get<number>('DB_PORT', 3306),
      username: configService.get<string>('DB_USERNAME'),
      password: configService.get<string>('DB_PASSWORD'),
      database: configService.get<string>('DB_DATABASE'),
      // Hosted databases such as TiDB Cloud require an encrypted connection.
      ssl: configService.get<string>('DB_SSL') === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
      autoLoadEntities: true,
      synchronize: true,
    }),
  }),

  RealtimeModule,
  ConversationsModule,
],
})
export class AppModule {}
