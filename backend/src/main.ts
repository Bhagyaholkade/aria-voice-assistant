import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Local dev: the Vite dev server on 5173 calls this API. FRONTEND_URL can add more origins.
  app.enableCors({
    origin: (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(','),
    methods: ['GET', 'POST', 'OPTIONS'],
    credentials: true,
    exposedHeaders: ['X-Language'],
  });

  // In production the backend also serves the built React app, so both share one URL.
  const web = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'dist');
  if (existsSync(web)) app.useStaticAssets(web);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);

  console.log(`Backend running on http://localhost:${port}`);
}

void bootstrap();
