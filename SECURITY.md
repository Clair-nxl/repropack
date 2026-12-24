# Security Policy

## Supported versions

Security fixes are applied to the latest 0.1.x release.

## Reporting a vulnerability

Use [GitHub private vulnerability reporting](https://github.com/Clair-nxl/repropack/security/advisories/new). Do not attach credentials, private source code, or unreviewed receipts to public issues.

Please include the affected version, operating system, reproduction steps, and impact. A minimal synthetic fixture is preferred.

## Receipt handling

`repropack verify` executes the command stored in a receipt. Inspect untrusted receipts before replaying them, and use an environment intended for untrusted code. Credential redaction and archive preflight are best-effort checks; review every receipt before sharing it.
