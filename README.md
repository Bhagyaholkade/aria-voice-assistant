# Aria: Multilingual AI Voice Assistant

Aria is a voice assistant you can talk to in **English, Hindi, Kannada, Marathi, Gujarati and Tamil**. It detects your language automatically and answers out loud in the same language, like a friendly tutor.

## Features

- **Voice and text chat:** tap the mic and speak, or type a message. Replies are spoken either way, unless muted.
- **Automatic language detection:** no language menu. Switch languages any time, even mid-conversation.
- **Conversation memory:** Aria remembers the chat across language switches. Every conversation is saved in MySQL.
- **Streaming replies:** text appears as it is written, and speech starts after the first sentence.
- **Interrupt, mute and stop:** cut in while Aria is speaking, or read replies silently.
- **Live weather:** ask about the weather in any city.
- **Code explanations:** code is shown in formatted blocks with a Copy button, and only the explanation is spoken.
- **Offline fallback:** a local Ollama model can answer if the main AI service is unavailable (optional).
- **Conversation history** and an **About page**.

## How it works

```
You speak → Speech to text → Language detection → AI reply → Text to speech → Aria speaks
            (Sarvam saaras)   (Sarvam + script)    (Sarvam)   (Sarvam bulbul)
```

The browser records and plays audio. The NestJS backend calls the AI services, so API keys never reach the browser. In production the backend also serves the built React app, so everything runs on one URL.

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React 19, Vite, plain CSS animations, Web Audio API |
| Backend | NestJS 12, TypeScript |
| Database | MySQL with TypeORM (tables are created automatically) |
| Speech to text | Sarvam AI `saaras:v4` |
| AI replies | Sarvam AI `sarvam-105b-conversations` |
| Text to speech | Sarvam AI `bulbul:v4-flash` (`bulbul:v3` for Tamil) |
| Offline fallback | Ollama `qwen2.5:3b` (optional) |
| Weather | Open-Meteo API (no key needed) |

## Project structure

```
backend/                  NestJS API
  src/main.ts             Server start-up, CORS, serves the built frontend
  src/app.module.ts       Settings and MySQL connection
  src/conversations/      Conversations and messages (database)
  src/realtime/           Voice pipeline: speech to text, AI replies, text to speech, weather tool
frontend/                 React app
  src/App.jsx             Chat screen, recording, streaming and audio playback
  src/MessageContent.jsx  Renders replies and code blocks
  src/About.jsx           About page
package.json              Build and start scripts used for deployment
```

## Run it locally

You need **Node.js 24**, **MySQL 8** and a **Sarvam AI API key**. Ollama is optional.

1. Create a MySQL database:
   ```sql
   CREATE DATABASE voice_assistant_db;
   ```
2. Create `backend/.env` (it is git-ignored, so never commit it):
   ```
   DB_HOST=localhost
   DB_PORT=3306
   DB_USERNAME=root
   DB_PASSWORD=your-mysql-password
   DB_DATABASE=voice_assistant_db
   SARVAM_API_KEY=your-sarvam-api-key
   LLM_PROVIDER=sarvam
   TTS_PROVIDER=sarvam
   # Optional offline fallback:
   # LLM_FALLBACK=ollama
   # OLLAMA_MODEL=qwen2.5:3b
   ```
3. Start the backend:
   ```bash
   cd backend
   npm install
   npm run start:dev
   ```
4. In a second terminal, start the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. Open http://localhost:5173 and allow microphone access.

## Settings

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | Yes | port `3306` | MySQL connection |
| `DB_SSL` | No | off | Set to `true` for hosted databases that need an encrypted connection, such as TiDB Cloud |
| `SARVAM_API_KEY` | Yes | | Sarvam AI key |
| `LLM_PROVIDER` | No | `sarvam` | `sarvam` or `ollama` |
| `LLM_FALLBACK` | No | none | Set to `ollama` to answer offline if Sarvam fails |
| `TTS_PROVIDER` | No | `sarvam` | Text-to-speech provider |
| `SARVAM_STT_MODEL` | No | `saaras:v4` | Speech-to-text model |
| `SARVAM_LLM_MODEL` | No | `sarvam-105b-conversations` | Chat model |
| `SARVAM_TTS_MODEL` | No | `bulbul:v4-flash` | Text-to-speech model |
| `SARVAM_TTS_PACE` | No | `0.95` | Speaking speed |
| `SARVAM_TTS_VOICES` | No | built-in female voices | Override voices, e.g. `en-IN:aparna_en_edtech,hi-IN:ishita_hi_edtech` |
| `OLLAMA_URL`, `OLLAMA_MODEL` | No | `http://localhost:11434`, `qwen2.5:3b` | Local Ollama fallback |
| `PORT` | No | `3000` | Backend port (set by the hosting platform) |
| `FRONTEND_URL` | No | `http://localhost:5173` | Allowed frontend origin(s) in development, comma-separated |

## Deploy for free (Render + TiDB Cloud)

1. **Database:** create a free **TiDB Cloud Starter** instance (MySQL-compatible). In its SQL editor run `CREATE DATABASE voice_assistant_db;` and copy the connection details.
2. **App:** on **Render**, create a **Web Service** from this repository:
   - Build command: `npm run build`
   - Start command: `npm start`
   - Instance type: Free
3. Add the environment variables from the Settings table, with the TiDB details, `DB_PORT=4000` and `DB_SSL=true`. Leave out `LLM_FALLBACK` online.
4. Deploy, then open the Render URL. The tables are created on first start.

The free Render plan sleeps after 15 minutes without visitors, and the first visit after that takes about a minute to load.

## Security

- API keys live only in `backend/.env` or the hosting platform's settings, never in the frontend or in git.
- Uploaded audio is limited to audio files under 5 MB. Text to speech is limited to 2,500 characters.

---

Made with ♥ by Bhagya
