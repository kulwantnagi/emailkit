# Contributing to EmailKit

Thanks for your interest in contributing to **EmailKit**!

## Development Setup

1. Fork the repository and create a feature branch from `main`.
2. Copy `.env.example` to `.env` and run `npm install`.
3. Run tests before and after your changes:
   ```bash
   npm test
   ```
4. Ensure TypeScript / production build passes:
   ```bash
   npm run build
   ```

## Guidelines

- Keep PRs focused and well-scoped.
- Add or update Vitest unit tests for API routes, auth, and email delivery logic.
- Never commit `.env`, database files (`*.db`), API keys, or personal data.
- Follow existing UI feedback helpers (`toast` / `askConfirm` from `@/lib/ui/feedback`) instead of `alert()` or `confirm()`.
