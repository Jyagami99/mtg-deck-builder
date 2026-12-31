# ADR 0001: Monorepo and service boundaries

- Status: Accepted
- Date: 2026-12-31

## Context

The project combines a TypeScript web application, a TypeScript API and a Python computer-vision service. The developer wants a manageable initial architecture that can evolve without introducing distributed-system overhead prematurely.

## Decision

Use a monorepo with npm workspaces for JavaScript/TypeScript packages. Keep the NestJS backend as a modular monolith. Implement card recognition as an independent Python project with its own API, dependencies, tests and Dockerfile.

## Consequences

- Cross-project changes can be reviewed and versioned together.
- TypeScript packages can share contracts and domain types.
- The Python service can be developed and deployed independently.
- The architecture avoids premature service discovery, distributed transactions and complex orchestration.
- The recognition service can be extracted to a separate repository later if ownership or deployment requirements justify it.
