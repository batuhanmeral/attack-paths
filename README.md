# Attack Paths

Build a company network, spend a limited budget on defenses, then watch a simulated attacker work through it and see which defense made the difference, and why. In Turkish and English.

**[Open the live application](https://attack-paths-batuhanmeral.vercel.app)**

![Exercise view with a breached network, the attacker's steps on the left and SOC alerts on the right](docs/screenshots/exercise.png)

> All probabilities are teaching assumptions, not measured data. The attacks are abstract: technique names come from MITRE ATT&CK, and the project contains no exploit, payload or network scan.

## Features

- Build a network on a map, or start from one of five examples.
- Place 15 kinds of defense in two loadouts, A and B.
- Play the attack step by step, investigate alerts and respond by isolating machines, disabling accounts or blocking traffic.
- Rewind and respond differently to see how the attack changes.
- Run thousands of attacks on both loadouts and compare the breach rate, the time to detect and the most used paths.
- Read a report with weak points, the effect of each defense and suggestions that fit the budget.
- Share a scenario with a link or a JSON file.
- Light and dark mode.

Everything runs in your browser.

![Analysis view comparing the breach rate and other metrics of loadouts A and B](docs/screenshots/analysis.png)

## Tech stack

| Category     | Technology                                                    |
| ------------ | ------------------------------------------------------------- |
| Framework    | [Next.js 16](https://nextjs.org) (static export) and React 19 |
| Language     | [TypeScript](https://www.typescriptlang.org)                  |
| Styling      | [Tailwind CSS 4](https://tailwindcss.com)                     |
| Network map  | [React Flow](https://reactflow.dev)                           |
| State        | [Zustand](https://zustand.docs.pmnd.rs)                       |
| Validation   | [Zod](https://zod.dev)                                        |
| Translations | [use-intl](https://next-intl.dev)                             |
| Simulation   | Web Workers                                                   |
| Tests        | [Vitest](https://vitest.dev)                                  |

## Getting started

Requires Node.js 22.12 or newer.

```sh
npm install
npm run dev  # http://localhost:3000
```

## Tests and build

```sh
npm run check  # lint, type check, unit tests and build
npm test       # unit tests only
npm run build  # static site in out/
npm start      # serve out/ locally
```

## License

[MIT](LICENSE)
