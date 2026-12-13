"use client";

import { useEffect, useRef } from "react";
import { startGame } from "@/ochiru/game";

export default function OchiruGame() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    return startGame(ref.current);
  }, []);

  return <div ref={ref} className="oc-root" />;
}
