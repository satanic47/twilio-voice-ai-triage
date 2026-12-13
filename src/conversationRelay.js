/**
 * Generates Twilio ConversationRelay TwiML and processes real-time voice turns.
 */

export function buildConversationRelayTwiml({ wsUrl, welcomeGreeting }) {
  const safeWs = String(wsUrl || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const safeGreeting = String(
    welcomeGreeting || 'Hi, this is Dispatch Pulse. Briefly describe your issue and I will triage it right away.'
  )
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;');

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${safeWs}" welcomeGreeting="${safeGreeting}" ttsProvider="ElevenLabs" language="en-US" interruptible="true" />
  </Connect>
</Response>`;
}

export function classifyIncidentUtterance(utterance) {
  const text = String(utterance || '').toLowerCase();
  if (/(down|outage|500|crash|unreachable|production)/.test(text)) {
    return { severity: 'SEV-1', team: 'Platform On-Call', action: 'page_oncall' };
  }
  if (/(slow|latency|timeout|degraded|delay)/.test(text)) {
    return { severity: 'SEV-2', team: 'Backend Reliability', action: 'create_ticket' };
  }
  return { severity: 'SEV-3', team: 'Service Desk', action: 'log_inquiry' };
}

export async function generateVoiceReply({ utterance, provider = 'offline', apiKey = '' }) {
  const triage = classifyIncidentUtterance(utterance);

  if (provider === 'gemini' && apiKey) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are a calm phone triage assistant. Reply in 1-2 short spoken sentences. Caller said: "${utterance}". Severity: ${triage.severity}, Team: ${triage.team}.`,
                },
              ],
            },
          ],
        }),
      }
    );
    if (res.ok) {
      const data = await res.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (reply) {
        return { type: 'text', token: reply, last: true, triage };
      }
    }
  }

  const spoken =
    triage.severity === 'SEV-1'
      ? `Got it, this sounds like a SEV-1 outage. I am paging ${triage.team} now and keeping you on the line.`
      : triage.severity === 'SEV-2'
      ? `Understood, I logged this as SEV-2 latency for ${triage.team}. Can you share which region is affected?`
      : `Thanks for calling. I recorded this for ${triage.team} and can text you the ticket link.`;

  return { type: 'text', token: spoken, last: true, triage };
}
