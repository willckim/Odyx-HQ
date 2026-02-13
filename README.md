# Odyx HQ

Universal agentic Chrome extension that navigates, fills forms, and executes payments on any website through a conversational side panel.

## Architecture

```
odyx-hq/
├── odyx-extension/   Chrome Extension (Manifest V3, React 19, TypeScript)
├── relay/            Secure backend (Express, Prisma, Redis, Stripe ACP, Claude API)
├── pitch/            Evanston B2B pitch materials
├── scripts/          Docker entrypoint and utilities
└── Dockerfile        Multi-stage relay container
```

### Extension

- **Side Panel UI** — Persistent chat interface (ChatPanel, HITL confirmation, status bar) powered by `chrome.sidePanel` API
- **Content Script (Scout)** — DOM mapper, intent classifier, and action executor injected into every page
- **Service Worker** — Message router between Scout, side panel, and relay server

### Relay Server

- **Orchestrator** — Claude API integration for intent planning and self-healing vision
- **Stripe ACP** — Shared Payment Tokens for agentic commerce
- **Auth** — RS256 JWT with Redis token blacklist and tier-based RBAC (free/pro/enterprise)
- **Audit** — Structured logging for every action and payment

## Setup

### Extension

```bash
cd odyx-extension
npm install
npm run build        # webpack production build → dist/
```

Load `odyx-extension/dist/` as an unpacked extension in `chrome://extensions` (enable Developer Mode).

### Relay

```bash
cd relay
cp .env.example .env   # fill in real keys
npm install
docker compose up -d   # starts PostgreSQL + Redis
npx prisma migrate deploy
npm run dev
```

## Key Concepts

| Concept | Description |
|---------|-------------|
| **Action Tree** | Pruned, flattened DOM representation (<4K tokens) sent to Claude for planning |
| **Intent Classifier** | Keyword-based local classification (auth, payment, checkout, search, etc.) |
| **HITL** | Human-in-the-loop mandatory confirmation for payments and sensitive actions |
| **Self-Healing** | Claude Computer Use fallback when CSS selectors break |
| **SPT** | Stripe Shared Payment Token — scoped, single-use payment credential |
| **Session Store** | `chrome.storage.session` persistence for cross-domain navigation |

## Environment Variables

See `relay/.env.example` for the full list. Key variables:

- `ANTHROPIC_API_KEY` — Claude API access
- `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` — Stripe ACP
- `DATABASE_URL` — PostgreSQL connection
- `REDIS_URL` — Redis for rate limiting, token blacklist, caching

## License

Proprietary. All rights reserved.
