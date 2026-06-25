'use strict';

// Configuracion persistente del usuario (API key, modelo, idioma).
// Se guarda en la carpeta de datos del usuario, NO en el binario:
//   Windows: %APPDATA%\Whisper Global\config.json
//   macOS:   ~/Library/Application Support/Whisper Global/config.json
// Si no hay key guardada, cae al .env (modo desarrollo).

const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULTS = { apiKey: '', model: 'gpt-4o-transcribe', language: 'es' };

let cache = null;

function file() {
  return path.join(app.getPath('userData'), 'config.json');
}

function load() {
  if (cache) return cache;
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch { /* no existe aun */ }
  cache = { ...DEFAULTS, ...data };

  // Fallback a .env para desarrollo / migracion.
  if (!cache.apiKey) {
    cache.apiKey = process.env.openai_apikey || process.env.OPENAI_API_KEY || '';
  }
  return cache;
}

function save(partial) {
  const next = { ...load(), ...partial };
  cache = next;
  const out = { apiKey: next.apiKey, model: next.model, language: next.language };
  fs.writeFileSync(file(), JSON.stringify(out, null, 2), 'utf8');
  return cache;
}

module.exports = { load, save, file };
