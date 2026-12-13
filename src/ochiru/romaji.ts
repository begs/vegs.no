/**
 * Romaji input matching for kana words.
 *
 * Players type romaji on a normal keyboard. For each target word we check,
 * keystroke by keystroke, whether what they've typed so far can still become
 * a valid romanisation of the word — accepting the usual alternatives
 * (shi/si, tsu/tu, chi/ti, ji/zi, fu/hu, sha/sya, nn/n', doubled consonants
 * for っ, x/l-prefixed small kana, …).
 */

const UNITS: Record<string, string[]> = {
  あ: ["a"], い: ["i", "yi"], う: ["u", "wu", "whu"], え: ["e"], お: ["o"],
  か: ["ka", "ca"], き: ["ki"], く: ["ku", "cu", "qu"], け: ["ke"], こ: ["ko", "co"],
  さ: ["sa"], し: ["shi", "si", "ci"], す: ["su"], せ: ["se", "ce"], そ: ["so"],
  た: ["ta"], ち: ["chi", "ti"], つ: ["tsu", "tu"], て: ["te"], と: ["to"],
  な: ["na"], に: ["ni"], ぬ: ["nu"], ね: ["ne"], の: ["no"],
  は: ["ha"], ひ: ["hi"], ふ: ["fu", "hu"], へ: ["he"], ほ: ["ho"],
  ま: ["ma"], み: ["mi"], む: ["mu"], め: ["me"], も: ["mo"],
  や: ["ya"], ゆ: ["yu"], よ: ["yo"],
  ら: ["ra"], り: ["ri"], る: ["ru"], れ: ["re"], ろ: ["ro"],
  わ: ["wa"], を: ["wo", "o"],
  が: ["ga"], ぎ: ["gi"], ぐ: ["gu"], げ: ["ge"], ご: ["go"],
  ざ: ["za"], じ: ["ji", "zi"], ず: ["zu"], ぜ: ["ze"], ぞ: ["zo"],
  だ: ["da"], ぢ: ["di"], づ: ["du", "dzu"], で: ["de"], ど: ["do"],
  ば: ["ba"], び: ["bi"], ぶ: ["bu"], べ: ["be"], ぼ: ["bo"],
  ぱ: ["pa"], ぴ: ["pi"], ぷ: ["pu"], ぺ: ["pe"], ぽ: ["po"],
  ゔ: ["vu"],
  ぁ: ["xa", "la"], ぃ: ["xi", "li"], ぅ: ["xu", "lu"], ぇ: ["xe", "le"], ぉ: ["xo", "lo"],
  ゃ: ["xya", "lya"], ゅ: ["xyu", "lyu"], ょ: ["xyo", "lyo"],
  っ: ["xtu", "ltu", "xtsu", "ltsu"],
  ー: ["-"],
};

// Two-kana combinations with their own spellings.
const YOON: Record<string, string[]> = {};
const addYoon = (base: string, rows: Record<string, string[]>) => {
  for (const [small, spellings] of Object.entries(rows)) YOON[base + small] = spellings;
};
const yoonRow = (cons: string[]) => ({
  ゃ: cons.map((c) => c + "a"),
  ゅ: cons.map((c) => c + "u"),
  ょ: cons.map((c) => c + "o"),
});
addYoon("き", yoonRow(["ky"]));
addYoon("し", { ...yoonRow(["sh", "sy"]), ぇ: ["she", "sye"] });
addYoon("ち", { ...yoonRow(["ch", "ty", "cy"]), ぇ: ["che", "tye"] });
addYoon("に", yoonRow(["ny"]));
addYoon("ひ", yoonRow(["hy"]));
addYoon("み", yoonRow(["my"]));
addYoon("り", yoonRow(["ry"]));
addYoon("ぎ", yoonRow(["gy"]));
addYoon("じ", { ...yoonRow(["j", "jy", "zy"]), ぇ: ["je", "jye"] });
addYoon("ぢ", yoonRow(["dy"]));
addYoon("び", yoonRow(["by"]));
addYoon("ぴ", yoonRow(["py"]));
addYoon("ふ", { ぁ: ["fa"], ぃ: ["fi"], ぇ: ["fe"], ぉ: ["fo"] });
addYoon("て", { ぃ: ["thi"] });
addYoon("で", { ぃ: ["dhi"] });
addYoon("う", { ぃ: ["wi"], ぇ: ["we"] });
addYoon("ゔ", { ぁ: ["va"], ぃ: ["vi"], ぇ: ["ve"], ぉ: ["vo"] });

