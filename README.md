<div align="center">

# KAIWERK

**A Windows app that shows a container terminal in 3D and suggests where each container should go.**

![Status](https://img.shields.io/badge/status-in%20development-6b7280?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%2011-1c1d21?style=flat-square)
![Core](https://img.shields.io/badge/core-Rust-1c1d21?style=flat-square)
![UI](https://img.shields.io/badge/UI-Tauri%202%20%2B%20React%20%2B%20Three.js-1c1d21?style=flat-square)

</div>

---

## Why KAIWERK?

Containers in a yard are stacked. When the container you need stands below others, a crane has to move
those first. These extra moves cost time and energy and earn nothing.

KAIWERK is built for the control room of a container terminal. It shows the yard in 3D and suggests storage
positions that avoid extra moves, with a reason for every suggestion. A person decides.

> The terminal in KAIWERK is arranged like Container Terminal Altenwerder in Hamburg. Everything that
> happens there is simulated: ships, containers, times and figures are invented. KAIWERK is a portfolio
> project. It is not connected to the terminal or its operator and does not control machines.

## Key ideas

| | |
|---|---|
| **See the harbor move** | Ships berth, cranes unload them, trucks come and go. Moving containers and their targets glow and are linked by a line that shows the way. Everything else stays calm. |
| **Follow every step** | Click a container to see its way through the port: unloading, storage, customs, release and pick-up, with times. Click a building to zoom in, and look into the customs area, the warehouse, the railway and the gate. |
| **Suggest and explain** | Every storage suggestion comes with a reason, and a person accepts or rejects it. |
| **Learn pickup times** | A terminal rarely knows when a truck fetches a container. KAIWERK learns it from past pickups, shows how sure it is and names the reasons. |
| **Measure the benefit** | The same simulated day with and without the planner, compared by extra moves. |
| **Local first** | Simulation and planning run on your computer, without an external service. |

## Screenshots

These images show the running interface with simulated demo data. Map © OpenStreetMap contributors.

![Port on black with ships, yard, customs, warehouse, railway and glowing routes](docs/screenshots/s02-overview.png)

*Overview – every glowing line leads from a moving container to its target. Blue comes from a ship, violet
goes to a ship, green belongs to a truck, cyan to the railway, orange to customs, pink to the warehouse, and
red is an extra move.*

![Planning panel with a comparison and suggestions, two marked positions in the yard](docs/screenshots/s03-planning.png)

*Planning – the suggested position is blue, the one of the simple rule is red. The table compares the whole day.*

![Panel with the error of the forecast and goods sorted by days in the yard, on the left the expected pickup of a container](docs/screenshots/s04-pickups.png)

*Pickup times – what was learned from past pickups on the right, and on the left when a truck is expected for the
yellow container and why.*

![Terminal from above with quay, 26 blocks, railway, gates and halls](docs/screenshots/s02-top.png)

*From above – quay, blocks, gates, railway station and the halls around it stand where they are in Altenwerder.*

![Yellow container at the customs hall with its steps on the left](docs/screenshots/s02-journey.png)

*Steps of a container – where it is, whether customs is finished with it and what comes next.*

![Racks with goods, forklifts and an office wing with three floors](docs/screenshots/s02-warehouse.png)

*Inside the warehouse – racks with different goods, packing places and an office wing with three floors. Goods
of one receiver glow after a click.*

![Open office floors with desks, a meeting room and lockers](docs/screenshots/s02-offices.png)

*Offices in the warehouse – reception, canteen, dispatch and meeting rooms.*

![Ships of different types at the quay below the cranes](docs/screenshots/s02-quay.png)

*Quay – ships keep muted colors, moving containers and their targets glow. The panel shows every ship with its
real size.*

![Railway station with nine tracks below wide cranes](docs/screenshots/s02-rail.png)

*Railway – nine tracks below wide cranes. The tracks leave the terminal in a curve to the north.*

![Two gates with roofs, lanes and trucks](docs/screenshots/s02-gate.png)

*Gate – separate gates for the way in and the way out.*

![Articulated truck between terminal, traffic lights and barrier](docs/screenshots/s02-truck.png)

*Trucks – they drive in lanes, check in at the gate, reverse below the crane and wait for each other.*

![Light appearance](docs/screenshots/s02-light.png)

*Light appearance.*

## The model of Altenwerder

| Taken from the map | Simulated or added |
|---|---|
| Straight quay, water, land, streets and buildings nearby | Ships, their timetable and their cargo |
| 26 storage blocks at a right angle to the quay | Containers, storage positions and all figures |
| 14 quay cranes in the number of the real terminal | One crane works in every block, in reality there are two |
| Railway station with nine tracks and their curve | Trains and their times |
| Gates, customs offices and logistics halls | X-ray tunnel, the inside of the warehouse and customs vehicles |

The outlines are simplified, and the heights of many buildings are estimated. The map data and its license are
described in [apps/desktop/src/data](apps/desktop/src/data/README.md).

## How the planner works

For every arriving container the planner rates all free positions in the yard. It uses what a terminal knows: where
every container stands, when ships and trains are planned, and when trucks are expected. A position is good when

- the containers below probably leave later, with enough time in between, because nobody is punctual,
- it fits closely, so the good places stay free for others,
- the crane of the block is free soon and the way is short.

The rating follows fixed rules. Only the expected pickup times are learned.

### How pickup times are learned

The simulation knows when a truck comes, the planner does not. It learns from 6,000 past pickups, which are
simulated as well. The model is a table of factors: a usual time, multiplied by one factor each for the goods, the
receiver, the port of origin and the size of the container. This was chosen because every forecast can be explained
in one sentence, and because it gives the same result on every computer. A container that has already waited for a
long time is expected to wait longer, and the forecast is renewed every hour.

| Tested on 1,200 pickups that were left out while learning | Average error |
|---|---|
| The same average time for all containers | 61 h |
| Learned factors | 36 h |

A large part of the remaining error is chance. The simulated receivers do not come at a fixed time either.

### What it brings

Without the planner, a simple rule takes the lowest suitable stack in the block whose crane is free first. The demo
day and 19 other simulated days were each calculated with both:

| Simulated day of 24 hours | Demo day | 19 other days |
|---|---|---|
| Extra moves per 100 fetched containers | 86 → 74 | 10 to 13 % fewer |
| Containers in the way at the end of the day | 4,803 → 3,304 | 26 to 33 % fewer |

Most of this comes from the planner itself. Compared with a planner that expects every truck after the same average
time, learning leaves 5 to 7 % fewer containers in the way, but saves only about 1 % of the extra moves on the first
day. With exact pickup times, the number in the way would fall by about another 11 %.

Version 0.1.0 assumed exact pickup times and a different simulated day, so its figures cannot be compared with these.
These are results of the simulation and no promise for a real terminal.

## Ship models

All models are built in code from the dimensions of real ships. Names and colors are invented, and KAIWERK has
no connection to the shipping companies. Where the decks and bridges stand is simplified. Larger ships are left out, because they do not
fit below the Köhlbrand bridge on the way to Altenwerder.

| Type | Length × beam | Modelled on |
|---|---|---|
| Bridge at the bow | 350.6 × 53.5 m | [Ane Maersk](https://www.hafen-hamburg.de/en/all-vessels/ship-specials/ane-maersk/) |
| Wide container ship | 300 × 48 m | [Maersk San Clemente](https://www.hafen-hamburg.de/en/vessels/san-clemente-47138/) |
| Medium container ship | 223.5 × 32.3 m | [Maersk Bali](https://www.hafen-hamburg.de/en/vessels/maersk-bali-48642/) |
| Feeder | 151.7 × 23.4 m | [WES Janine](https://www.hafen-hamburg.de/en/vessels/wes-janine-29964/) |

## Architecture

```mermaid
flowchart LR
  core["Rust core<br/>terminal model, forecast, planner and simulated day"] --> shell["Tauri 2 shell"]
  shell --> ui["React interface"]
  ui --> scene["Three.js scene"]
```

## Tech stack

| Part | Technology |
|---|---|
| Core | Rust |
| Desktop shell | Tauri 2 |
| Interface | React, TypeScript, Vite |
| 3D | Three.js |

## Roadmap

- [x] Sprint 1: explore the terminal in 3D
- [x] Sprint 2: play a simulated day with ships, trucks and cranes
- [x] Sprint 3: storage suggestions with a measured comparison (v0.1.0)
- [x] Sprint 4: learn pickup times (v0.2.0)
- [ ] Sprint 5: crane maintenance
- [ ] Sprint 6: energy optimization
- [ ] Sprint 7: load other terminals from a file

## Getting started

Versions for Windows 11 are on the [releases page](https://github.com/the1leon98/kaiwerk/releases). They are
not signed, so Windows shows a warning before the first start. Development setup: see [DEVELOPMENT.md](DEVELOPMENT.md).

## License

Free to use, no redistribution or modified versions. See [LICENSE](LICENSE).

The map data is an exception: © OpenStreetMap contributors, available under the
[Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

## Author

[@the1leon98](https://github.com/the1leon98)
