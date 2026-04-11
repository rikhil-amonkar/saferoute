# Security

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Instead, contact the maintainers privately with:

- A short description of the issue and affected components
- Steps to reproduce (if possible)
- Any suggested fix or patch

We will acknowledge receipt and work on a fix on a reasonable timeline.

## Practices for this repository

- Never commit secrets: use `.env` files locally and keep them out of version control (see `.gitignore`).
- Raw datasets under `data-pipeline/raw-data/` should remain local; only processed, non-sensitive artifacts belong in shared storage or the database as appropriate.
- Rotate API keys immediately if they are ever exposed.