const VOWELS = "aiueo";

/** Katakana → hiragana (ー is kept). */
export function toHiragana(s: string) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export interface MatchState {
  /** The typed text can still become this word. */
  valid: boolean;
  /** The word is fully typed. */
  done: boolean;
  /** How many kana of the word are fully typed. */
  kanaDone: number;
}

/** Spellings available at kana position i: [spelling, kana consumed]. */
function options(kana: string, i: number): [string, number][] {
  const out: [string, number][] = [];
  const two = kana.slice(i, i + 2);
  for (const sp of YOON[two] ?? []) out.push([sp, 2]);
  const one = kana[i];

  if (one === "ん") {
    out.push(["nn", 1], ["n'", 1], ["xn", 1]);
    // A single "n" works before a consonant, or at the very end of the word.
    if (i + 1 >= kana.length) {
      out.push(["n", 1]);
    } else {
      const next = options(kana, i + 1).map(([sp]) => sp[0]);
      if (next.every((c) => !VOWELS.includes(c) && c !== "y" && c !== "'")) {
        out.push(["n", 1]);
      }
    }
    return out;
  }

  if (one === "っ") {
    // Double the next consonant: っか → kka, っち → cchi / tchi.
    for (const [sp, len] of options(kana, i + 1)) {
      const c = sp[0];
      if (!VOWELS.includes(c) && c !== "n" && c !== "-" && c !== "'") {
        out.push([c + sp, len + 1]);
        if (sp.startsWith("ch")) out.push(["t" + sp, len + 1]);
      }
    }
  }

  for (const sp of UNITS[one] ?? []) out.push([sp, 1]);
  return out;
}

/** Check typed romaji against one kana reading. */
export function matchReading(reading: string, typed: string): MatchState {
  const kana = toHiragana(reading);
  let best: MatchState = { valid: false, done: false, kanaDone: 0 };

  const better = (s: MatchState) => {
    if (!best.valid) return true;
    if (s.done !== best.done) return s.done;
    return s.kanaDone > best.kanaDone;
  };

  const walk = (i: number, j: number) => {
    if (j === typed.length) {
      const s = { valid: true, done: i === kana.length, kanaDone: i };
      if (better(s)) best = s;
      return;
    }
    if (i >= kana.length) return;
    const rest = typed.slice(j);
    for (const [sp, len] of options(kana, i)) {
      if (rest.startsWith(sp)) {
        walk(i + len, j + sp.length);
      } else if (sp.startsWith(rest)) {
        const s = { valid: true, done: false, kanaDone: i };
        if (better(s)) best = s;
      }
    }
  };

  walk(0, 0);
  return best;
}

/** Check typed romaji against any of a word's readings; returns the best. */
export function matchWord(readings: readonly string[], typed: string): MatchState & { reading: string } {
  let best = { valid: false, done: false, kanaDone: 0, reading: readings[0] };
  for (const r of readings) {
    const s = matchReading(r, typed);
    if (!s.valid) continue;
    if (!best.valid || (s.done && !best.done) || s.kanaDone > best.kanaDone) best = { ...s, reading: r };
  }
  return best;
}

/** Convert romaji to kana for display, leaving any unfinished tail as romaji. */
export function romajiToKana(typed: string): string {
  const flat: [string, string][] = [];
  for (const [k, sps] of Object.entries(YOON)) for (const sp of sps) flat.push([sp, k]);
  for (const [k, sps] of Object.entries(UNITS)) for (const sp of sps) flat.push([sp, k]);
  flat.push(["nn", "ん"], ["n'", "ん"]);
  flat.sort((a, b) => b[0].length - a[0].length);

  let out = "";
  let i = 0;
  while (i < typed.length) {
    const rest = typed.slice(i);
    const c = rest[0];
    if (rest.length > 1 && c === rest[1] && !VOWELS.includes(c) && c !== "n" && /[a-z]/.test(c)) {
      out += "っ";
      i += 1;
      continue;
    }
    if (c === "n" && rest.length > 1 && !VOWELS.includes(rest[1]) && rest[1] !== "y" && rest[1] !== "n" && rest[1] !== "'") {
      out += "ん";
      i += 1;
      continue;
    }
    const hit = flat.find(([sp]) => rest.startsWith(sp));
    if (hit) {
      out += hit[1];
      i += hit[0].length;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}
