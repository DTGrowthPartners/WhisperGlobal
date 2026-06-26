'use strict';

const pill = document.getElementById('drag');
const micBtn = document.getElementById('mic');
const label = document.getElementById('label');
const sub = document.getElementById('sub');
const closeBtn = document.getElementById('close');
const cancelBtn = document.getElementById('cancel');
const collapseBtn = document.getElementById('collapse');
const expandBtn = document.getElementById('expand');
const gearBtn = document.getElementById('gear');
const targetIcon = document.getElementById('targetIcon');

let mediaRecorder = null;
let chunks = [];
let stream = null;
let streamPromise = null;
let recording = false;
let busy = false;
let cancelled = false;
let stopping = false;

// Cola de audio: ms extra que se sigue grabando tras pulsar "parar",
// para no cortar la ultima palabra (el pipeline de captura va con retraso).
const TAIL_MS = 450;

// App de destino (a donde se escribira el texto).
let targetName = '';
const NAME_MAP = {
  chrome: 'Chrome', brave: 'Brave', msedge: 'Edge', firefox: 'Firefox', opera: 'Opera',
  Code: 'VS Code', devenv: 'Visual Studio', cursor: 'Cursor',
  WindowsTerminal: 'Terminal', powershell: 'PowerShell', pwsh: 'PowerShell', cmd: 'CMD',
  explorer: 'Explorador', notepad: 'Bloc de notas', winword: 'Word', excel: 'Excel',
  Notion: 'Notion', slack: 'Slack', Discord: 'Discord', WhatsApp: 'WhatsApp',
  Telegram: 'Telegram', olk: 'Outlook', Spotify: 'Spotify'
};
function prettyName(n) {
  if (!n) return '';
  return NAME_MAP[n] || (n.charAt(0).toUpperCase() + n.slice(1));
}
function targetSub() {
  return targetName ? `→ ${targetName}` : 'Pulsa y habla';
}

// subText: undefined -> muestra la app destino; null -> no cambia; string -> ese texto.
function setState(state, mainText, subText) {
  pill.classList.remove('recording', 'busy', 'error');
  if (state) pill.classList.add(state);
  if (mainText != null) label.textContent = mainText;
  if (subText === undefined) sub.textContent = targetSub();
  else if (subText !== null) sub.textContent = subText;
}

window.api.onForeground((info) => {
  targetName = prettyName(info && info.name);
  if (info && info.icon) {
    targetIcon.src = 'data:image/png;base64,' + info.icon;
    targetIcon.hidden = false;
  } else {
    targetIcon.hidden = true;
  }
  if (!recording && !busy) sub.textContent = targetSub();
});

async function ensureStream() {
  if (stream) return stream;
  if (streamPromise) return streamPromise;

  streamPromise = (async () => {
    const access = await window.api.ensureMicrophoneAccess();
    if (!access.ok) {
      const err = new Error(
        access.status === 'denied'
          ? 'Activa el micrófono en Privacidad y seguridad.'
          : 'macOS no permite usar el micrófono.'
      );
      err.name = 'MicrophonePermissionError';
      throw err;
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true }
    });
    return stream;
  })();

  try {
    return await streamPromise;
  } finally {
    streamPromise = null;
  }
}

async function startRecording() {
  if (recording || busy || stopping) return;
  try {
    const s = await ensureStream();
    chunks = [];
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    mediaRecorder = new MediaRecorder(s, { mimeType: mime });
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    mediaRecorder.onstop = onRecordingStop;
    mediaRecorder.start(200); // trozos continuos: no se pierde la cola
    recording = true;
    setState('recording', 'Grabando…');
  } catch (err) {
    setState('error', 'Sin micrófono', String(err.message || err));
    setTimeout(() => setState(null, 'Listo'), 3000);
  }
}

function stopRecording() {
  if (!recording || !mediaRecorder || stopping) return;
  recording = false;
  stopping = true;
  // Espera la cola del audio antes de cerrar, para no cortar la ultima palabra.
  setTimeout(() => {
    try {
      if (mediaRecorder.state !== 'inactive') mediaRecorder.requestData();
      mediaRecorder.stop();
    } catch { /* noop */ }
  }, TAIL_MS);
}

// Detiene la grabacion SIN transcribir ni insertar nada (sin esperar la cola).
function cancelRecording() {
  if (!recording || !mediaRecorder) return;
  cancelled = true;
  recording = false;
  stopping = true;
  try { mediaRecorder.stop(); } catch { /* noop */ }
}

async function onRecordingStop() {
  stopping = false;
  if (cancelled) {
    cancelled = false;
    chunks = [];
    setState(null, 'Listo');
    return;
  }
  const blob = new Blob(chunks, { type: 'audio/webm' });
  chunks = [];
  if (blob.size < 1200) {
    setState(null, 'Listo', 'No se detectó audio');
    return;
  }
  busy = true;
  setState('busy', 'Transcribiendo…');
  try {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const res = await window.api.transcribeAndInject(buf);
    if (res.ok) {
      const preview = res.text ? res.text.slice(0, 48) : '';
      setState(null, '✓ Insertado', preview || 'Sin texto');
    } else {
      setState('error', 'Error', res.error || 'Falló la transcripción');
    }
  } catch (err) {
    setState('error', 'Error', String(err.message || err));
  } finally {
    busy = false;
    setTimeout(() => {
      if (!recording && !busy) setState(null, 'Listo');
    }, 3200);
  }
}

function toggle() {
  if (recording) stopRecording();
  else startRecording();
}

window.api.onToggleRecord(toggle);

// ---- Acordeon: recoger / expandir ----
let collapsed = false;
function setCollapsed(v) {
  collapsed = v;
  document.body.classList.toggle('collapsed', v);
  window.api.setCollapsed(v);
}

// El microfono SIEMPRE graba/detiene, este recogido o expandido.
function micClick() {
  toggle();
}

collapseBtn.addEventListener('click', () => setCollapsed(true));
expandBtn.addEventListener('click', () => setCollapsed(false));
gearBtn.addEventListener('click', () => window.api.openSettings());
cancelBtn.addEventListener('click', cancelRecording);
closeBtn.addEventListener('click', () => window.api.quit());

// ---- Arrastre + clic unificados (umbral para distinguir uno de otro) ----
// pointer capture: funciona aunque la ventana no tenga foco.
let drag = null;
const DRAG_THRESHOLD = 5;

pill.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  // botones puros: dejar que disparen su propio click
  if (e.target.closest('.close, .cancel, .collapse, .expand, .gear')) return;
  e.preventDefault();
  pill.setPointerCapture(e.pointerId);
  drag = {
    sx: e.screenX, sy: e.screenY,
    wx: 0, wy: 0, ready: false, moved: false,
    onMic: !!e.target.closest('.mic')
  };
  window.api.dragStart().then(([wx, wy]) => {
    if (drag) { drag.wx = wx; drag.wy = wy; drag.ready = true; }
  });
});

pill.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.screenX - drag.sx;
  const dy = e.screenY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
  drag.moved = true;
  if (drag.ready) window.api.setPosition(drag.wx + dx, drag.wy + dy);
});

function endDrag(e) {
  if (!drag) return;
  const wasMove = drag.moved;
  const onMic = drag.onMic;
  drag = null;
  try { pill.releasePointerCapture(e.pointerId); } catch {}
  if (!wasMove && onMic) micClick(); // fue un clic, no un arrastre
}
pill.addEventListener('pointerup', endDrag);
pill.addEventListener('pointercancel', () => { drag = null; });
