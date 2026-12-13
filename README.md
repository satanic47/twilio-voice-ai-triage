# DispatchPulse — Real-Time Voice AI Incident Triage (Twilio Voice AI Hackathon)

**Track:** Track 1: The Voice AI Agent

DispatchPulse answers phone calls using **Twilio ConversationRelay**, classifies incident severity (`SEV-1`, `SEV-2`, `SEV-3`) in real time, and responds naturally via Gemini/OpenAI/Anthropic (with deterministic offline fallback).

## Setup & Run

1. Start the server:
   ```bash
   npm start
   ```
2. Expose with `ngrok http 8080`, then set your Twilio Phone Number's **Voice Webhook (`POST`)** to `https://<your-ngrok>/twiml`.
3. Optional: set `LLM_PROVIDER=gemini` and `GEMINI_API_KEY=...` for live LLM responses.

## Run Automated Tests

```bash
node --test tests/voice.test.mjs
```
