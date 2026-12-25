# Contributing

Start with a failing test or a disposable reproduction fixture. Keep the core dependency-free and run `node --check bin/repropack.js` followed by `node --test` before proposing a change. CI does not use npm or contact a package registry.

High-value first contributions:

1. More redaction fixtures with synthetic credentials.
2. Cross-platform command and path tests.
3. Better divergence diagnostics.
4. A GitHub Action that uploads `.repropack` files as workflow artifacts.
5. Documentation examples from real, minimal bug reports.

Do not include real credentials, private source, or user-identifying data in fixtures. Do not commit generated archives or dependency directories.
