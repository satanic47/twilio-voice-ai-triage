import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversationRelayTwiml,
  classifyIncidentUtterance,
  generateVoiceReply,
} from '../src/conversationRelay.js';

test('buildConversationRelayTwiml emits valid ConversationRelay TwiML', () => {
  const xml = buildConversationRelayTwiml({ wsUrl: 'wss://demo.ngrok.io/ws' });
  assert.match(xml, /<ConversationRelay url="wss:\/\/demo\.ngrok\.io\/ws"/);
  assert.match(xml, /interruptible="true"/);
});

test('classifyIncidentUtterance assigns SEV-1 on outage keywords', () => {
  const res = classifyIncidentUtterance('Our production checkout API is down with 500 errors');
  assert.equal(res.severity, 'SEV-1');
  assert.equal(res.action, 'page_oncall');
});

test('generateVoiceReply returns spoken ConversationRelay JSON payload', async () => {
  const res = await generateVoiceReply({ utterance: 'API latency is slow in EU', provider: 'offline' });
  assert.equal(res.type, 'text');
  assert.equal(res.last, true);
  assert.equal(res.triage.severity, 'SEV-2');
});
