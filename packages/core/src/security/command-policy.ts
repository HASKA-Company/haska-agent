export type CommandRiskLevel =
  | 'read'
  | 'write'
  | 'network'
  | 'destructive'
  | 'privilege_escalation';

export interface CommandClassification {
  risk: CommandRiskLevel;
  reason: string;
  blockedByDefault: boolean;
  requiresConfirmation: boolean;
}

const PRIVILEGE_ESCALATION_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /(?:^|[;&|]\s*|\$\(\s*)sudo(?:\s|$)/i, label: 'sudo privilege escalation' },
  { re: /(?:^|[;&|]\s*)su(?:\s+-|\s+root|\s*$)/i, label: 'su user switch' },
  { re: /(?:^|[;&|]\s*)doas(?:\s|$)/i, label: 'doas privilege escalation' },
  { re: /(?:^|[;&|]\s*)pkexec(?:\s|$)/i, label: 'pkexec privilege escalation' },
  { re: /(?:^|[;&|]\s*)gsudo(?:\s|$)/i, label: 'gsudo privilege escalation' },
  { re: /(?:^|[;&|]\s*)runas(?:\s|$)/i, label: 'Windows runas privilege escalation' },
  { re: /-Verb\s+RunAs\b/i, label: 'PowerShell RunAs elevation' },
  { re: /\b(?:Set|Add)-MpPreference\b/i, label: 'Windows Defender security policy modification' },
  { re: /\bDisableRealtimeMonitoring\b|\bDisableAntiSpyware\b/i, label: 'Windows Defender tampering' },
  { re: /\bnetsh\s+advfirewall\b[^\n]*\bstate\s+off\b/i, label: 'Windows Firewall disable attempt' },
  { re: /\bEnableLUA\b/i, label: 'Windows UAC registry tampering' },
  { re: /\bnet\s+localgroup\s+administrators\b/i, label: 'Windows Administrators group modification' },
];

const DESTRUCTIVE_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\brm\s+-[a-zA-Z]*[rf][a-zA-Z]*\s+(?:\/|~|\$HOME|\.\.)(?:\s|$|\/)/, label: 'recursive deletion of root/home/parent path' },
  { re: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f|\brm\s+-[a-zA-Z]*f[a-zA-Z]*r/, label: 'recursive force deletion (rm -rf)' },
  { re: /\bmkfs(?:\.[a-z0-9]+)?\b/i, label: 'filesystem formatting (mkfs)' },
  { re: /\bdd\s+.*\bof=\/dev\//i, label: 'raw device write (dd)' },
  { re: /\b(?:shutdown|reboot|poweroff|halt|Stop-Computer|Restart-Computer|init\s+0|init\s+6)\b/i, label: 'system power state change' },
  { re: /:\(\)\s*\{\s*:\|:&\s*\}\s*;/, label: 'fork bomb' },
  { re: /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|]*\|\s*(?:sh|bash|zsh|dash|python|node|pwsh|powershell|iex|Invoke-Expression)\b/i, label: 'piped remote script execution' },
  { re: /\bgit\s+push\s+[^\n]*(?:--force|-f\b|--force-with-lease)/i, label: 'force git push' },
  { re: /\bgit\s+reset\s+--hard\b/i, label: 'hard git reset' },
  { re: /\bgit\s+clean\s+-[a-zA-Z]*f/i, label: 'forced git clean' },
  { re: /\b(?:DROP\s+DATABASE|DROP\s+TABLE|TRUNCATE\s+TABLE)\b/i, label: 'destructive SQL command' },
  { re: /\bRemove-Item\b[^\n]*-Recurse[^\n]*-Force|\bRemove-Item\b[^\n]*-Force[^\n]*-Recurse/i, label: 'PowerShell recursive force deletion' },
  { re: /\b(?:rmdir|rd)\s+[^\n]*\/s\b/i, label: 'Windows recursive directory removal' },
  { re: /\bdel\s+[^\n]*\/[fsq]/i, label: 'Windows forced file deletion' },
  { re: /\b(?:format\s+[a-z]:|diskpart\b|bcdedit\b|Clear-Disk\b|Format-Volume\b|reg\s+delete\b|cipher\s+\/w)/i, label: 'destructive Windows system/disk/registry operation' },
  { re: /\bchmod\s+-R\s+777\s+\//i, label: 'recursive world-writable permissions on root' },
  { re: /~\/\.(?:claude|codex|openclaw|gemini|ssh|gnupg)\b/i, label: 'access to protected credential/agent directory' },
];

