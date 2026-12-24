# Map data of Container Terminal Altenwerder

`altenwerder.json` contains positions taken from a map: land and water, buildings, roads and
railway tracks around Container Terminal Altenwerder in Hamburg.

- Source: [Overture Maps](https://overturemaps.org), release 2026-12-16, which contains data from
  OpenStreetMap. © OpenStreetMap contributors, see <https://www.openstreetmap.org/copyright>.
- License of this file: [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  It differs from the license of the rest of this repository. You may share and change this file
  under the terms of the ODbL.
- The positions of quay, blocks, gates, tracks and halls in `crates/kaiwerk-core/src/geometry.rs`
  are taken from the same map. This table of positions is available under the ODbL, too.

## Format

Metres. `x` runs along the quay, positive towards the south, with zero in the middle of the
straight quay. `z` runs from the edge of the quay inland. Outlines are simplified by up to 3 m.

| Key         | Content                                                                              |
| ----------- | ------------------------------------------------------------------------------------ |
| `land`      | Land as outlines with holes for ponds                                                |
| `terminal`  | Outline of the paved area                                                            |
| `green`     | Grass, trees and parks                                                               |
| `buildings` | Outlines with the height in metres where it is known                                 |
| `roads`     | Middle lines of roads outside of the simulated ways                                  |
| `rails`     | Tracks around the terminal                                                           |
| `yardRails` | Tracks in front of the logistics halls                                               |
| `tracks`    | Ways of the nine tracks of the railway station from their straight part to the north |

What moves in the app is simulated. It does not show the real operation of the terminal.
