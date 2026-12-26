# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `0.1.x` (current) | Yes |

## Security Architecture Summary

HASKA Agent is engineered with defense-in-depth and least-privilege defaults:

- **Direct-to-Provider Connections**: Prompts, files, tool outputs, and API keys are sent directly from your machine to the API provider or local model server you configure. HASKA servers are not in the data path.
- **Permission Boundaries**: Five explicit modes (`read_only`, `plan`, `workspace`, `auto_approve`, `full_access`), defaulting to workspace-confined execution (`workspace`) with explicit confirmation for destructive or sensitive actions.
- **No Automatic Privilege Escalation**: Commands invoking `sudo`, `su`, `doas`, `pkexec`, or Windows elevation are blocked by default and never escalated silently.
- **Credential Protection**: API keys are stored using the operating system credential vault where available (macOS Keychain, Windows DPAPI, Linux Secret Service / KWallet) with an AES-256-GCM encrypted local vault fallback (`0600` permissions). Keys are automatically redacted from logs, audit trails, and error messages.
- **Isolated Local Daemon**: The local HTTP/SSE API binds exclusively to `127.0.0.1` and enforces a cryptographically random per-session Bearer token plus Host/Origin validation.
- **Prompt Injection Defenses**: External web, browser, and MCP outputs are wrapped in explicit untrusted-data boundaries and scanned for common prompt-injection directives.
- **Supply-Chain Controls**: `@haska-agent/core`, `@haska-agent/server`, and `@haska-agent/cli` have zero third-party runtime dependencies; CI executes license audits, secret scans, and security regression tests on every push.

## Privacy Notice for External Providers

When you connect HASKA Agent to any third-party cloud API provider (Anthropic, OpenAI, MiraiAPI, MWAPI, or a custom endpoint), the prompts, selected workspace excerpts, and tool outputs required for your request are transmitted directly to that provider under that provider's terms and privacy policy. Use local models (e.g., Ollama / LM Studio) if your data must remain strictly offline.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

1. Use GitHub Security Advisories at: `https://github.com/HASKA-Company/haska-agent/security/advisories/new`
2. Include reproduction steps, affected version, OS/environment details, and potential impact.
3. We aim to acknowledge reports within 48 hours and coordinate a fix and disclosure timeline promptly.
