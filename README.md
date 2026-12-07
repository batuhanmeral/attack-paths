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

## Architecture decisions

- **The engine is plain TypeScript.** `src/engine` does not import React or use browser UI, and lint rules forbid `Math.random` and the clock there. The interface, the worker and the tests all run the same code.
- **Randomness is seeded and split.** The attacker, the outcome of each step, background noise and the SOC draw from separate streams. The same seed with the same responses gives the same result, and an extra false alarm does not change the attacker's luck.
- **Every chance can be explained.** A chance is a base value times named factors, stored with the event. Comparing the same roll with and without a defense is what allows a sentence like "this step would have succeeded without the patch".
- **Recordings are seed plus responses.** Sharing an exercise only needs those two. Rewinding uses snapshots, so it is instant.
- **Monte Carlo runs in a pool of Web Workers** in small batches that can be merged in any order and cancelled. Both loadouts face the same seeds, which removes most of the noise from the comparison.
- **Suggestions come from a greedy search**, not from a proof of the best plan. The report says so.
- **Imported data is not trusted.** Links and files are checked against a schema with size limits before they are used. A scenario travels in the part of the link after `#`, which browsers do not send to the server.
- **Static export with two root layouts** covers both languages without middleware.

## License

[MIT](LICENSE)
