# ADR 0007: Licence: AGPL-3.0

Date: 2026-12-08 · Status: accepted (2026-12-08; the user asked for the licence that best fits a likely product)

## Context

The repository goes public for the launch, as open source that may become a product. There is no
LICENSE file yet. The licence should let people use, study and change Kobayashi freely, and keep
the author able to build a product on it without a competitor shipping a closed copy.

## Options

1. **MIT or Apache-2.0.** Widest adoption, simplest for contributors. Anyone may sell a closed,
   rebranded version or host it; the author keeps no advantage.
2. **AGPL-3.0.** Open source (OSI approved). Anyone distributing a modified version, or offering it
   over a network, must publish their source under the same licence. The copyright holder may
   still sell other licences (dual licensing), as Grafana, Plausible and others do.
3. **Source-available (FSL, BSL).** Strongest protection, but not open source until each release
   converts (two years for FSL), which contradicts "open source" in the launch.

## Decision

Option 2: AGPL-3.0-only.

- Dual licensing needs the author to hold the rights to every contribution, so outside code
  contributions require a contributor licence agreement (a short CLA, checked when a first pull
  request arrives). Presets and docs are covered the same way.
- Third-party code keeps its own licences (MIT, BSD, Apache-2.0 packages, OFL fonts), all
  compatible with AGPL-3.0. Built-in example problems and presets are under the project's licence.
- The name and logo are not covered by the licence; a trademark check of "Kobayashi" happens
  before any paid product.

Chosen 2026-12-08: the CLA is the Apache individual CLA (V2.2) adapted to the maintainer, Carlos
Vara (`CLA.md`), collected by CLA Assistant on a first pull request.

## Consequences

- Add `LICENSE` (AGPL-3.0 text), a licence line in each `package.json`, a short CONTRIBUTING note
  on the CLA, and the licence in the README.
- Some companies forbid AGPL software internally; acceptable for a tool people run for themselves.
