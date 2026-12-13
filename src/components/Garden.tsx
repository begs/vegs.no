"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Ambience } from "@/lib/ambience";
import { startGarden } from "@/lib/garden";

const VOLUME_KEY = "vegs.volume";
const DEFAULT_VOLUME = 0.9;

export default function Garden() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambienceRef = useRef<Ambience | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);

  useEffect(() => {
    if (!canvasRef.current) return;
    const stop = startGarden(canvasRef.current, {
      onBloom: (x, y) => ambienceRef.current?.bloom(x, y) ?? false,
      onPlant: (x, y) => ambienceRef.current?.plant(x, y),
      onScatter: (x, y) => ambienceRef.current?.scatter(x, y),
    });
    return () => {
      stop();
      ambienceRef.current?.dispose();
      ambienceRef.current = null;
    };
  }, []);

  const toggle = useCallback(() => {
    if (!ambienceRef.current) {
      ambienceRef.current = new Ambience();
      const stored = Number.parseFloat(localStorage.getItem(VOLUME_KEY) ?? "");
      const v = Number.isFinite(stored) ? stored : DEFAULT_VOLUME;
      ambienceRef.current.setVolume(v);
      setVolume(v);
    }
    const on = !ambienceRef.current.playing;
    if (on) ambienceRef.current.start();
    else ambienceRef.current.stop();
    setSoundOn(on);
  }, []);

  // "S" toggles sound (ignored with modifier keys, so Cmd+S etc. still work).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "s" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const changeVolume = (v: number) => {
    setVolume(v);
    ambienceRef.current?.setVolume(v);
    localStorage.setItem(VOLUME_KEY, String(v));
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className="garden"
        aria-label="An animated garden of light that responds to your cursor"
      />
      {/* Stop pointer events here so using the controls doesn't plant flowers. */}
      <div className="sound-controls" data-on={soundOn} onPointerDown={(e) => e.stopPropagation()}>
        <input
          type="range"
          className="volume"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => changeVolume(Number(e.target.value))}
          aria-label="Volume"
          tabIndex={soundOn ? 0 : -1}
          aria-hidden={!soundOn}
        />
        <button
          type="button"
          className="sound-toggle"
          aria-pressed={soundOn}
          aria-label={soundOn ? "Turn ambient sound off" : "Turn ambient sound on"}
          aria-keyshortcuts="S"
          title={soundOn ? "Sound off (S)" : "Rain ambience (S)"}
          onClick={toggle}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
            {soundOn ? (
              <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M15.5 9a4.5 4.5 0 0 1 0 6" />
                <path d="M18 6.5a8 8 0 0 1 0 11" />
              </g>
            ) : (
              <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M16 9.5l5 5M21 9.5l-5 5" />
              </g>
            )}
          </svg>
        </button>
      </div>
    </>
  );
}
