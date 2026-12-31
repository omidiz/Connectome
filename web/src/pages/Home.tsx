import { Link } from "react-router-dom";
import { WormDrawing } from "../components/WormDrawing";
import { DATASETS } from "../lib/datasets";
import { useTitle } from "../lib/hooks";

export function Home() {
  useTitle("Connectome Atlas");
  return (
    <main className="home">
      <div className="lede">
        <h1>Follow the wiring of a nervous system, one neuron at a time</h1>
        <p>
          Below is every neuron of the worm <i>C. elegans</i>, seen from the side, head to the left. Point at one to see its
          name, and select it to see what it connects to.
        </p>
      </div>
      <WormDrawing />
      <section className="datasets">
        <h2>Connectomes in the atlas</h2>
        <table>
          <thead>
            <tr><th>Animal</th><th>Covers</th><th className="num">Neurons</th><th>Available here</th></tr>
          </thead>
          <tbody>
            {DATASETS.map((d) => (
              <tr key={d.id}>
                <td>
                  <Link to={`/d/${d.id}`}>{d.title}</Link>
                  <small><i>{d.species}</i></small>
                </td>
                <td data-label="Covers">{d.extent}</td>
                <td className="num" data-label="Neurons">{d.neuronCount}</td>
                <td data-label="Available here">
                  {[d.graph === "neuron" && "Connections", d.list && "neuron search", d.viewer && "3D shapes"].filter(Boolean).join(", ").replace(/^n/, "N")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="ways">
        <p><Link to="/routes">Find a route</Link> between two neurons or cell types, and see where it is weakest.</p>
        <p><Link to="/compare">Compare the networks</Link> of the two worm sexes and the male fly.</p>
      </section>
    </main>
  );
}
