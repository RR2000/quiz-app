# quiz-app

The pages of **quiz.raoulrondinella.dev**: practice for the TOLC-PSI and for a first-year university exam in
computer science, in the style of the Italian driving-licence quiz apps. The interface is in Italian.
The API is [quiz-backend](https://github.com/RR2000/quiz-backend).

- **Allenamento**: one question at a time. After each answer you see straight away whether it is right, and why.
  You can train on the topics where you make the most mistakes, or pick a section or a single topic.
- **Simulazione d'esame**: the same structure, number of questions, time and scoring as the real test.
  - TOLC-PSI: 5 sections, each with its own time, and no way back.
  - Results and solutions only at the end.
- **Ripassa gli errori**: the questions whose last answer was wrong.
- **Domande salvate**: questions marked with the star.
- **Progressi**: how you are doing in every topic, and your simulations.

Every answer is saved on the server under the signed-in account, so progress follows the person from one device to
another. Nothing is kept in the browser except the session cookie (HttpOnly, set by the backend).

## How it is made

- Static ES modules with no build step and no dependencies, served by nginx (`nginx.conf`).
  - `/api` and `/auth` go to the backend (service `api` of the stack) on the same origin.
- Mobile first, for an iPhone held in one hand:
  - safe areas;
  - tap targets of at least 44 px;
  - the main action in a bar at the bottom;
  - the timer always visible;
  - no hover-only controls and no sideways scrolling.
- Web app manifest and icons, so it can be added to the Home Screen and open full screen. There is no service worker:
  the site needs the network anyway.
- Design system: tokens and base styles from [RR2000/design-system](https://github.com/RR2000/design-system),
  copied into `web/ds/`.
  - Light and dark follow the system setting.
  - WCAG 2.2 AA, checked with axe in the browser tests.
- Sign-in through Zitadel (OIDC, handled by the backend). The quiz users' organization signs in with Google and is
  not asked for a second factor.

## Development

The browser tests run the real backend from a checkout next to this repository (`../quiz-backend`, or
`QUIZ_BACKEND_DIR`). They need a Postgres that the backend tests may empty, and they use the backend's fake OIDC
provider. The suite runs WebKit at iPhone 15 and iPhone 16 Pro Max size, plus desktop Chromium.

```sh
python -m venv .venv && .venv/bin/pip install -r ../quiz-backend/requirements-dev.txt
npm ci && npx playwright install webkit chromium
PYTHON=.venv/bin/python DB_PORT=5432 npx playwright test
SHOTS=1 PYTHON=.venv/bin/python npx playwright test --grep @shots   # screenshots in e2e/shots (light and dark)
```

`e2e/server.py` serves everything on <http://127.0.0.1:8000>. You can also open that address by hand: start it,
then call `/_e2e/user?sub=1&email=anna@example.invalid&name=Anna` to choose who signs in.

CI (`.github/workflows/ci.yml`) runs the same tests on every PR and push. On `main` it also publishes
`ghcr.io/rr2000/quiz-app:main` and `:sha-<commit>`. The deployment lives in the private homelab repository
(stack `quiz`).

## License

MIT
