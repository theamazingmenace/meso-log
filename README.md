# Meso

Offline-first hypertrophy log: plan a mesocycle, train it, log by thumb or by voice, review it.
React, TypeScript, Dexie (IndexedDB), Vite. No server and no account. Data stays on the device.

    npm install
    npm run dev             # local
    npm test                # logic, data and voice tests
    npm run build           # installable app in dist/
    npm run build:preview   # one HTML file in dist-preview/ for review
    CHROMIUM=/path/to/chrome npm run e2e   # after a build: a whole meso on a phone-sized screen, plus offline

- `src/domain` pure logic. `progression.ts` makes the suggestions (see `docs/progression.md`), `session.ts` edits a workout and runs voice commands.
- `src/data` storage. `actions.ts` builds each week from the one before.
- `src/voice` speech to intents, and the spoken replies. Runs on the phone, no AI service.
- `src/ui` screens. Muscle colours follow competition plates: blue push, yellow pull, green legs, red core.
