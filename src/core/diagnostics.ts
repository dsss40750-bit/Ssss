export interface DiagnosticErrorEntry {
  at: string;
  source: 'error' | 'unhandledrejection' | 'manual';
  message: string;
}

const MAX_DIAGNOSTIC_ERRORS = 30;
const recentErrors: DiagnosticErrorEntry[] = [];
let captureInstalled = false;

export function sanitizeDiagnosticText(input: string): string {
  if (!input) return '';
  let out = String(input);

  // Redact common API keys and secrets
  out = out.replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, '[REDACTED_API_KEY]');
  out = out.replace(/\bsk-[0-9A-Za-z\-_]{16,}\b/g, '[REDACTED_KEY]');
  out = out.replace(/\bgh[pousr]_[0-9A-Za-z]{20,}\b/g, '[REDACTED_TOKEN]');
  out = out.replace(/\bxox[baprs]-[0-9A-Za-z\-]{10,}\b/g, '[REDACTED_TOKEN]');

  // Redact Bearer / Basic / JWT tokens
  out = out.replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]');
  out = out.replace(/\beyJ[A-Za-z0-9\-_]{8,}\.[A-Za-z0-9\-_]{8,}\.[A-Za-z0-9\-_]{8,}\b/g, '[REDACTED_JWT]');

  // Redact URL query secrets (api_key, key, token, auth, secret, password, email)
  out = out.replace(
    /([?&](?:api[_-]?key|key|token|access[_-]?token|auth|secret|password|email)=)[^&\s#]+/gi,
    '$1[REDACTED]'
  );

  // Redact email addresses
  out = out.replace(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');

  // Redact explicit key/token assignments inside logs
  out = out.replace(
    /((?:api[_-]?key|authorization|x-smax-auth|secret|password)\s*[:=]\s*["']?)[^\s"',}]+/gi,
    '$1[REDACTED]'
  );

  return out.slice(0, 600);
}

export function recordDiagnosticError(
  source: DiagnosticErrorEntry['source'],
  rawMessage: unknown
): void {
  const msg =
    rawMessage instanceof Error
      ? `${rawMessage.name}: ${rawMessage.message}`
      : typeof rawMessage === 'string'
        ? rawMessage
        : 'Unknown error';

  recentErrors.push({
    at: new Date().toISOString(),
    source,
    message: sanitizeDiagnosticText(msg),
  });

  if (recentErrors.length > MAX_DIAGNOSTIC_ERRORS) {
    recentErrors.splice(0, recentErrors.length - MAX_DIAGNOSTIC_ERRORS);
  }
}

export function getDiagnosticErrors(): DiagnosticErrorEntry[] {
  return [...recentErrors];
}

export function clearDiagnosticErrors(): void {
  recentErrors.length = 0;
}

export function installDiagnosticCapture(): void {
  if (captureInstalled || typeof window === 'undefined') return;
  captureInstalled = true;

  window.addEventListener('error', (event) => {
    recordDiagnosticError('error', event.error ?? event.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    recordDiagnosticError('unhandledrejection', event.reason);
  });
}

export function buildDiagnosticReport(params: {
  version: string;
  userAgent: string;
  language: string;
  online: boolean;
  platform?: string;
  errors?: DiagnosticErrorEntry[];
  generatedAt?: string;
}): string {
  const timestamp = params.generatedAt ?? new Date().toISOString();
  const safeUa = sanitizeDiagnosticText(params.userAgent || 'Unknown');
  const safePlatform = sanitizeDiagnosticText(params.platform || 'Unknown');
  const safeLang = sanitizeDiagnosticText(params.language || 'unknown');
  const errors = params.errors ?? recentErrors;

  const lines: string[] = [
    'smax Diagnostic Log (Sanitized - No Personal Data or Secrets)',
    '============================================================',
    `Generated: ${timestamp}`,
    `App Version: ${sanitizeDiagnosticText(params.version)}`,
    `Language: ${safeLang}`,
    `Online: ${params.online ? 'yes' : 'no'}`,
    `Platform: ${safePlatform}`,
    `User Agent: ${safeUa}`,
    '',
    `Recent Errors (${errors.length}):`,
    '-------------------',
  ];

  if (errors.length === 0) {
    lines.push('No runtime errors recorded in this session.');
  } else {
    for (const err of errors) {
      lines.push(`[${err.at}] (${err.source}) ${sanitizeDiagnosticText(err.message)}`);
    }
  }

  return `${lines.join('\n')}\n`;
}
