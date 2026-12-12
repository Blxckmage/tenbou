# Tenbou

A riichi mahjong hand calculator and interactive compass.
Also includes a reference for yaku and scoring.

## Features

- Works on desktop and mobile!
- Offline-usable progressive web app.
- Theme (light and dark) switcher.

### Calculator

- Interactive meld creation
- Disallow invalid hands
- Sanma score distributions
- Han and fu calculator
- House rules configuration
  - Pao points distribution
  - Zero or three red fives
  - Optional and local yaku
  - Other scoring variations

### Compass

- Automatic score transfers with calculator
- Riichi sticks and repeat sticks
- Exhaustive and abortive draws
- Sanma compass

### Reference

- Tile reference
- Yaku reference with examples and filters
- Scoring table and scoring formula

## Shared Rooms

`npm run dev:worker` starts the room server on port 8787. `npm run dev` proxies
`/rooms` to it, so phones on the same network can join a Room by link or code.
Without the worker, the local Compass and Calculator work as before.

## Credits

Tenbou is built on [Riichi Tracker](https://github.com/1Computer1/riichi-tracker)
by **1Computer1** — the original calculator, compass, yaku/scoring reference, and
the `riichi` scoring library. Thank you for the original work this project stands on.

Licensed under the GNU Affero General Public License v3.0 (see `LICENSE`).
