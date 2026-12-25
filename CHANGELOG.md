# Changelog

All notable changes to KAIWERK are listed here.

## [Unreleased]

## [0.2.0] - not released yet

The planner no longer knows when trucks come. It learns it from past pickups.

### Added
- Forecast of pickup times by truck, learned from 6,000 simulated past pickups: usual time, goods, receiver, port of
  origin and size. Tested on pickups that were left out while learning.
- Expected pickup of a selected container with a range and the reasons.
- "Pickup times" in the planning panel: error of the forecast, benefit on the whole day, goods and receivers.
- Every suggestion shows the risk of an extra move, for the suggested position and for the one of the simple rule.
- Fetched containers in the comparison of the plans.

### Changed
- Containers wait for a truck for different times, depending on goods and receiver. The simulated day has changed.
- The planner rates the whole stack below and above, not only the next container, and prefers shorter ways of the crane.

### Fixed
- A decision could change a container that was already hanging on a quay crane.
- 20-foot containers could take the last space for 40-foot containers in a nearly full block, which stopped the
  calculation.

## [0.1.0] - 2026-12-25

First version with a planner. It suggests storage positions, and a person decides.

### Added
- Suggested positions for arriving containers, each with a reason and the position of the simple rule for
  comparison. Both are marked in the 3D view.
- Suggestions can be accepted or rejected one by one or for the rest of the day. The day is then planned again
  from ten simulated minutes later, everything before stays as it was.
- Comparison of the same day without the planner, with the own decisions and with all suggestions accepted:
  extra moves, extra moves per 100 fetched containers, and containers that are still in the way at the end.

### Changed
- The app starts faster: the day is calculated in about half the time and while the window opens, and the 3D
  view is built faster.
- Ships, trains, trucks and customs checks no longer depend on where containers stand, so different plans for the
  same day can be compared.

### Fixed
- Long names of jobs no longer make the panel on the left too wide.
- Build packages no longer contain installers of older versions.

## [0.1.0-dev.2] - 2026-12-24

First preview. It shows the terminal and a simulated day, storage suggestions follow later.

### Added
- Project scaffold: license, contribution hooks and check script.
- Terminal model in Rust: blocks, containers with ISO 6346 numbers, stacking rules, free positions and
  blocked containers.
- Reproducible demo terminal with simulated data.
- Windows check on GitHub Actions.
- Desktop app with an interactive 3D view of the terminal, free positions, containers that need extra
  moves, search, details, keyboard control, light and dark appearance, German and English.
- GitHub Actions builds the Windows app.
- Simulated day with ships, quay cranes, transport vehicles, block cranes, trucks and extra moves.
- Live view: moving containers and their targets glow and are connected by their route. Pause, speed,
  restart, a list of running jobs and a camera that follows a container.
- Larger harbor: four berths, five types of ships modelled on real ones, tugs, 17 blocks, an empty depot,
  a railway with cranes, a customs station with X-ray tunnel and inspection hall, a warehouse, and a gate
  with cameras, barriers and a guard house.
- Views for every area with current figures, including the inside of the warehouse with its racks, goods and
  forklifts.
- Every container has its steps through the port, for example unloading, customs and gate. A selected
  container glows in yellow, and the panel on the left shows where it is and whether customs is finished.
- Trucks, tractors and transport vehicles drive along real curves, swing out, reverse into their place and park.
  They plan their way around each other and the cranes, and wait until it is free.
- A click on a building zooms in to it, and its roof opens on the way.
- Office wing in the warehouse with three floors: reception, canteen, dispatch, control room and meeting rooms.
- Customs vans and cars, a customs house, lanes with terminals, scales, traffic lights and lane signs at the gate.
- Land, water, streets, buildings and railway tracks around the terminal from OpenStreetMap, with credit in the app.
- List of all third-party packages and data with their licenses.

### Changed
- The terminal is arranged like Container Terminal Altenwerder in Hamburg: 26 blocks, 14 quay cranes, nine tracks
  and separate gates for the way in and out. What happens there is still simulated.
- Trains arrive and leave along the curve in the north, trucks along the public road.
- The largest type of ship is gone, because it does not fit below the bridge on the way to Altenwerder.
- Every type of ship has its own hull, deckhouse, funnel and color. The bridge stands at the bow, in the middle or
  at the stern, as on the real ships.
- Forklifts drive like real ones: they steer with the back wheels, follow curves, back out of racks and
  containers, lift only while they stand, and wait until their way is free.
- Detailed forklifts with a moving mast, six kinds of packed goods, and trucks with grille, mirrors, tanks and rims.
- The dark appearance is the standard and shows the terminal on black. Color marks moving containers.
- Detailed models of ships, cranes, trucks, transport vehicles and containers with real shadows. Light and
  dark greys separate them clearly, refrigerated containers are white.
- Place names are plain text instead of buttons. Areas open with the bar at the top.
- Calmer colors with much less glow. Ships no longer glow, only moving containers and their targets do.
- The views of all areas show more of their surroundings.

### Fixed
- Names of ships no longer cover the hints at the bottom.
- The simulated clock keeps its speed on slow computers.
- Ships no longer overlap while they berth or leave.
- The simulated day is the same on every operating system.
