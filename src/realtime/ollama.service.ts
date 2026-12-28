import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { ChatMessage, LlmEvent, LlmProvider } from './llm.service.js';

// Local chat model through Ollama (LLM_PROVIDER=ollama, or LLM_FALLBACK=ollama for offline use).
// Tools are not used here: small local models call them unreliably.
@Injectable()
export class OllamaService implements LlmProvider {
  private readonly url: string;
  private readonly model: string;

  constructor(configService: ConfigService) {
    this.url = configService.get('OLLAMA_URL', 'http://localhost:11434');
    this.model = configService.get('OLLAMA_MODEL', 'qwen2.5:3b');
  }

  // Yields the reply text piece by piece as the model generates it.
  async *stream(messages: ChatMessage[], signal: AbortSignal): AsyncGenerator<LlmEvent> {
    const response = await fetch(`${this.url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model: this.model,
        messages,
        stream: true,
        think: false, // skip the reasoning step on models that have one (e.g. Qwen 3)
        keep_alive: '10m',
        options: { num_predict: 1024, num_ctx: 4096, temperature: 0.7 },
      }),
    });

    if (!response.ok || !response.body) {
      throw new Error(`Ollama request failed (${response.status}): ${await response.text()}`);
    }

    // Ollama sends one JSON object per line.
    for await (const line of readLines(response.body)) {
      const text = JSON.parse(line).message?.content;
      if (text) yield { type: 'text', text };
    }
  }
}

// Splits a streamed response body into non-empty lines.
export async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (line.trim()) yield line.trim();
    }
  }
  if (buffer.trim()) yield buffer.trim();
}
