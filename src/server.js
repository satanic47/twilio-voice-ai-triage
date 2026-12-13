import http from 'node:http';
import { buildConversationRelayTwiml, generateVoiceReply } from './conversationRelay.js';

const PORT = Number(process.env.PORT || 8080);

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'twilio-voice-ai-triage' }));
    return;
  }

  if (req.method === 'POST' && req.url === '/twiml') {
    const host = req.headers.host || `localhost:${PORT}`;
    const twiml = buildConversationRelayTwiml({ wsUrl: `wss://${host}/ws` });
    res.writeHead(200, { 'Content-Type': 'text/xml' });
    res.end(twiml);
    return;
  }

  if (req.method === 'POST' && req.url === '/simulate-turn') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const parsed = JSON.parse(body || '{}');
    const result = await generateVoiceReply({
      utterance: parsed.utterance || '',
      provider: process.env.LLM_PROVIDER || 'offline',
      apiKey: process.env.GEMINI_API_KEY || '',
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  server.listen(PORT, () => {
    console.log(`Twilio Voice AI Triage listening on http://127.0.0.1:${PORT}`);
  });
}

export { server };
