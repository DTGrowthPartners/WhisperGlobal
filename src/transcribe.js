'use strict';

// Transcripcion via API de OpenAI (Whisper). Usa fetch/FormData/Blob globales de Node 18+.

const config = require('./config');

const API_URL = 'https://api.openai.com/v1/audio/transcriptions';

/**
 * @param {Buffer} audioBuffer  Audio webm/opus grabado en el renderer.
 * @returns {Promise<string>}   Texto transcrito.
 */
async function transcribe(audioBuffer) {
  const { apiKey, model, language } = config.load();
  if (!apiKey) {
    throw new Error('No has configurado tu API key. Abre Ajustes (⚙) y pégala.');
  }

  const form = new FormData();
  form.append('file', new Blob([audioBuffer], { type: 'audio/webm' }), 'audio.webm');
  form.append('model', model || 'gpt-4o-transcribe');
  form.append('response_format', 'json');
  if (language) form.append('language', language);

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });

  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j.error?.message || JSON.stringify(j);
    } catch {
      detail = await res.text().catch(() => '');
    }
    throw new Error(`OpenAI ${res.status}: ${detail}`);
  }

  const data = await res.json();
  return data.text || '';
}

/**
 * Comprueba que una API key es valida (GET /v1/models).
 * @param {string} apiKey
 */
async function testApiKey(apiKey) {
  if (!apiKey) return { ok: false, error: 'Pega una API key primero' };
  try {
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (res.ok) return { ok: true };
    let msg = `Error ${res.status}`;
    try {
      const j = await res.json();
      if (j.error?.message) msg = j.error.message;
    } catch { /* noop */ }
    return { ok: false, error: msg };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

module.exports = { transcribe, testApiKey };
