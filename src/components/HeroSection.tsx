import { useState } from "react";
import ScreeningDialog, { type OnComplete } from "./ScreeningDialog";
import Navbar from "./Navbar";
import { BackgroundTitle } from "./BackgroundTitle";
import ParticleEye from "./ParticleEye";
export default function HeroSection({ complete }: { complete: OnComplete }) {
  const [open, setOpen] = useState(false);
  return (
    <main className="home relative overflow-hidden">
      <Navbar start={() => setOpen(true)} />
      <BackgroundTitle text="RETINAX" />
      {open ? (
        <ScreeningDialog complete={complete} close={() => setOpen(false)} />
      ) : (
        <ParticleEye />
      )}
      <footer className="flex justify-between items-end">
        <h1>
          See beyond
          <br />
          the surface.
        </h1>
        <p>
          Explainable AI for accessible
          <br />
          retinal screening.
        </p>
      </footer>
    </main>
  );
}
