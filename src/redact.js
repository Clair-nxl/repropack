const PRIVATE_KEY = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const NPM_TOKEN = /\bnpm_[A-Za-z0-9]{20,}\b/g;
const KEY_VALUE = /(?<![A-Za-z0-9])(?:api[_-]?key|(?:client|access|refresh|id|auth)[_-]?(?:token|secret)|(?:[a-z0-9]+[_-])*(?:token|secret|password|passwd|authorization|auth)|_auth(?:token)?)(["']?\s*[:=]\s*)(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s"',;}\r\n]+)/gi;
const SENSITIVE_FLAG = /(?<![A-Za-z0-9])(--(?:api[-_]?key|(?:client|access|refresh|id|auth)[_-]?(?:token|secret)|(?:[a-z0-9]+[-_])*(?:token|secret|password|passwd|authorization|auth)))(\s+)(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s"',;}\r\n]+)/gi;
const NETRC_PASSWORD = /(?<![A-Za-z0-9])password(\s+)(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s"',;}\r\n]+)/gi;
const SECRET_PATTERNS = [
  /(?:ghp|github_pat|sk-ant|sk-proj|xox[baprs])[_-][A-Za-z0-9_-]{12,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
];

export function findSecrets(text) {
  const value = String(text);
  const found = [];
  for (const [name, pattern] of [['private key', PRIVATE_KEY], ['bearer credential', BEARER], ['JWT', JWT], ['npm token', NPM_TOKEN], ['token', SECRET_PATTERNS[0]], ['AWS key', SECRET_PATTERNS[1]], ['credential assignment', KEY_VALUE], ['sensitive flag', SENSITIVE_FLAG], ['netrc password', NETRC_PASSWORD]]) {
    pattern.lastIndex = 0;
    if (pattern.test(value)) found.push(name);
  }
  return found;
}

export function redact(text) {
  let result = String(text);
  result = result.replace(PRIVATE_KEY, '[REDACTED PRIVATE KEY]');
  result = result.replace(BEARER, '[REDACTED]');
  result = result.replace(JWT, '[REDACTED]');
  result = result.replace(NPM_TOKEN, '[REDACTED]');
  result = result.replace(SECRET_PATTERNS[0], '[REDACTED]');
  result = result.replace(SECRET_PATTERNS[1], '[REDACTED]');
  result = result.replace(KEY_VALUE, (_match, prefix) => `${prefix}[REDACTED]`);
  result = result.replace(SENSITIVE_FLAG, (_match, flag, spacing) => `${flag}${spacing}[REDACTED]`);
  result = result.replace(NETRC_PASSWORD, (_match, prefix) => `${prefix}[REDACTED]`);
  return result;
}

export function redactEnvironment(env = process.env) {
  const allow = ['NODE_VERSION', 'CI', 'OS'];
  return Object.fromEntries(allow.filter((key) => env[key]).map((key) => [key, env[key]]));
}
