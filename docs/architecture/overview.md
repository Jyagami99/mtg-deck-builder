# Architecture Overview

## Context

The application manages personal Magic: The Gathering collections and assists users in building decks.

## Architectural style

The repository is a monorepo managed with npm workspaces for JavaScript/TypeScript projects. The NestJS API starts as a modular monolith. The Python card-recognition service is independently deployable and has its own dependency management.

## Service boundaries

### Web application

Owns the user interface, camera permission and capture lifecycle. It samples video frames at a controlled rate instead of transmitting every camera frame.

### Main API

Owns users, collections, decks, business rules, Scryfall integration and recommendation orchestration.

### Card recognition

Owns image preprocessing, card-region detection, OCR and visual matching. It returns candidate matches and confidence metadata; it does not write directly to the user's collection.

## Communication

- Web to API: HTTP/REST initially.
- Web to recognition: requests orchestrated by the API initially; a direct or WebSocket channel can be introduced after latency and session requirements are validated.
- API to recognition: HTTP.
- API to PostgreSQL: Prisma (to be introduced with persistence work).
- Redis: reserved for cache and asynchronous jobs; not used as a per-frame transport.

## Recognition safety and correctness

A recognition result is a candidate, not an authoritative collection mutation. The user confirms the card and printing before the collection is updated.
