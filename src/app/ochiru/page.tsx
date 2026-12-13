import type { Metadata, Viewport } from "next";
import { DotGothic16 } from "next/font/google";
import OchiruGame from "@/components/OchiruGame";
import "./ochiru.css";

const pixel = DotGothic16({ weight: "400", subsets: ["latin"], variable: "--oc-font" });

export const metadata: Metadata = {
  title: "落ちる Ochiru",
  description: "Practise JLPT N5 Japanese vocabulary by typing.",
};

export const viewport: Viewport = {
  themeColor: "#1a1430",
};

export default function Ochiru() {
  return (
    <main className={pixel.variable}>
      <OchiruGame />
    </main>
  );
}
