import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversationRelayTwiml,
  classifyIncidentUtterance,
  generateVoiceReply,
} from '../src/conversationRelay.js';
import { server } from '../src/server.js';

test('01: TwiML includes XML declaration and Response/Connect tags', () => {
  const xml = buildConversationRelayTwiml({ wsUrl: 'wss://example.com/ws' });
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<Response>/);
  assert.match(xml, /<Connect>/);
});

test('02: TwiML sets ConversationRelay url and interruptible=true', () => {
  const xml = buildConversationRelayTwiml({ wsUrl: 'wss://demo.ngrok.io/ws' });
  assert.match(xml, /<ConversationRelay url="wss:\/\/demo\.ngrok\.io\/ws"/);
  assert.match(xml, /interruptible="true"/);
});

test('03: TwiML escapes ampersands and quotes in wsUrl and greeting', () => {
  const xml = buildConversationRelayTwiml({
    wsUrl: 'wss://demo.io/ws?a=1&b=2',
    welcomeGreeting: 'Hello "User" & Team',
  });
  assert.match(xml, /wss:\/\/demo\.io\/ws\?a=1&amp;b=2/);
  assert.match(xml, /Hello &quot;User&quot; &amp; Team/);
});

test('04: TwiML uses default greeting when none supplied', () => {
  const xml = buildConversationRelayTwiml({ wsUrl: 'wss://demo.io/ws' });
  assert.match(xml, /Dispatch Pulse/);
});

test('05: classify SEV-1 for outage keyword', () => {
  assert.equal(classifyIncidentUtterance('There is a major outage').severity, 'SEV-1');
});

test('06: classify SEV-1 for down keyword', () => {
  assert.equal(classifyIncidentUtterance('Login service is down').severity, 'SEV-1');
});

test('07: classify SEV-1 for 500 keyword', () => {
  assert.equal(classifyIncidentUtterance('Getting 500 errors everywhere').severity, 'SEV-1');
});

test('08: classify SEV-1 for crash / unreachable / production', () => {
  assert.equal(classifyIncidentUtterance('Worker crash loop').severity, 'SEV-1');
  assert.equal(classifyIncidentUtterance('Host unreachable').severity, 'SEV-1');
  assert.equal(classifyIncidentUtterance('Production issue').severity, 'SEV-1');
});

test('09: classify SEV-2 for slow / latency / timeout / degraded / delay', () => {
  for (const phrase of ['App is slow', 'High latency', 'Gateway timeout', 'Degraded DB', 'Queue delay']) {
    const res = classifyIncidentUtterance(phrase);
    assert.equal(res.severity, 'SEV-2');
    assert.equal(res.action, 'create_ticket');
  }
});

test('10: classify SEV-3 for general inquiries', () => {
  const res = classifyIncidentUtterance('How do I rotate my API key?');
  assert.equal(res.severity, 'SEV-3');
  assert.equal(res.team, 'Service Desk');
  assert.equal(res.action, 'log_inquiry');
});

test('11: classify handles empty or null utterance safely', () => {
  assert.equal(classifyIncidentUtterance('').severity, 'SEV-3');
  assert.equal(classifyIncidentUtterance(null).severity, 'SEV-3');
});

test('12: classify is case-insensitive', () => {
  assert.equal(classifyIncidentUtterance('OUTAGE IN US-EAST').severity, 'SEV-1');
});

test('13: generateVoiceReply offline SEV-1 mentions paging', async () => {
  const res = await generateVoiceReply({ utterance: 'API is down', provider: 'offline' });
  assert.equal(res.type, 'text');
  assert.equal(res.last, true);
  assert.match(res.token, /SEV-1/);
  assert.match(res.token, /paging/);
});

test('14: generateVoiceReply offline SEV-2 asks for region', async () => {
  const res = await generateVoiceReply({ utterance: 'Seeing high latency', provider: 'offline' });
  assert.equal(res.triage.severity, 'SEV-2');
  assert.match(res.token, /region/);
});

test('15: generateVoiceReply offline SEV-3 logs ticket', async () => {
  const res = await generateVoiceReply({ utterance: 'Need billing invoice copy', provider: 'offline' });
  assert.equal(res.triage.severity, 'SEV-3');
  assert.match(res.token, /Service Desk/);
});

test('16: generateVoiceReply uses Gemini API response when provider=gemini succeeds', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: 'Paging on-call for your SEV-1 outage now.' }] } }],
    }),
  });
  try {
    const res = await generateVoiceReply({ utterance: 'Checkout down', provider: 'gemini', apiKey: 'k' });
    assert.equal(res.token, 'Paging on-call for your SEV-1 outage now.');
    assert.equal(res.triage.severity, 'SEV-1');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('17: generateVoiceReply falls back gracefully when Gemini returns non-OK', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  try {
    const res = await generateVoiceReply({ utterance: 'Checkout down', provider: 'gemini', apiKey: 'k' });
    assert.equal(res.triage.severity, 'SEV-1');
    assert.match(res.token, /SEV-1/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('18: HTTP /health returns 200 JSON ok:true', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const resp = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(resp.status, 200);
    const body = await resp.json();
    assert.equal(body.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('19: HTTP POST /twiml returns text/xml ConversationRelay', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const resp = await fetch(`http://127.0.0.1:${port}/twiml`, { method: 'POST' });
    assert.equal(resp.status, 200);
    assert.match(resp.headers.get('content-type'), /text\/xml/);
    const xml = await resp.text();
    assert.match(xml, /<ConversationRelay/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('20: HTTP POST /simulate-turn and unknown route 404', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const turnResp = await fetch(`http://127.0.0.1:${port}/simulate-turn`, {
      method: 'POST',
      body: JSON.stringify({ utterance: 'Gateway timeout in EU' }),
    });
    assert.equal(turnResp.status, 200);
    const turnBody = await turnResp.json();
    assert.equal(turnBody.triage.severity, 'SEV-2');

    const notFound = await fetch(`http://127.0.0.1:${port}/unknown`);
    assert.equal(notFound.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
