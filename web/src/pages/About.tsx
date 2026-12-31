import { Link } from "react-router-dom";
import { DATASETS } from "../lib/datasets";
import { useTitle } from "../lib/hooks";

export function About() {
  useTitle("Data and licenses");
  return (
    <main className="page">
      <h1>Data and licenses</h1>
      <p className="intro">
        The atlas shows connectomes that other groups measured and published. If you use something you found here, cite the
        original work.
      </p>
      {DATASETS.map((d) => (
        <section key={d.id} className="entry">
          <h2><Link to={`/d/${d.id}`}>{d.title}</Link></h2>
          <p>{d.citation} <a href={`https://doi.org/${d.doi}`} target="_blank" rel="noreferrer">doi:{d.doi}</a></p>
          {d.id === "worm-hermaphrodite" && (
            <p>
              Neuron shapes: <a href="https://github.com/openworm/c302" target="_blank" rel="noreferrer">OpenWorm c302</a>, MIT License.
            </p>
          )}
          {d.caveats.map((c) => <p key={c}>{c}</p>)}
          <p>
            Source: <a href={d.source.url} target="_blank" rel="noreferrer">{d.source.label}</a>. License:{" "}
            {d.licenseUrl ? <a href={d.licenseUrl} target="_blank" rel="noreferrer">{d.license}</a> : d.license}.
          </p>
        </section>
      ))}
      <section className="entry">
        <h2>Comparing animals</h2>
        <p>
          A shared name or cell class does not mean that two cells have the same evolutionary origin. The atlas does not claim
          any correspondence between worm and fly neurons.
        </p>
      </section>
      <section className="entry">
        <h2>How the site works</h2>
        <p>
          Connections are prepared in advance and searched in your browser. 3D shapes and EM images are streamed from the
          publishers’ own servers, so they need those servers to be online. The 3D view is a build of{" "}
          <a href="https://github.com/google/neuroglancer" target="_blank" rel="noreferrer">Neuroglancer</a>, Apache License 2.0.{" "}
          <a href="/licenses.txt">Full license texts</a>
        </p>
      </section>
    </main>
  );
}
