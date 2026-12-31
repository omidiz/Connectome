# Connectome Atlas

A website for exploring published connectomes: search for a neuron, see its shape in 3D, follow its
partners, find routes through the network, and compare networks between animals. It is a static site
with no server or database, so it runs on free hosting.

| Dataset | Connections | Neuron search | 3D | Source and license |
|---|---|---|---|---|
| *C. elegans* hermaphrodite, 302 neurons | yes | yes | yes | Cook et al. 2019 (no license stated), shapes from OpenWorm c302 (MIT) |
| *C. elegans* male, 385 neurons | yes | yes | no | Cook et al. 2019 (no license stated) |
| *Drosophila* male CNS v1.0.1, 166,694 neurons | yes, from 5 synapses | yes | yes | Berg et al. 2026, CC BY 4.0 |
| *Drosophila* female brain, FlyWire v783, 139,248 neurons | not yet | yes | yes | Dorkenwald et al. 2024, CC BY-NC 4.0 |
| Mouse visual cortex, MICrONS | no | no | yes | MICrONS Consortium 2025, citation policy |
| Human temporal cortex, H01 | no | no | yes | Shapson-Coe et al. 2024, CC BY 4.0 |

FlyWire's license allows non-commercial use only, so a commercial version of this site would have to drop it.

## Run it

Needs Python 3.11 or later, Node 22, and about 2 GB of disk space. The first build downloads about 800 MB.

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

```bash
.venv/bin/python -m pipeline.build
```

```bash
cd web && npm ci && npm run build:viewer && npm run dev
```

## Test it

```bash
.venv/bin/python -m pytest pipeline/tests
```

```bash
cd web && npm test && npm run build && npm run e2e
```

The data tests check neuron and connection totals against the publications, a known circuit (AVA to the
A-type motor neurons), and fly partner lists against the raw release.

## How it is built

- `pipeline/` downloads the files in `sources.yaml`, checks their sha256, and writes compact files to
  `web/public/data`. Neither the downloads nor the output is committed.
- `web/src/` is the site (React, TypeScript, Vite). It reads one small graph shard per neuron.
- `web/viewer/` builds [Neuroglancer](https://github.com/google/neuroglancer), which streams neuron
  shapes and EM images directly from the publishers' public buckets.

To change the fly's synapse cutoff, edit `settings` in `pipeline/sources.yaml` and build again. The texts
in `web/src/lib/datasets.ts` mention the cutoff, so change them too.

To refresh the example cells for mouse and human: `pip install tensorstore`, then `python -m pipeline.presets`.

## Publish it

The `Site` workflow builds and tests every push. It publishes to Cloudflare Pages only when you start it
by hand and tick **Publish**, then runs the browser tests against <https://connectome-atlas.pages.dev>.
Before the first time:

1. In Cloudflare, create a Pages project named `connectome-atlas` (direct upload).
2. In Cloudflare, create an API token with the *Cloudflare Pages: Edit* permission.
3. In the GitHub repository settings, add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Ask the authors of Cook et al. 2019 for permission to republish their tables.

The free plan allows 20,000 files of up to 25 MiB each. The build stops if it gets near either limit.
