const config = require('../config');
const { fetchJson } = require('../lib/http');
const { HttpError } = require('../lib/errors');

const llmConfigured = () => Boolean(config.groqKey);

async function complete({ system, messages, maxTokens = 1500 }) {
  if (!llmConfigured()) {
    throw new HttpError(
      503,
      'LLM_NOT_CONFIGURED',
      'GROQ_API_KEY is not set on the server. Add it to server/.env and restart.'
    );
  }

  const body = await fetchJson('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.groqKey}`,
    },
    body: JSON.stringify({
      model: config.llmModel,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        ...messages,
      ],
    }),
  });

  const text = body.choices?.[0]?.message?.content?.trim();

  if (!text) {
    throw new HttpError(
      502,
      'UPSTREAM_ERROR',
      'The Groq model returned an empty response.'
    );
  }

  return text;
}

module.exports = { complete, llmConfigured };
