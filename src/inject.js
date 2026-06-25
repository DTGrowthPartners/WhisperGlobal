'use strict';

// Inserta texto en el campo enfocado de cualquier app ESCRIBIENDOLO como
// pulsaciones de teclado reales (no "pegar"). Asi funciona también en
// terminales (Windows Terminal, PowerShell, cmd) y respeta acentos/emojis
// sin tocar el portapapeles del usuario.
//   - Windows: SendInput con KEYEVENTF_UNICODE (via PowerShell + Add-Type)
//   - macOS:   AppleScript "keystroke" (requiere permiso de Accesibilidad)
//   - Linux:   xdotool type
//
// Nota: en Windows, ningun programa SIN privilegios de administrador puede
// enviar teclas a una ventana que SI corre como administrador (aislamiento
// UIPI). Si tu terminal esta elevada, ejecuta también Whisper Global como admin.

const { spawn } = require('child_process');

// Script PowerShell que lee el texto por stdin (UTF-8) y lo teclea con SendInput.
const PS_TYPER = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Collections.Generic;
public static class WGInput {
  [StructLayout(LayoutKind.Sequential)]
  struct INPUT { public uint type; public InputUnion U; }
  [StructLayout(LayoutKind.Explicit)]
  struct InputUnion {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
    [FieldOffset(0)] public HARDWAREINPUT hi;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)]
  struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)]
  struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }
  [DllImport("user32.dll", SetLastError = true)]
  static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  const uint INPUT_KEYBOARD = 1;
  const uint KEYEVENTF_KEYUP = 0x0002;
  const uint KEYEVENTF_UNICODE = 0x0004;
  public static uint Type(string s) {
    var list = new List<INPUT>();
    foreach (char c in s) {
      INPUT d = new INPUT(); d.type = INPUT_KEYBOARD;
      d.U.ki = new KEYBDINPUT { wVk = 0, wScan = c, dwFlags = KEYEVENTF_UNICODE, time = 0, dwExtraInfo = IntPtr.Zero };
      INPUT u = new INPUT(); u.type = INPUT_KEYBOARD;
      u.U.ki = new KEYBDINPUT { wVk = 0, wScan = c, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, time = 0, dwExtraInfo = IntPtr.Zero };
      list.Add(d); list.Add(u);
    }
    if (list.Count == 0) return 0;
    INPUT[] arr = list.ToArray();
    uint sent = SendInput((uint)arr.Length, arr, Marshal.SizeOf(typeof(INPUT)));
    if (sent == 0) throw new Exception("SendInput error " + Marshal.GetLastWin32Error());
    return sent;
  }
}
"@
$text = [Console]::In.ReadToEnd()
Start-Sleep -Milliseconds 50
[void][WGInput]::Type($text)
`;

function typeWindows(text) {
  return new Promise((resolve, reject) => {
    // -EncodedCommand evita problemas de comillas con el script C#.
    const b64 = Buffer.from(PS_TYPER, 'utf16le').toString('base64');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', b64],
      { windowsHide: true }
    );
    child.on('error', reject);
    child.on('exit', () => resolve());
    child.stdin.write(Buffer.from(text, 'utf8'));
    child.stdin.end();
  });
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args);
    child.on('error', reject);
    child.on('exit', () => resolve());
  });
}

/**
 * @param {string} text
 */
async function injectText(text) {
  if (process.platform === 'win32') {
    return typeWindows(text);
  }
  if (process.platform === 'darwin') {
    // El texto va como argumento (argv) para evitar escapados en el script.
    return run('osascript', [
      '-e', 'on run argv',
      '-e', 'tell application "System Events" to keystroke (item 1 of argv)',
      '-e', 'end run',
      '--', text
    ]);
  }
  // Linux (X11)
  return run('xdotool', ['type', '--clearmodifiers', '--', text]);
}

module.exports = { injectText };
