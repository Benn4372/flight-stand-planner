# Stand Planner

A planning board for scheduling which flight lands on which stand in an airport-management game.
Stands run down the left, game time runs along the top, and each flight is a chip you drag onto a stand.

**Live site:** https://benn4372.github.io/flight-stand-planner/

## How it works

- **Airports** each get a tab with their own stands, flights and plan. **+ Airport** adds one with the default layout;
  double-click a tab to rename it.
- **Copy flights from another airport** (under **+ New flight**) brings every flight from that airport into this one.
  Flights already here (same code) are skipped. A flight keeps its stand and arrival time if this airport has an unlocked
  stand with the same name that's big enough (nudged to the nearest free gap if needed); otherwise it arrives unplaced.
  Undo reverses it.
- **Default layout:** stands 1–10 (planes A–C); combined stands 2A, 4A, 6A, 8A, 10A (D planes only), each covering the
  two stands under it (2A covers 1 and 2); and stand 11 (A–D, covers nothing, takes cargo). Plans saved before cargo
  existed get the same rules on load: stands named like 2A that cover others become D only, and stand 11 takes cargo.
- **Stands:** hover a stand and click the padlock to lock it until you've unlocked it in the game. Locked stands are greyed
  out, take no flights, and move to a "Locked" section at the bottom; unlocking puts them back in their usual place. Click a stand's name for a small pop-up to change its name, the **plane sizes** it takes (one row
  of A–G bubbles: click a bubble to switch that size on or off, so any mix works: A–C, D only, B and D), which stands it
  blocks, **Passenger** (on by default) and **Cargo** checkboxes (untick Passenger for a cargo-only stand; at least
  one stays on), or to delete it. The badge shows the biggest size, or
  the sizes with a ring when it doesn't take everything up to that ("D", "B–E", "B, D"). Stands that take cargo show a **CGO** tag, filled in when they're cargo only. **+ Add stand** is at the bottom;
  stands always sort by name, counting numbers as numbers (2, 2A, 3, 10, B1), so a new or renamed one moves to its place.
- **Blocking** works both ways: while a plane is on 2A, stands 1 and 2 show a hatched "blocked" band, and a plane on
  1 blocks 2A in the same way.
- **Flights** have a code, a 3-letter airport, a plane level (A–G), the time spent **at your airport**
  and the **round trip** time away. The country flag fills in automatically from the airport code
  (about 1,000 major and medium airports worldwide, every country's flag); you can pick a country by hand if a code isn't recognised.
- A plane only fits a stand that takes its size.
  Flights marked **Cargo plane** (off by default) can only use stands that take cargo, and passenger flights can't use
  cargo-only stands. Stands a plane can't use are hatched red while
  you drag, greyed out in the editor's stand list, and skipped by auto-arrange.
- A flight repeats forever: on the stand for its at-airport time, away for its round trip, then back on the same stand.
- **The board is a simulation of the game**, run over 12 game hours. When a plane comes back and its stand is busy
  (or blocked by an overlapping stand), it holds until the stand is free, first come first served, and everything after
  that shifts later, just like in the game. Holding shows as a red dashed bar in front of the chip, and the chip gets a
  red border. Use **Show** to pick how much of the schedule to see (30 min to 12 h). Empty space on a lane is a real gap, and
  each idle gap between landings is marked with how long it lasts (when there's room for the label; hover for exact times).
- **Why it's simulated:** flights with different loops (at-airport + round trip) drift against each other and collide
  sooner or later, even if the first round looks clean. Two flights can only share a stand forever without holding if
  both ground times fit inside the greatest common divisor of their loops (matching loops are the easy case).
- **Scores:** the header shows **landings/h** (the main number), **stand use** (share of time stands with traffic are
  occupied or blocked; the rest is idle gaps, which are lost capacity too) and **hold/h** (time lost waiting).
  Each stand shows its own use and hold time.
- **While dragging**, stands where the flight's loop fits everything already there (no holding, ever) are tinted green,
  and the preview shows what dropping it there does to the whole airport, e.g. `+2.5 landings/h · +0:40 hold/h`.
  A bit of holding can be worth it if it fills a gap.
- **Auto-arrange stands** (in the flight panel) searches for the stands and landing order with the **most landings per
  hour for any timing**: planes join the rotation whenever they're back and in whatever order, so a layout that only
  works with exact start times isn't worth much. It uses only unlocked stands a plane fits. Every second a plane holds costs it 1/loop of a landing, so holding a
  short-loop flight counts for more than holding a long-loop one; the search minimises landings lost, not seconds held.
  Stands are chosen by scoring them against random arrival times (8 sets while searching, 32 for the final score). Then every plane lands as soon as possible: first landings go back to back from 0:00 on each stand, waiting for
  a first slot counts as lost landings, and the order on each stand is searched. Flights parked on a stand they can't use (locked, wrong size, no cargo) don't count towards the current score, and a
  layout that follows the rules is always offered over one that doesn't. The result card compares landings/h
  for any timing (the deciding number), landings/h if everything starts as planned (the board's number) and hold/h, now
  vs. new. It only offers a layout with more landings/h for any timing, or the same and more as planned; the as-planned
  number may go down. Otherwise it says no better layout was found. Nothing
  changes until you press **Apply**
  (Undo reverts it); **Try again** runs a fresh search. It runs in the background and takes a second or two.
- **Chips can't overlap on their first visit.** Drop a chip on top of another, or into blocked time, and it slides to
  the nearest free gap. Drag any visit to move the whole flight.
- Drag a chip back onto the flight list to take it off its stand. Click a chip or list item to edit it.

### Times

All times are game time in **minutes:seconds**. Hours are the exception, so they're just written as 60+ minutes
(`75:00` is an hour and a quarter). Type `2:30` (2 min 30 s), `2m 30s`, `45s`, or a bare number of minutes (`3`).
Placement snaps to 5 seconds. Use **Fit** to zoom the whole timeline onto the screen.

**Full screen** (or press `F`) shows only the schedule, with a small bar in the corner for zoom, Fit,
undo and Exit. `Esc` or `F` brings the rest back. Drag and drop still works there.

### Saving

- Your work is kept in the browser automatically, so a refresh never loses it.
- **Undo** (`Ctrl+Z`) steps back through changes since the last save.
- **Save** (`Ctrl+S`) makes a checkpoint: it stores the plan in the browser, writes it to a `.json` file
  (Chrome/Edge reuse the same file after the first save; other browsers download it), and clears the undo history,
  so you can't undo past a save.
- **Import** loads a saved `.json` file. Save and Import cover all airports at once.

## Development

```powershell
npm install
npm run dev
```

`npm run build` outputs to `dist/`. Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

Built with React, TypeScript and Vite. Flags from [flag-icons](https://github.com/lipis/flag-icons) (MIT).
