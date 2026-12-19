import { createRoot } from "react-dom/client";

import "@fontsource-variable/urbanist";
import "./index.css";
import HeroSection from "./components/HeroSection";
import Workspace from "./Workspace";
import { type Intake, type OnComplete } from "./components/ScreeningDialog";
import { useEffect, useState } from "react";
function App() {
  const [path, route] = useState(location.pathname);
  const [intake, store] = useState<Intake>();
  useEffect(() => {
    function back() {
      route(location.pathname);
      if (location.pathname === "/") store(undefined);
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function navigate(page: string, search = location.search) {
    if (location.pathname + location.search !== page + search)
      history.pushState(null, "", page + search);
    route(page);
    window.scrollTo(0, 0);
  }
  const complete: OnComplete = (entry) => {
    store(entry);
    navigate(
      "/dashboard",
      entry.id ? "?session=" + encodeURIComponent(entry.id) : "",
    );
  };
  return path === "/analysis" ||
    path === "/dashboard" ||
    path === "/studio" ||
    path === "/report" ||
    path === "/consultation" ? (
    <Workspace
      key={location.search}
      intake={
        intake?.id ===
        (new URLSearchParams(location.search).get("session") || undefined)
          ? intake
          : undefined
      }
      complete={complete}
      navigate={navigate}
      analysis={path === "/analysis"}
      report={path === "/report"}
      consultation={path === "/consultation"}
      studio={path === "/studio"}
    />
  ) : (
    <HeroSection complete={complete} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
