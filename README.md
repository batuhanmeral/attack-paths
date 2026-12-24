# Attack Paths

An attack path and defense simulator that runs in the browser. Build a company network, spend a limited budget on defenses, then watch a simulated attacker work through it and see which defense made the difference, and why.

The interface is in Turkish at `/` and in English at `/en/`. It opens in a dark theme, and a button in the header switches to a light one.

> All probabilities are teaching assumptions, not measured data. The attacks are abstract: technique names come from MITRE ATT&CK 20.1, and the project contains no exploit, payload or network scan.

## What it does

- **Build**: drag nodes onto a map, connect them, mark the target and place 15 kinds of defense in two loadouts, A and B. Five example networks and a blank map are included.
- **Exercise**: play, pause, step, rewind and change speed. The SOC panel streams logs and alerts, some of them false. Investigate alerts, isolate machines, disable accounts or block traffic. Responding after a rewind starts a new branch from that moment.
- **Analysis**: run thousands of attacks on both loadouts and compare breach rate, time to detect and the most used paths.
- **Report**: a timeline, weak points, what each defense contributes and suggestions that fit the budget. It can be printed.
- **Share**: a link holds the whole scenario, optionally with your exercise. JSON import and export work the same way.

## Tech stack

- Next.js 16 (static export), React 19 and TypeScript 6
- Tailwind CSS 4 for styling and React Flow for the map
- Zustand for state, Zod for checking imported data, use-intl for the two languages
- Web Workers for the bulk simulations
- Vitest and ESLint for tests and checks

## Run it

Needs Node.js 22.12 or newer.

```sh
npm ci
npm run dev      # http://localhost:3000
```

`npm run build` writes a static site to `out/`, and `npm start` serves it locally. There is no backend, database or environment variable, so Vercel can deploy the repository as it is; `vercel.json` only adds security headers. Both local servers answer only on this computer.

## Test it

```sh
npm test         # engine, message and worker pool tests
npm run check    # lint, types, tests and production build
```

## Screenshots

The end of an exercise: the attacker's steps, the path on the map and the alerts the SOC saw.

![Exercise view with a breached network, the attacker's steps on the left and SOC alerts on the right](docs/screenshots/exercise.png)

The same network attacked 2,000 times with each loadout.

![Analysis view comparing the breach rate and other metrics of loadouts A and B](docs/screenshots/analysis.png)

## License

[MIT](LICENSE)
