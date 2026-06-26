'use strict';

// Detecta la ventana en primer plano (a donde se escribira el texto) y emite
// { name, title, icon } cada vez que cambia. En Windows usa un PowerShell
// persistente; en macOS usa JXA/System Events, que comparte el permiso de
// Accesibilidad necesario para inyectar texto en otras apps.

const { spawn } = require('child_process');

const PS_WATCHER = `
$ErrorActionPreference = 'SilentlyContinue'
$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class FGW {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int procId);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
$lastKey = ""
$lastId = -1
$lastIcon = ""
while ($true) {
  $h = [FGW]::GetForegroundWindow()
  if ($h -ne [IntPtr]::Zero) {
    $procId = 0
    [void][FGW]::GetWindowThreadProcessId($h, [ref]$procId)
    $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($p) {
      $sb = New-Object System.Text.StringBuilder 512
      [void][FGW]::GetWindowText($h, $sb, 512)
      $title = $sb.ToString()
      $key = "$($p.Id)|$title"
      if ($key -ne $lastKey) {
        $lastKey = $key
        if ($p.Id -ne $lastId) {
          $lastId = $p.Id
          $lastIcon = ""
          try {
            $path = $p.Path
            if ($path) {
              $ic = [System.Drawing.Icon]::ExtractAssociatedIcon($path)
              if ($ic) {
                $bmp = $ic.ToBitmap()
                $ms = New-Object System.IO.MemoryStream
                $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
                $lastIcon = [Convert]::ToBase64String($ms.ToArray())
                $ms.Dispose(); $bmp.Dispose(); $ic.Dispose()
              }
            }
          } catch {}
        }
        $o = [ordered]@{ name = $p.ProcessName; title = $title; icon = $lastIcon }
        Write-Output ($o | ConvertTo-Json -Compress)
        [Console]::Out.Flush()
      }
    }
  }
  Start-Sleep -Milliseconds 500
}
`;

const JXA_WATCHER = `
const systemEvents = Application('System Events');
let lastKey = '';

function sleep(seconds) {
  delay(seconds);
}

function firstFrontmostProcess() {
  const matches = systemEvents.applicationProcesses.whose({ frontmost: true })();
  return matches.length ? matches[0] : null;
}

while (true) {
  try {
    const proc = firstFrontmostProcess();
    if (proc) {
      const name = String(proc.name());
      let title = '';
      try {
        const windows = proc.windows();
        if (windows.length) title = String(windows[0].name());
      } catch (_) {}

      const key = name + '|' + title;
      if (key !== lastKey) {
        lastKey = key;
        console.log(JSON.stringify({ name, title, icon: '' }));
      }
    }
  } catch (_) {}
  sleep(0.5);
}
`;

function forwardJsonLines(child, getWin) {
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const info = JSON.parse(line);
        const win = getWin();
        if (win && !win.isDestroyed()) win.webContents.send('foreground', info);
      } catch { /* linea parcial o no-JSON */ }
    }
  });
  child.on('error', () => {});
}

/**
 * @param {() => (import('electron').BrowserWindow | null)} getWin
 * @returns {import('child_process').ChildProcess | null}
 */
function startForegroundWatcher(getWin) {
  if (process.platform === 'darwin') {
    const child = spawn('osascript', ['-l', 'JavaScript', '-e', JXA_WATCHER]);
    forwardJsonLines(child, getWin);
    return child;
  }

  if (process.platform !== 'win32') return null; // TODO: Linux

  const b64 = Buffer.from(PS_WATCHER, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', b64],
    { windowsHide: true }
  );

  forwardJsonLines(child, getWin);
  return child;
}

module.exports = { startForegroundWatcher };
