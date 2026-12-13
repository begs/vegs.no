/**
 * 落ちる Ochiru — a typing game for practising Japanese vocabulary.
 *
 * Yokai drift out of the fog along a shrine path, each carrying a prompt (an
 * English word, a picture, or kanji). Type the Japanese reading in romaji to
 * strike them; finish the word and they shatter and fall.
 */
import { hasKanji, N5, type Word } from "./words";
import { matchWord, romajiToKana, toHiragana } from "./romaji";
import { Sfx } from "./sfx";
import { ENEMY_KINDS, World, type EnemyModel } from "./world";

export type Mode = "english" | "picture" | "kanji" | "mixed";
type PromptKind = "english" | "picture" | "kanji";

const MODES: { id: Mode; label: string; jp: string; blurb: string }[] = [
  { id: "english", label: "English", jp: "英語", blurb: "water → mizu" },
  { id: "picture", label: "Pictures", jp: "絵", blurb: "💧 → mizu" },
  { id: "kanji", label: "Kanji", jp: "漢字", blurb: "水 → mizu" },
  { id: "mixed", label: "Mixed", jp: "全部", blurb: "all of the above" },
];

const LIVES = 5;
const SPAWN_DIST = 24;
const ATTACK_DIST = 1.7;
const WALK_SPEED = 1.1;
/** Chance that a spawn is a life-giving golden spirit, while a life is missing. */
const GOLDEN_CHANCE = 0.15;

interface Enemy {
  word: Word;
  prompt: { kind: PromptKind; text: string };
  model: EnemyModel;
  dist: number;
  x: number;
  speed: number;
  /** Reading the player is currently typing towards (for display). */
  reading: string;
  kanaDone: number;
  hinted: boolean;
  /** A lucky golden spirit: defeating it restores a life. */
  golden: boolean;
  el: HTMLDivElement;
  kanaEl: HTMLDivElement;
}

interface Stats {
  score: number;
  kills: number;
  combo: number;
  bestCombo: number;
  hits: number;
  misses: number;
  level: number;
  missed: Word[];
}

const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement) {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.appendChild(e);
  return e;
}