const NETWORK_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\b(?:curl|wget|http|xh|aria2c|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|Start-BitsTransfer)\b/i, label: 'outbound HTTP client' },
  { re: /\b(?:ssh|scp|sftp|rsync|nc|ncat|netcat|telnet|ftp)\b/i, label: 'remote network session' },
  { re: /\bgit\s+(?:push|fetch|pull|clone)\b/i, label: 'remote git network operation' },
  { re: /\b(?:npm|pnpm|yarn)\s+(?:publish|login)\b/i, label: 'package registry publish/auth' },
];

const READ_ONLY_PREFIXES = [
  'ls',
  'dir',
  'pwd',
  'cat',
  'type',
  'head',
  'tail',
  'wc',
  'stat',
  'file',
  'which',
  'where',
  'echo',
  'printf',
  'write-output',
  'date',
  'uname',
  'whoami',
  'hostname',
  'id',
  'env',
  'printenv',
  'grep',
  'rg',
  'ag',
  'tree',
  'du',
  'df',
  'ps',
  'get-childitem',
  'get-content',
  'get-location',
  'get-process',
  'get-date',
  'get-item',
  'test-path',
  'select-string',
  'git status',
  'git log',
  'git diff',
  'git branch',
  'git show',
  'git rev-parse',
  'node --version',
  'node -v',
  'npm --version',
  'pnpm --version',
  'python3 --version',
  'python --version',
  'rustc --version',
];

const SHELL_WRITE_OPERATORS = /(?:^|[^0-9])>>?(?!&)|\b(?:tee|Out-File|Set-Content|Add-Content|Remove-Item|Move-Item|Copy-Item|New-Item)\b|\bsed\s+-i\b|\brm\b|\bmv\b|\bcp\b|\bmkdir\b|\btouch\b|\bchmod\b|\bchown\b|\bln\b|\bkill\b|\bpkill\b|\bStop-Process\b/i;

export function classifyCommand(command: string): CommandClassification {
  const trimmed = command.trim();
  if (!trimmed) {
    return {
      risk: 'read',
      reason: 'Empty command',
      blockedByDefault: true,
      requiresConfirmation: true,
    };
  }

  for (const { re, label } of PRIVILEGE_ESCALATION_PATTERNS) {
    if (re.test(trimmed)) {
      return {
        risk: 'privilege_escalation',
        reason: `Blocked automatic privilege escalation or security-control modification: ${label}. HASKA Agent runs strictly within your current OS user privileges and never disables Windows Defender, UAC, or OS protections.`,
        blockedByDefault: true,
        requiresConfirmation: true,
      };
    }
  }

  for (const { re, label } of DESTRUCTIVE_PATTERNS) {
    if (re.test(trimmed)) {
      return {
        risk: 'destructive',
        reason: `Destructive or irreversible operation detected: ${label}.`,
        blockedByDefault: false,
        requiresConfirmation: true,
      };
    }
  }

  for (const { re, label } of NETWORK_PATTERNS) {
    if (re.test(trimmed)) {
      return {
        risk: 'network',
        reason: `Network-interacting command detected: ${label}.`,
        blockedByDefault: false,
        requiresConfirmation: true,
      };
    }
  }

  // Check if command is strictly a simple read-only inspection without chaining mutations or redirects.
  const hasChaining = /[;&]|`|\$\(/.test(trimmed);
  if (!hasChaining && !SHELL_WRITE_OPERATORS.test(trimmed)) {
    const normalized = trimmed.replace(/\s+/g, ' ').toLowerCase();
    const isReadPrefix = READ_ONLY_PREFIXES.some(
      (prefix) => normalized === prefix || normalized.startsWith(`${prefix} `),
    );
    if (isReadPrefix) {
      return {
        risk: 'read',
        reason: 'Read-only inspection command.',
        blockedByDefault: false,
        requiresConfirmation: false,
      };
    }
  }

  return {
    risk: 'write',
    reason: 'Command may modify files, state, or execute local code.',
    blockedByDefault: false,
    requiresConfirmation: true,
  };
}
