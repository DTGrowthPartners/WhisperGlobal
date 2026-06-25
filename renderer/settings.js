'use strict';

const keyEl = document.getElementById('key');
const modelEl = document.getElementById('model');
const langEl = document.getElementById('lang');
const statusEl = document.getElementById('status');
const toggleKey = document.getElementById('toggleKey');

function setStatus(text, kind) {
  statusEl.textContent = text || '';
  statusEl.className = 'status' + (kind ? ' ' + kind : '');
}

(async () => {
  const c = await window.settings.get();
  keyEl.value = c.apiKey || '';
  modelEl.value = c.model || 'gpt-4o-transcribe';
  langEl.value = c.language || '';
  if (!c.apiKey) setStatus('Pega tu API key para empezar.', 'busy');
})();

toggleKey.addEventListener('click', () => {
  keyEl.type = keyEl.type === 'password' ? 'text' : 'password';
});

document.getElementById('test').addEventListener('click', async () => {
  setStatus('Probando…', 'busy');
  const r = await window.settings.test({ apiKey: keyEl.value.trim() });
  if (r.ok) setStatus('✓ API key válida', 'ok');
  else setStatus('✗ ' + (r.error || 'No válida'), 'err');
});

document.getElementById('save').addEventListener('click', async () => {
  await window.settings.save({
    apiKey: keyEl.value.trim(),
    model: modelEl.value,
    language: langEl.value.trim()
  });
  setStatus('✓ Guardado', 'ok');
  setTimeout(() => window.settings.close(), 500);
});

document.getElementById('cancel').addEventListener('click', () => window.settings.close());

// El enlace abre el navegador por defecto (no dentro de la app).
document.getElementById('link').addEventListener('click', (e) => {
  e.preventDefault();
  window.settings.openExternal && window.settings.openExternal('https://platform.openai.com/api-keys');
});
