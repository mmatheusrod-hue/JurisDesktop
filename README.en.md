# JurisDesktop

[Português](README.md) | [MIT License](LICENSE) | [Contributing](CONTRIBUTING.md)

A local-first Windows application for Brazilian legal professionals and small law firms. The project aims to reduce financial barriers to legal practice management without requiring a cloud account or mandatory subscription.

## Features

- Case records, court publications and deadline tracking with human verification.
- Windows reminders, tasks, calendar, client and document management.
- Financial and deadline calculators, audit reports, daily backups and restoration.
- Optional public-data integrations and AI assistance using the user's own API credentials.

Built with Electron, React, TypeScript and SQLite. Version 0.1.0 is an early-stage application. The project records 45 unit tests and 17 successful end-to-end scenarios in its [test documentation](docs/RESULTADOS_TESTES.md); these are historical results, not a guarantee of current correctness.

## Development

Windows 10/11, Node.js 24+ and Git are required.

```sh
npm ci
npm run dev
npm test
npm run test:e2e
npm run dist
```

See the [Portuguese README](README.md) for installation and technical details. The Windows binaries are not digitally signed. Public court data may be incomplete; calculated deadlines must always be checked by a qualified person against official sources. Local storage is not equivalent to database encryption.

## Community

See [contributing guidelines](CONTRIBUTING.md), [security policy](SECURITY.md) and [roadmap](ROADMAP.md). The project's own code is MIT-licensed; third-party components and external data remain subject to [their respective terms](LICENCAS.md).
