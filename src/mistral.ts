import type { IntentProvider } from './avatar.ts';
import { intents } from './avatar-replies.ts';

export function createMistralIntentProvider(apiKey: string, model = 'mistral-small-latest'): IntentProvider {
  return async question => {
    const response = await fetch('https://api.mistral.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(3_000),
      body: JSON.stringify({
        model, temperature: 0, max_tokens: 40, response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `Classe cette question sur un simulateur d’urgences. Renvoie uniquement un objet JSON avec la clé intent, parmi : ${intents.join(', ')}. Utilise situation pour une demande de contexte ou de cause, et proposal si l’utilisateur demande une idée pour augmenter les transferts. Utilise unknown pour une question hors sujet. Ne réponds pas à la question elle-même.` },
          { role: 'user', content: question },
        ],
      }),
    });
    if (!response.ok) return;
    const result = await response.json() as { choices?: { message?: { content?: string } }[] };
    const content = result.choices?.[0]?.message?.content;
    if (!content) return;
    const parsed: unknown = JSON.parse(content);
    if (parsed && typeof parsed === 'object' && 'intent' in parsed) {
      return intents.find(intent => intent === parsed.intent);
    }
  };
}
