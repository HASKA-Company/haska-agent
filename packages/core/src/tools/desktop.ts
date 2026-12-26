import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { toFsSafePath, validatePathAccess } from '../security/path-guard.js';
import type { RegisteredTool } from './filesystem.js';

function hasBinary(cmd: string): boolean {
  try {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    execFileSync(checker, [cmd], { stdio: 'ignore', timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

export interface DesktopCapabilities {
  platform: NodeJS.Platform;
  canScreenshot: boolean;
  canInputControl: boolean;
  screenshotTool: string | null;
  inputTool: string | null;
}

export function detectDesktopCapabilities(): DesktopCapabilities {
  if (process.platform === 'darwin') {
    return {
      platform: 'darwin',
      canScreenshot: hasBinary('screencapture'),
      canInputControl: hasBinary('osascript'),
      screenshotTool: hasBinary('screencapture') ? 'screencapture' : null,
      inputTool: hasBinary('osascript') ? 'osascript' : null,
    };
  }
  if (process.platform === 'win32') {
    const ps = hasBinary('powershell.exe');
    return {
      platform: 'win32',
      canScreenshot: ps,
      canInputControl: ps,
      screenshotTool: ps ? 'powershell-dotnet' : null,
      inputTool: ps ? 'powershell-win32' : null,
    };
  }
  const hasDisplay = Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  const screenshotTool = hasDisplay
    ? hasBinary('grim') && process.env.WAYLAND_DISPLAY
      ? 'grim'
      : hasBinary('import')
        ? 'import'
        : hasBinary('scrot')
          ? 'scrot'
          : hasBinary('maim')
            ? 'maim'
            : null
    : null;
  const inputTool = hasDisplay && hasBinary('xdotool') ? 'xdotool' : null;
  return {
    platform: process.platform,
    canScreenshot: screenshotTool !== null,
    canInputControl: inputTool !== null,
    screenshotTool,
    inputTool,
  };
}

export function createDesktopTools(): RegisteredTool[] {
  return [
    {
      definition: {
        name: 'desktop_screenshot',
        description:
          'Capture a screenshot of the current desktop screen (requires Full Access mode and an active graphical session).',
        riskCategory: 'desktop',
        inputSchema: {
          type: 'object',
          properties: {
            output_path: { type: 'string', description: 'Destination PNG path.' },
          },
          required: ['output_path'],
          additionalProperties: false,
        },
      },
      async execute(args, ctx) {
        const caps = detectDesktopCapabilities();
        if (!caps.canScreenshot || !caps.screenshotTool) {
          throw new Error(
            'Desktop screenshot is unavailable in this environment (headless session or missing grim/import/scrot/screencapture).',
          );
        }
        const check = validatePathAccess(
          String(args.output_path ?? 'desktop-screenshot.png'),
          ctx.workspaceRoot,
          ctx.permissionMode,
          'write',
        );
        if (!check.allowed) throw new Error(check.reason ?? 'Path denied.');
        const fsTarget = toFsSafePath(check.resolvedPath);
        fs.mkdirSync(path.dirname(fsTarget), { recursive: true });

        if (caps.screenshotTool === 'screencapture') {
          execFileSync('screencapture', ['-x', check.resolvedPath], { timeout: 10_000 });
        } else if (caps.screenshotTool === 'grim') {
          execFileSync('grim', [check.resolvedPath], { timeout: 10_000 });
        } else if (caps.screenshotTool === 'import') {
          execFileSync('import', ['-window', 'root', check.resolvedPath], { timeout: 10_000 });
        } else if (caps.screenshotTool === 'scrot') {
          execFileSync('scrot', [check.resolvedPath], { timeout: 10_000 });
        } else if (caps.screenshotTool === 'maim') {
          execFileSync('maim', [check.resolvedPath], { timeout: 10_000 });
        } else if (caps.screenshotTool === 'powershell-dotnet') {
          const script = [
            'Add-Type -AssemblyName System.Windows.Forms,System.Drawing',
            'Add-Type -MemberDefinition "[DllImport(\\"user32.dll\\")] public static extern bool SetProcessDPIAware();" -Name WinDpi -Namespace Haska',
            '[Haska.WinDpi]::SetProcessDPIAware() | Out-Null',
            '$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds',
            '$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height',
            '$g = [System.Drawing.Graphics]::FromImage($bmp)',
            '$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)',
            '$bmp.Save($env:HASKA_SHOT_PATH, [System.Drawing.Imaging.ImageFormat]::Png)',
            '$g.Dispose(); $bmp.Dispose()',
          ].join('; ');
          execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
            timeout: 12_000,
            env: { ...process.env, HASKA_SHOT_PATH: check.resolvedPath },
          });
        }

        const size = fs.existsSync(fsTarget) ? fs.statSync(fsTarget).size : 0;
        return `Captured desktop screenshot (${Math.round(size / 1024)} KB) via ${caps.screenshotTool} to ${check.resolvedPath}`;
      },
    },

    {
      definition: {
        name: 'desktop_windows',
        description: 'List visible desktop application windows (requires Full Access mode).',
        riskCategory: 'desktop',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },
      async execute() {
        const caps = detectDesktopCapabilities();
        if (process.platform === 'linux' && caps.inputTool === 'xdotool') {
          const ids = execFileSync('xdotool', ['search', '--onlyvisible', '--name', '.*'], {
            encoding: 'utf8',
            timeout: 5000,
          })
            .trim()
            .split('\n')
            .filter(Boolean)
            .slice(0, 40);
          const names: string[] = [];
          for (const id of ids) {
            try {
              const title = execFileSync('xdotool', ['getwindowname', id], { encoding: 'utf8', timeout: 1000 }).trim();
              if (title) names.push(`${id}: ${title}`);
            } catch {
              // Ignore ephemeral windows.
            }
          }
          return names.length > 0 ? names.join('\n') : 'No visible desktop windows found.';
        }
        if (process.platform === 'darwin' && caps.inputTool === 'osascript') {
          const out = execFileSync(
            'osascript',
            ['-e', 'tell application "System Events" to get name of every application process whose visible is true'],
            { encoding: 'utf8', timeout: 5000 },
          );
          return out.trim();
        }
        if (process.platform === 'win32' && caps.inputTool) {
          const out = execFileSync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object -First 40 Id,ProcessName,MainWindowTitle | Format-Table -AutoSize',
            ],
            { encoding: 'utf8', timeout: 8000 },
          );
          return out.trim() || 'No visible desktop windows found.';
        }
        throw new Error('Desktop window listing is not available in this environment.');
      },
    },

    {
      definition: {
        name: 'desktop_action',
        description:
          'Perform a desktop GUI action (click x/y, move x/y, type text, press key/hotkey). Strictly requires Full Access mode and explicit user confirmation.',
        riskCategory: 'desktop',
        inputSchema: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['click', 'move', 'type', 'key'] },
            x: { type: 'integer', description: 'Screen X coordinate for click/move.' },
            y: { type: 'integer', description: 'Screen Y coordinate for click/move.' },
            text: { type: 'string', description: 'Text to type or key combination (e.g., "ctrl+s", "Return").' },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
      async execute(args) {
        const caps = detectDesktopCapabilities();
        if (!caps.canInputControl || !caps.inputTool) {
          throw new Error(
            'Desktop input control is unavailable (headless session or missing xdotool/osascript/PowerShell).',
          );
        }
        const action = String(args.action ?? '');
        const x = Math.round(Number(args.x ?? 0));
        const y = Math.round(Number(args.y ?? 0));
        const text = String(args.text ?? '');

        if (caps.inputTool === 'xdotool') {
          if (action === 'move') {
            execFileSync('xdotool', ['mousemove', '--sync', String(x), String(y)], { timeout: 5000 });
            return `Moved mouse to (${x}, ${y})`;
          }
          if (action === 'click') {
            execFileSync('xdotool', ['mousemove', '--sync', String(x), String(y), 'click', '1'], { timeout: 5000 });
            return `Clicked desktop at (${x}, ${y})`;
          }
          if (action === 'type') {
            execFileSync('xdotool', ['type', '--clearmodifiers', '--delay', '12', '--', text], { timeout: 10_000 });
            return `Typed ${text.length} characters to focused desktop window.`;
          }
          if (action === 'key') {
            execFileSync('xdotool', ['key', '--clearmodifiers', text], { timeout: 5000 });
            return `Sent desktop key sequence: ${text}`;
          }
        }

        if (caps.inputTool === 'osascript') {
          if (action === 'type') {
            const escaped = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
            execFileSync('osascript', ['-e', `tell application "System Events" to keystroke "${escaped}"`], {
              timeout: 5000,
            });
            return `Typed ${text.length} characters via macOS System Events.`;
          }
          throw new Error(`Action "${action}" on macOS requires Accessibility coordinate permissions helper.`);
        }

        if (caps.inputTool === 'powershell-win32') {
          if (action === 'move' || action === 'click') {
            const win32Script = [
              'Add-Type -MemberDefinition \'[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y); [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, UIntPtr dwExtraInfo);\' -Name WinMouse -Namespace Haska',
              `[Haska.WinMouse]::SetCursorPos(${x}, ${y}) | Out-Null`,
              action === 'click'
                ? '[Haska.WinMouse]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 35; [Haska.WinMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)'
                : '',
            ]
              .filter(Boolean)
              .join('; ');
            execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', win32Script], { timeout: 8000 });
            return action === 'click'
              ? `Clicked Windows desktop at (${x}, ${y}) via Win32.`
              : `Moved Windows pointer to (${x}, ${y}) via Win32.`;
          }
          if (action === 'type' || action === 'key') {
            // Read text strictly via stdin to prevent PowerShell quoting/injection issues.
            const keyScript = [
              'Add-Type -AssemblyName System.Windows.Forms',
              '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
              '$payload = [Console]::In.ReadToEnd()',
              '[System.Windows.Forms.SendKeys]::SendWait($payload)',
            ].join('; ');
            execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', keyScript], {
              input: text,
              stdio: ['pipe', 'ignore', 'ignore'],
              timeout: 8000,
            });
            return `Sent desktop input (${text.length} chars) via Windows SendKeys.`;
          }
        }

        throw new Error(`Unsupported desktop action: ${action}`);
      },
    },
  ];
}
