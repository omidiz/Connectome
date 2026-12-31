import { useEffect } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { About } from "./pages/About";
import { Compare } from "./pages/Compare";
import { Explorer } from "./pages/Explorer";
import { Home } from "./pages/Home";
import { RoutesPage } from "./pages/RoutesPage";

export function App() {
  const { pathname } = useLocation();
  const exploring = pathname.startsWith("/d/");
  useEffect(() => {
    if (!exploring) window.scrollTo(0, 0);
  }, [pathname, exploring]);
  return (
    <div className={exploring ? "app app-fixed" : "app"}>
      <header className="top">
        <Link to="/" className="brand">Connectome Atlas</Link>
        <nav>
          <NavLink to="/" end>Datasets</NavLink>
          <NavLink to="/routes">Routes</NavLink>
          <NavLink to="/compare">Compare</NavLink>
          <NavLink to="/about">Data and licenses</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/d/:ds" element={<Explorer />} />
        <Route path="/d/:ds/:key" element={<Explorer />} />
        <Route path="/routes" element={<RoutesPage />} />
        <Route path="/compare" element={<Compare />} />
        <Route path="/about" element={<About />} />
        <Route
          path="*"
          element={
            <main className="page">
              <h1>This page does not exist</h1>
              <p><Link to="/">Go to the list of connectomes</Link></p>
            </main>
          }
        />
      </Routes>
    </div>
  );
}
