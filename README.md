# Stand Planner

A planning board for scheduling which flight lands on which stand in an airport-management game.
Stands run down the left, game time runs along the top, and each flight is a chip you drag onto a stand.

**Live site:** https://benn4372.github.io/flight-stand-planner/

## How it works

- **Stands** have a name (letters or numbers) and a level from **A** (smallest) to **G** (largest).
  Click a stand's name to rename it, change its level, reorder it or delete it. Add as many as you like; the board scrolls.
- **Flights** have a code, a 3-letter airport, a plane level (A–G), the time spent **at your airport**
  and the **round trip** time away. The country flag fills in automatically from the airport code
  (European airports); you can pick a country by hand if a code isn't recognised.
- A plane only fits a stand of its own level or higher. Stands that are too small are hatched red while you drag.
- A flight repeats forever: on the stand for its at-airport time, away for its round trip, then back on the same stand.
  Each stand shows **one full round**: every flight on it is drawn until it has come back at least once
  (return visits are striped).
- **Chips can't overlap, only touch.** Drop a chip on top of another and it slides to the nearest free gap.
- A chip gets a **red border** when one of its return trips lands while the stand is still busy, meaning that time is lost.
  If the returns line up exactly, nothing is red. The header shows the total time lost.
- Drag a chip back onto the flight list to take it off its stand. Click a chip or list item to edit it.

### Times

All times are game time in **minutes:seconds**. Hours are the exception, so they're just written as 60+ minutes
(`75:00` is an hour and a quarter). Type `2:30` (2 min 30 s), `2m 30s`, `45s`, or a bare number of minutes (`3`).
Placement snaps to 5 seconds. Use **Fit** to zoom the whole timeline onto the screen.

### Saving

- Your work is kept in the browser automatically, so a refresh never loses it.
- **Undo** (`Ctrl+Z`) steps back through changes since the last save.
- **Save** (`Ctrl+S`) makes a checkpoint: it stores the plan in the browser, writes it to a `.json` file
  (Chrome/Edge reuse the same file after the first save; other browsers download it), and clears the undo history,
  so you can't undo past a save.
- **Import** loads a saved `.json` plan.

## Development

```powershell
npm install
npm run dev
```

`npm run build` outputs to `dist/`. Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

Built with React, TypeScript and Vite. Flags from [flag-icons](https://github.com/lipis/flag-icons) (MIT).
