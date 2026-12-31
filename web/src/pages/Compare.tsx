import { useState } from "react";
import { MotifPlot, ObservedPlot, PartnerPlot, type Series } from "../components/charts";
import { DATASET_COLOR } from "../lib/colors";
import { loadMeta } from "../lib/data";
import { DATASETS } from "../lib/datasets";
import { useLoad, useTitle } from "../lib/hooks";

const SETS = DATASETS.filter((d) => d.graph === "neuron");
const int = (x: number) => Math.round(x).toLocaleString("en");
const pct = (x: number, digits = 1) => `${(100 * x).toFixed(digits)}%`;

export function Compare() {
  useTitle("Compare");
  const [dir, setDir] = useState<"inDegree" | "outDegree">("inDegree");
  const { data, error } = useLoad("compare", async (): Promise<Series[]> =>
    (await Promise.all(SETS.map((d) => loadMeta(d.id)))).map((m, k) => ({
      id: SETS[k].id, label: SETS[k].title, color: DATASET_COLOR[SETS[k].id], stats: m.stats!,
    })),
  );
  return (
    <main className="page wide">
      <h1>Compare the networks</h1>
      <p className="intro">
        A worm neuron and a fly neuron cannot be compared by raw connection weights: one is measured in EM sections, the
        other in synapse counts. These figures only use whether a chemical connection exists. Gap junctions, muscles and
        self-connections are left out.
      </p>
      {error && <p role="alert" className="notice">The statistics did not load. Check your connection and reload the page.</p>}
      {data && (
        <>
          <div className="scroll">
            <table className="stats">
              <thead><tr><th>Measure</th>{data.map((s) => <th key={s.id} className="num"><i className="dot" style={{ background: s.color }} />{s.label}</th>)}</tr></thead>
              <tbody>
                <Row name="Neurons" data={data} f={(s) => int(s.neurons)} />
                <Row name="Connections between neurons" data={data} f={(s) => int(s.connections)} />
                <Row name="Share of possible connections that exist" data={data} f={(s) => pct(s.density, s.density < 0.001 ? 3 : 1)} />
                <Row name="Partners per neuron, mean" data={data} f={(s) => s.meanPartners.toFixed(1)} />
                <Row name="Input partners, median" data={data} f={(s) => int(s.medianIn)} />
                <Row name="Output partners, median" data={data} f={(s) => int(s.medianOut)} />
              </tbody>
            </table>
          </div>

          <section className="figure">
            <h2>A few neurons have far more partners than the rest</h2>
            <p>
              Share of neurons with at least a given number of partners. Partner counts are divided by each network’s mean, so
              the curves can be laid over each other.
            </p>
            <div className="switch" role="group" aria-label="Direction">
              <button type="button" aria-pressed={dir === "inDegree"} onClick={() => setDir("inDegree")}>Input partners</button>
              <button type="button" aria-pressed={dir === "outDegree"} onClick={() => setDir("outDegree")}>Output partners</button>
            </div>
            <PartnerPlot series={data} dir={dir} />
          </section>

          <section className="figure">
            <h2>Connections are returned, and partners share partners, more often than chance</h2>
            <p>Filled marks are the real network. Open marks are the mean of randomized networks. The scale is logarithmic.</p>
            <ObservedPlot
              series={data}
              panels={[
                { title: "Connections that are returned", real: (s) => s.reciprocity, random: (s) => s.reciprocityNull },
                { title: "Partners of a neuron that are connected", real: (s) => s.transitivity, random: (s) => s.transitivityNull },
              ]}
            />
          </section>

          <section className="figure">
            <h2>Three-neuron circuits, compared with random wiring</h2>
            <p>
              How many times more often each fully connected circuit of three neurons occurs than in randomized networks. The
              codes are the standard triad names.
            </p>
            <MotifPlot series={data} />
          </section>

          <section className="reading">
            <h2>What these figures can and cannot show</h2>
            <p>
              Randomized networks keep every neuron’s number of one-way inputs, one-way outputs and mutual partners (Milo et
              al. 2002). For returned connections only the number of inputs and outputs is kept. The worm values average{" "}
              {data[0].stats.nulls} randomizations and the fly value {data[2].stats.nulls}, which is enough because the fly network is so
              large that they barely differ.
            </p>
            <p>
              Do not read a larger ratio in the fly as stronger organization. Random wiring ignores distance, and in a brain
              of {int(data[2].stats.neurons)} neurons most pairs never come close enough to touch. That alone raises every ratio
              well above the worm’s.
            </p>
            <p>
              The fly network leaves out connections under {data[2].stats.minSynapses} synapses, which keeps{" "}
              {pct(data[2].stats.synapseShare!, 0)} of all synapses. The worm networks keep every recorded contact. A different
              cutoff changes all the values here.
            </p>
            <p>The mouse and human samples are blocks of tissue whose axons are cut at the edges, so they are not compared.</p>
          </section>
        </>
      )}
    </main>
  );
}

function Row({ name, data, f }: { name: string; data: Series[]; f: (s: Series["stats"]) => string }) {
  return <tr><th scope="row">{name}</th>{data.map((s) => <td key={s.id} className="num">{f(s.stats)}</td>)}</tr>;
}