export function startGame(root: HTMLElement): () => void {
  const canvas = el("canvas", "oc-canvas", root);
  const labels = el("div", "oc-labels", root);
  const hud = el("div", "oc-hud", root);
  const inputLine = el("div", "oc-input", root);
  const screen = el("div", "oc-screen", root);
  const toast = el("div", "oc-toast", root);

  const world = new World(canvas);
  const sfx = new Sfx();

  let state: "title" | "playing" | "paused" | "over" = "title";
  let mode: Mode = "mixed";
  /** Practice: infinite lives, and difficulty eases off when you get hit. */
  let practice = false;
  /** Kills counting towards the next level (reset back a level on hits in practice). */
  let levelKills = 0;
  let enemies: Enemy[] = [];
  let target: Enemy | null = null;
  let buffer = "";
  let lives = LIVES;
  let spawnClock = 0;
  let stats: Stats = newStats();
  let toastTimer = 0;

  function newStats(): Stats {
    return { score: 0, kills: 0, combo: 0, bestCombo: 0, hits: 0, misses: 0, level: 1, missed: [] };
  }

  // Difficulty -----------------------------------------------------------------

  const difficulty = () => {
    const l = stats.level;
    return {
      spawnEvery: Math.max(1.3, 3.6 - l * 0.25),
      approachTime: Math.max(7, 16 - l * 0.9),
      maxAlive: Math.min(6, 2 + Math.floor(l / 2)),
    };
  };

  // Words ----------------------------------------------------------------------

  const pool = () => {
    if (mode === "picture") return N5.filter((w) => w.pic);
    if (mode === "kanji") return N5.filter(hasKanji);
    return N5;
  };

  const promptFor = (w: Word): Enemy["prompt"] => {
    const kinds: PromptKind[] =
      mode === "mixed"
        ? (["english", w.pic && "picture", hasKanji(w) && "kanji"].filter(Boolean) as PromptKind[])
        : [mode];
    const kind = pick(kinds);
    return { kind, text: kind === "english" ? w.en : kind === "picture" ? w.pic! : w.jp };
  };

  const firstKana = (w: Word) => toHiragana(w.kana[0])[0];

  const spawn = () => {
    // Avoid words that look alike on screen: no duplicates, no shared first kana.
    const taken = new Set(enemies.map((e) => firstKana(e.word)));
    const choices = pool().filter((w) => !taken.has(firstKana(w)));
    if (!choices.length) return;
    const word = pick(choices);

    // Spread enemies across the path.
    let x = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = rand(-2.4, 2.4);
      if (enemies.every((e) => Math.abs(e.x - x) > 1.1 || Math.abs(e.dist - SPAWN_DIST) > 6)) break;
    }

    // Now and then, when a life is missing, a golden spirit appears instead.
    const golden =
      !practice && lives < LIVES && !enemies.some((e) => e.golden) && Math.random() < GOLDEN_CHANCE;
    const node = el("div", golden ? "oc-label oc-golden" : "oc-label", labels);
    const prompt = promptFor(word);
    const p = el("div", `oc-prompt oc-prompt-${prompt.kind}`, node);
    p.textContent = prompt.text;
    const kanaEl = el("div", "oc-kana", node);

    const e: Enemy = {
      word,
      prompt,
      model: world.makeEnemy(pick(ENEMY_KINDS), golden),
      dist: SPAWN_DIST,
      x,
      // Golden spirits move a little faster: grab them while you can.
      speed: ((SPAWN_DIST - ATTACK_DIST) / (difficulty().approachTime * rand(0.9, 1.15))) * (golden ? 1.25 : 1),
      reading: word.kana[0],
      kanaDone: 0,
      hinted: false,
      golden,
      el: node,
      kanaEl,
    };
    enemies.push(e);
    renderKana(e);
  };

  const renderKana = (e: Enemy) => {
    const kana = e.reading;
    const done = kana.slice(0, e.kanaDone);
    const rest = kana.slice(e.kanaDone);
    const restText = e.hinted ? rest : "・".repeat([...rest].length);
    e.kanaEl.innerHTML = `<span class="oc-done">${esc(done)}</span><span class="oc-rest${e.hinted ? " oc-hint" : ""}">${esc(restText)}</span>`;
  };

  const removeEnemy = (e: Enemy) => {
    enemies = enemies.filter((x) => x !== e);
    world.removeEnemy(e.model); // no-op if it already shattered
    e.el.remove();
    if (target === e) {
      target = null;
      buffer = "";
    }
  };

  const reveal = (e: Enemy, kind: "good" | "bad") => {
    const pos = { x: 0, y: 0 };
    world.project(e.model, pos);
    const r = el("div", `oc-reveal oc-reveal-${kind}`, labels);
    const jp = e.word.jp !== e.word.kana[0] ? `<b>${esc(e.word.jp)}</b> ` : "";
    r.innerHTML = `${jp}<span>${esc(e.word.kana[0])}</span><em>${esc(e.word.en)}</em>`;
    r.style.left = `${Math.min(window.innerWidth - 120, Math.max(120, pos.x))}px`;
    r.style.top = `${Math.max(80, pos.y)}px`;
    window.setTimeout(() => r.remove(), kind === "bad" ? 2600 : 1800);
  };

  // Typing ---------------------------------------------------------------------

  const setTarget = (e: Enemy | null) => {
    if (target && target !== e) {
      target.el.classList.remove("oc-target");
      target.kanaDone = 0;
      target.reading = target.word.kana[0];
      renderKana(target);
    }
    target = e;
    e?.el.classList.add("oc-target");
  };

  const typeKey = (key: string) => {
    const next = buffer + key;

    // Keep typing at the current target if the key fits.
    if (target) {
      const m = matchWord(target.word.kana, next);
      if (m.valid) return advance(target, next, m);
    }
    // Otherwise, switch to the closest enemy the whole input fits (lossless).
    const candidates = enemies
      .filter((e) => e !== target && e.dist < SPAWN_DIST - 2)
      .map((e) => ({ e, m: matchWord(e.word.kana, next) }))
      .filter((c) => c.m.valid)
      .sort((a, b) => a.e.dist - b.e.dist);
    if (candidates.length) {
      setTarget(candidates[0].e);
      return advance(candidates[0].e, next, candidates[0].m);
    }

    // A miss.
    stats.misses++;
    stats.combo = 0;
    sfx.miss();
    inputLine.classList.remove("oc-shake");
    void inputLine.offsetWidth;
    inputLine.classList.add("oc-shake");
  };

  const advance = (e: Enemy, next: string, m: ReturnType<typeof matchWord>) => {
    buffer = next;
    stats.hits++;
    e.reading = m.reading;
    e.kanaDone = m.kanaDone;
    e.dist = Math.min(SPAWN_DIST, e.dist + 0.35); // knockback
    world.hit(e.model);
    sfx.key(m.kanaDone / [...m.reading].length);
    renderKana(e);
    if (m.done) kill(e);
  };

  const kill = (e: Enemy) => {
    stats.kills++;
    stats.combo++;
    stats.bestCombo = Math.max(stats.bestCombo, stats.combo);
    const kanaLen = [...e.reading].length;
    const points = Math.round(10 * (2 + kanaLen) * (1 + Math.min(stats.combo, 20) * 0.1) * (e.hinted ? 0.5 : 1));
    stats.score += points;
    sfx.kill();
    world.shatter(e.model, 1);
    reveal(e, "good");
    removeEnemy(e);
    if (e.golden) {
      lives = Math.min(LIVES, lives + 1);
      sfx.lifeUp();
      purge();
      showToast("+1 命  life restored · path cleared", 1800);
    }

    levelKills++;
    const level = 1 + Math.floor(levelKills / 8);
    if (level > stats.level) {
      stats.level = level;
      sfx.levelUp();
      showToast(`Level ${level}`, 1600);
    }
  };

  /**
   * Catching a golden spirit clears every other spirit on the path. Their
   * answers are still shown (for learning), but they don't count as kills.
   */
  const purge = () => {
    const others = [...enemies];
    if (!others.length) return;
    sfx.purge();
    world.flash(0.9, [1, 0.85, 0.45]);
    world.shake(0.12);
    for (const o of others) {
      world.shatter(o.model, 1.5);
      reveal(o, "good");
      removeEnemy(o);
    }
    spawnClock = Math.max(spawnClock, 2.5); // a moment to breathe
  };

  /** A golden spirit got away: no damage, but the word goes on the review list. */
  const escape = (e: Enemy) => {
    if (!stats.missed.includes(e.word)) stats.missed.push(e.word);
    world.shatter(e.model, -0.5);
    reveal(e, "bad");
    removeEnemy(e);
  };

  const hurt = (e: Enemy) => {
    stats.combo = 0;
    if (practice) {
      // No lives lost; instead ease back one level.
      if (stats.level > 1) {
        stats.level--;
        levelKills = (stats.level - 1) * 8;
        showToast(`Level ${stats.level}`, 1200);
      }
    } else {
      lives--;
    }
    if (!stats.missed.includes(e.word)) stats.missed.push(e.word);
    sfx.hurt();
    world.shake(0.25);
    world.flash(1);
    world.shatter(e.model, -0.5);
    reveal(e, "bad");
    removeEnemy(e);
    if (lives <= 0) gameOver();
  };

  const hint = () => {
    const e = target ?? [...enemies].sort((a, b) => a.dist - b.dist)[0];
    if (!e || e.hinted) return;
    e.hinted = true;
    renderKana(e);
    sfx.select();
  };

  // Screens --------------------------------------------------------------------

  const showToast = (text: string, ms = 2600) => {
    toast.textContent = text;
    toast.classList.add("oc-show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("oc-show"), ms);
  };

  const renderTitle = () => {
    screen.className = "oc-screen oc-show";
    screen.innerHTML = `
      <div class="oc-title">
        <h1>落ちる</h1>
        <p class="oc-sub">OCHIRU · JLPT N5</p>
        <div class="oc-modes">
          ${MODES.map(
            (m, i) => `
            <button type="button" data-mode="${m.id}" class="${m.id === mode ? "oc-on" : ""}">
              <span class="oc-key">${i + 1}</span>
              <span class="oc-jp">${m.jp}</span>
              <span>${m.label}</span>
              <small>${esc(m.blurb)}</small>
            </button>`,
          ).join("")}
        </div>
        <button type="button" class="oc-practice${practice ? " oc-on" : ""}" data-practice>
          <span class="oc-key">P</span> 練習 Practice
          <b>${practice ? "ON · ∞ lives" : "OFF"}</b>
        </button>
        <p class="oc-start">Press <kbd>Enter</kbd> to begin</p>
        <div class="oc-help">
          <p>Spirits drift out of the fog carrying a word. Type its Japanese reading in romaji
          — <code>mizu</code> becomes <code>みず</code> — and it falls.</p>
          <p><kbd>Backspace</kbd> let go of target · <kbd>Tab</kbd> hint (half points) ·
          <kbd>Esc</kbd> pause · <kbd>Shift</kbd>+<kbd>M</kbd> mute</p>
          <p>Catch a golden spirit <span class="oc-gold">+命</span> to win back a life and clear the path.</p>
        </div>
      </div>`;
    screen.querySelector<HTMLButtonElement>("button[data-practice]")!.onclick = () => {
      sfx.unlock();
      togglePractice();
    };
    screen.querySelectorAll<HTMLButtonElement>("button[data-mode]").forEach((b) => {
      b.onclick = () => {
        sfx.unlock();
        mode = b.dataset.mode as Mode;
        sfx.select();
        renderTitle();
      };
    });
  };

  const togglePractice = () => {
    practice = !practice;
    sfx.select();
    renderTitle();
  };

  const renderPause = () => {
    screen.className = "oc-screen oc-show oc-dim";
    screen.innerHTML = `
      <div class="oc-panel">
        <h2>一時停止</h2>
        <p class="oc-sub">PAUSED</p>
        <p><kbd>Esc</kbd> resume · <kbd>Q</kbd> ${practice ? "finish and see results" : "quit to title"}</p>
      </div>`;
  };

  const gameOver = () => {
    state = "over";
    const acc = stats.hits + stats.misses ? Math.round((100 * stats.hits) / (stats.hits + stats.misses)) : 100;
    screen.className = "oc-screen oc-show oc-dim";
    screen.innerHTML = `
      <div class="oc-panel">
        ${practice ? `<h2>お疲れ様</h2><p class="oc-sub">PRACTICE DONE</p>` : `<h2>落ちた</h2><p class="oc-sub">YOU FELL</p>`}
        <dl class="oc-stats">
          <div><dt>Score</dt><dd>${stats.score}</dd></div>
          <div><dt>Defeated</dt><dd>${stats.kills}</dd></div>
          <div><dt>Accuracy</dt><dd>${acc}%</dd></div>
          <div><dt>Best combo</dt><dd>${stats.bestCombo}</dd></div>
          <div><dt>Level</dt><dd>${stats.level}</dd></div>
        </dl>
        ${
          stats.missed.length
            ? `<h3>Words to review</h3><ul class="oc-review">${stats.missed
                .map(
                  (w) =>
                    `<li><b>${esc(w.jp)}</b><span>${w.kana[0] === w.jp ? "" : esc(w.kana.join(" / "))}</span><em>${esc(w.en)}</em></li>`,
                )
                .join("")}</ul>`
            : ""
        }
        <p><kbd>Enter</kbd> try again · <kbd>Esc</kbd> title</p>
      </div>`;
    for (const e of [...enemies]) removeEnemy(e);
  };

  const startRun = () => {
    for (const e of [...enemies]) removeEnemy(e);
    stats = newStats();
    levelKills = 0;
    lives = LIVES;
    buffer = "";
    target = null;
    spawnClock = 1.5;
    state = "playing";
    screen.className = "oc-screen";
    screen.innerHTML = "";
  };

  let hudCache = "";
  let inputCache = "";
  const renderHud = () => {
    const hearts = practice ? "∞" : "●".repeat(lives) + "○".repeat(Math.max(0, LIVES - lives));
    const hudHtml =
      state === "title"
        ? ""
        : `<div class="oc-score">${stats.score.toString().padStart(6, "0")}</div>
           <div class="oc-combo${stats.combo > 1 ? " oc-show" : ""}">${stats.combo} combo</div>
           <div class="oc-lives" aria-label="${lives} lives">${hearts}</div>
           <div class="oc-level">Lv ${stats.level} · ${MODES.find((m) => m.id === mode)!.label}${practice ? " · Practice (Esc, Q to finish)" : ""}${sfx.muted ? " · muted" : ""}</div>`;
    if (hudHtml !== hudCache) hud.innerHTML = hudCache = hudHtml;
    const kana = romajiToKana(buffer);
    const inputHtml = state === "playing" && buffer ? `<span>${esc(kana)}</span><small>${esc(buffer)}</small>` : "";
    if (inputHtml !== inputCache) inputLine.innerHTML = inputCache = inputHtml;
  };

  // Input ------------------------------------------------------------------------

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.isComposing || e.key === "Process") {
      showToast("Switch off Japanese input (IME): type romaji and the game turns it into kana.", 4000);
      return;
    }
    const key = e.key;
    sfx.unlock();

    if (state === "title") {
      const idx = ["1", "2", "3", "4"].indexOf(key);
      if (key === "p" || key === "P") {
        togglePractice();
      } else if (idx >= 0) {
        mode = MODES[idx].id;
        sfx.select();
        renderTitle();
      } else if (key === "ArrowLeft" || key === "ArrowRight") {
        const i = MODES.findIndex((m) => m.id === mode);
        mode = MODES[(i + (key === "ArrowLeft" ? -1 : 1) + MODES.length) % MODES.length].id;
        sfx.select();
        renderTitle();
      } else if (key === "Enter" || key === " ") {
        e.preventDefault();
        startRun();
      }
      return;
    }

    if (state === "over") {
      if (key === "Enter") startRun();
      else if (key === "Escape") {
        state = "title";
        renderTitle();
      }
      return;
    }

    if (state === "paused") {
      if (key === "Escape") {
        state = "playing";
        screen.className = "oc-screen";
      } else if (key === "q" || key === "Q") {
        if (practice) {
          gameOver(); // shows the results and the words to review
        } else {
          for (const en of [...enemies]) removeEnemy(en);
          state = "title";
          renderTitle();
        }
      }
      return;
    }

    // Playing.
    if (key === "Escape") {
      state = "paused";
      renderPause();
    } else if (key === "Tab") {
      e.preventDefault();
      hint();
    } else if (key === "Backspace") {
      e.preventDefault();
      setTarget(null);
      buffer = "";
    } else if (key === "M" && e.shiftKey) {
      // Shift+M mutes, so plain "m" stays free for typing.
      showToast(sfx.toggleMute() ? "Sound off" : "Sound on", 1200);
    } else if (/^[a-zA-Z'-]$/.test(key)) {
      e.preventDefault();
      typeKey(key.toLowerCase());
    }
  };

  const onVisibility = () => {
    if (document.hidden && state === "playing") {
      state = "paused";
      renderPause();
    }
  };

  const onResize = () => world.resize();

  window.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibility);

  // Loop ---------------------------------------------------------------------------

  let raf = 0;
  let last = performance.now();
  const pos = { x: 0, y: 0 };

  const frame = (now: number) => {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;

    const playing = state === "playing";
    world.update(playing ? dt : state === "paused" ? 0 : dt, playing ? WALK_SPEED : state === "paused" ? 0 : 0.5);

    if (playing) {
      const d = difficulty();
      spawnClock -= dt;
      if (spawnClock <= 0 && enemies.length < d.maxAlive) {
        spawn();
        spawnClock = d.spawnEvery * rand(0.8, 1.2);
      }
      for (const e of [...enemies]) {
        e.dist -= e.speed * dt;
        if (e.dist <= ATTACK_DIST) {
          if (e.golden) escape(e);
          else hurt(e);
        }
      }
    }

    // Place models and labels.
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const e of [...enemies].sort((a, b) => a.dist - b.dist)) {
      const x = e.x * Math.min(1, Math.max(0.45, e.dist / 10));
      world.animateEnemy(e.model, x, e.dist, playing ? dt : 0);
      if (!world.project(e.model, pos)) continue;
      const near = 1 - e.dist / SPAWN_DIST;
      const scale = 0.75 + near * 0.45;
      // Nearer labels keep their spot; farther ones are nudged up until they don't overlap.
      const w = e.el.offsetWidth * scale;
      const h = e.el.offsetHeight * scale;
      let y = pos.y;
      for (let guard = 0; guard < 8; guard++) {
        const hit = placed.find((r) => Math.abs(r.x - pos.x) < (r.w + w) / 2 + 4 && Math.abs(r.y - y) < (r.h + h) / 2 + 4);
        if (!hit) break;
        y = hit.y - (hit.h + h) / 2 - 6;
      }
      placed.push({ x: pos.x, y, w, h });
      e.el.style.transform = `translate(${pos.x}px, ${y}px) translate(-50%, -100%) scale(${scale})`;
      e.el.style.opacity = String(Math.min(1, (SPAWN_DIST - e.dist) / 4));
      e.el.style.zIndex = String(Math.round(100 - e.dist));
    }

    world.render();
    renderHud();
    raf = requestAnimationFrame(frame);
  };

  renderTitle();
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVisibility);
    window.clearTimeout(toastTimer);
    world.dispose();
    sfx.dispose();
    root.innerHTML = "";
  };
}
