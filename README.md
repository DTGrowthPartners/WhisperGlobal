# Whisper Global 🎙️

Micrófono flotante con estilo **liquid glass** para Windows 11 y macOS. Funciona como el teclado en
pantalla, pero en vez de teclas tiene un micrófono: haces clic en cualquier campo de texto
(de cualquier app), hablas, y el texto transcrito por **Whisper de OpenAI** aparece ahí mismo.

## Cómo se usa

1. `npm start` — aparece la píldora flotante (abajo-centro de la pantalla).
2. Haz clic en el campo donde quieres escribir (Notepad, Chrome, Word, WhatsApp Web…).
3. Pulsa el botón de micrófono **o** el atajo global `Ctrl + Shift + Space`.
4. Habla. Vuelve a pulsar para detener.
5. El audio se transcribe y el texto se **pega automáticamente** en el campo enfocado.

> El widget está diseñado para **no robar el foco**: aunque hagas clic en él, tu campo de
> destino sigue activo, por eso el texto se inserta en el lugar correcto.

- **Arrastrar:** usa los puntitos de la izquierda (grip).
- **Cerrar:** la X de la derecha.

## Configuración (`.env`)

```ini
openai_apikey=sk-...        # tu clave de OpenAI (obligatoria)
whisper_model=whisper-1     # opcional: whisper-1 | gpt-4o-mini-transcribe | gpt-4o-transcribe
whisper_language=es         # opcional: fuerza el idioma (vacío = autodetección)
```

## Cómo funciona por dentro

- **Electron** con ventana sin marco, transparente, siempre encima y `focusable:false`.
- **Cristal nativo:** `backgroundMaterial: 'acrylic'` en Windows 11 y `vibrancy` en macOS,
  con capas CSS de brillo y un filtro SVG de distorsión para el efecto líquido.
- Graba audio con `MediaRecorder` (webm/opus) → lo envía al proceso principal.
- El proceso principal llama a la **API de transcripción de OpenAI** y luego inyecta el texto
  con eventos de teclado del sistema: `SendInput` en Windows y AppleScript/System Events en macOS.

## Generar instaladores

```bash
npm install
npm run dist:win    # Windows  -> dist/Whisper Global Setup x.x.x.exe
npm run dist:mac    # macOS    -> dist/Whisper Global-x.x.x-[arch].dmg  (solo en macOS)
npm run dist:mac:universal  # macOS Intel + Apple Silicon -> dist/Whisper Global-x.x.x-universal.dmg
```

> Cada sistema solo compila su propio instalador: el `.exe` se genera en Windows y el `.dmg` en macOS.
> Iconos opcionales: pon `build/icon.ico` (Win) y `build/icon.icns` (Mac); si no, usa el icono por defecto.

### La API key en la versión instalada
Por seguridad la key **no se incrusta** en el instalador. Al abrir la app por primera vez (sin key)
se abre sola la ventana de **Ajustes (⚙)**: pega tu API key, pulsa **Probar key** para verificarla,
elige modelo/idioma y **Guardar**. Se almacena solo en ese equipo, en:
- **Windows:** `%APPDATA%\Whisper Global\config.json`
- **macOS:** `~/Library/Application Support/Whisper Global/config.json`

En desarrollo (`npm start`) también sirve un `.env` con `openai_apikey=...` como respaldo.

## macOS

📄 **Guía completa paso a paso: [MACOS.md](MACOS.md)** (clonar, ejecutar, permisos y compilar el `.dmg` desde una Mac).

El mismo proyecto corre en Mac con `npm start`. Diferencias que ya están contempladas en el código:
- **Inyección de texto:** usa AppleScript/System Events en vez de SendInput.
- **App activa:** usa System Events para detectar la app donde se escribirá.
- **Cristal:** usa `vibrancy` nativo (desenfoque real) en vez del estilo CSS de Windows.
- **Sin robar foco:** la app se registra como *accessory* (`app.dock.hide()` + `LSUIElement`).

Permisos que macOS pedirá la primera vez (hay que concederlos en **Ajustes → Privacidad y seguridad**):
1. **Micrófono** — para grabar.
2. **Accesibilidad** — imprescindible para que pueda "escribir" (pegar) en otras apps.

## Requisitos

- Windows 11 o macOS 11+.
- Node.js 18+ (probado con 24).
- Micrófono y conexión a internet.

## Problemas comunes

- **La ventana no abre / error `Cannot read properties of undefined (reading 'whenReady')`:**
  tu terminal tiene la variable `ELECTRON_RUN_AS_NODE` activa. Ciérrala con
  `Remove-Item Env:\ELECTRON_RUN_AS_NODE` (PowerShell) y vuelve a ejecutar `npm start`.
- **El texto se pega en el sitio equivocado:** asegúrate de hacer clic en el campo de destino
  *antes* de grabar, y de no haber hecho clic en otra ventana después.
- **No graba:** acepta el permiso de micrófono de Windows la primera vez.

## Seguridad

- La API key vive solo en `.env`, que está en `.gitignore`. **No la subas a git.**
- Si la clave se expuso en algún lado, rótala en https://platform.openai.com/api-keys
