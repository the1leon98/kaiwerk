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

KAIWERK is built for the control room of a container terminal. It shows the yard in 3D and is planned to
suggest storage positions that avoid extra moves, with a reason for every suggestion. A person decides.

> KAIWERK works with an invented terminal and simulated data. It is a portfolio project, is not
> connected to a real port and does not control machines.

## Key ideas

| | |
|---|---|
| **See the harbor move** | Ships berth, cranes unload them, trucks come and go. Moving containers and their targets glow and are linked by a line that shows the way. Everything else stays calm. |
| **Follow every step** | Click a container to see its way through the port: unloading, storage, customs, release and pick-up, with times. Click a building to zoom in, and look into the customs area, the warehouse, the railway and the gate. |
| **Suggest and explain** | Every storage suggestion comes with a reason, and a person confirms or rejects it. *(planned)* |
| **Measure the benefit** | The same simulated day with and without the planner, compared by extra moves. *(planned)* |
| **Local first** | The simulation runs on your computer, without an external service. Planning will too. *(planned)* |

## Screenshots

These images show the running interface with simulated demo data.

![Port on black with ships, yard, customs, warehouse, railway and glowing routes](docs/screenshots/s02-overview.png)

*Overview – every glowing line leads from a moving container to its target. Blue comes from a ship, violet
goes to a ship, green belongs to a truck, cyan to the railway, orange to customs, pink to the warehouse, and
red is an extra move.*

![Yellow container at the customs hall with its steps on the left](docs/screenshots/s02-journey.png)

*Steps of a container – where it is, whether customs is finished with it and what comes next.*

![Racks with goods and forklifts inside the warehouse](docs/screenshots/s02-warehouse.png)

*Inside the warehouse – goods of one receiver glow after a click.*

![Ships of different sizes at the quay below the cranes](docs/screenshots/s02-quay.png)

*Quay – everything at rest is grey, moving containers and their targets glow. The list on the left shows
every running job, and the camera can follow a container.*

![Articulated truck reversing below a yard crane](docs/screenshots/s02-truck.png)

*Trucks – they drive in lanes, swing out, reverse below the crane and wait for each other.*

![Light appearance](docs/screenshots/s02-light.png)

*Light appearance.*

## Architecture

```mermaid
flowchart LR
  core["Rust core<br/>terminal model and simulated day"] --> shell["Tauri 2 shell"]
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
- [ ] Sprint 3: storage suggestions with a measured comparison (v0.1.0)
- [ ] Sprint 4: learn pickup times
- [ ] Sprint 5: crane maintenance
- [ ] Sprint 6: energy optimization
- [ ] Sprint 7: load other terminals from a file

## Getting started

There is no release yet. Development setup: see [DEVELOPMENT.md](DEVELOPMENT.md).

## License

Free to use, no redistribution or modified versions. See [LICENSE](LICENSE).

## Author

[@the1leon98](https://github.com/the1leon98)
