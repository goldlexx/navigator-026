/* Exact pure-JS implementation of the official Snowball Russian stemming algorithm
   (BSD-3-Clause algorithm by Martin Porter / Snowball project).
   Optionally accepts a compact pymorphy3-derived irregular lemmaMap for fleeting-vowel
   and suppletive Russian forms (e.g. замок/замки, молоток/молотки, ковер/ковры). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SnowballRu = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const VOWELS = /[аеиоуыэюя]/;
  const PERFECTIVE_GERUND = /((?:ив|ивши|ившись|ыв|ывши|ывшись)|([ая])(?:в|вши|вшись))$/;
  const ADJECTIVE = /(ее|ие|ые|ое|ими|ыми|ей|ий|ый|ой|ем|им|ым|ом|его|ого|ему|ому|их|ых|ую|юю|ая|яя|ою|ею)$/;
  const PARTICIPLE = /((?:ивш|ывш|ующ)|([ая])(?:ем|нн|вш|ющ|щ))$/;
  const REFLEXIVE = /(ся|сь)$/;
  const VERB = /((?:ила|ыла|ена|ейте|уйте|ите|или|ыли|ей|уй|ил|ыл|им|ым|ен|ило|ыло|ено|ят|ует|уют|ит|ыт|ены|ить|ыть|ишь|ую|ю)|([ая])(?:ла|на|ете|йте|ли|й|л|ем|н|ло|но|ет|ют|ны|ть|ешь|нно))$/;
  const NOUN = /(а|ев|ов|ие|ье|е|иями|ями|ами|еи|ии|и|ией|ей|ой|ий|й|иям|ям|ием|ем|ам|ом|о|у|ах|иях|ях|ы|ь|ию|ью|ю|ия|ья|я)$/;
  const SUPERLATIVE = /(ейше|ейш)$/;
  const DERIVATIONAL = /[^аеиоуыэюя][аеиоуыэюя]+[^аеиоуыэюя]+[аеиоуыэюя].*(?:ость|ост)?$/;
  const OST = /(ость|ост)$/;

  function findRegions(word) {
    let rv = word.length;
    for (let i = 0; i < word.length; i++) {
      if (VOWELS.test(word[i])) {
        rv = i + 1;
        break;
      }
    }
    let r1 = word.length;
    for (let i = 1; i < word.length; i++) {
      if (!VOWELS.test(word[i]) && VOWELS.test(word[i - 1])) {
        r1 = i + 1;
        break;
      }
    }
    let r2 = word.length;
    for (let i = r1 + 1; i < word.length; i++) {
      if (!VOWELS.test(word[i]) && VOWELS.test(word[i - 1])) {
        r2 = i + 1;
        break;
      }
    }
    return { rv, r1, r2 };
  }

  function stripSuffix(str, re, keepGroup2) {
    const m = re.exec(str);
    if (!m) return null;
    if (keepGroup2 && m[2]) {
      return str.slice(0, m.index) + m[2];
    }
    return str.slice(0, m.index);
  }

  function stem(raw) {
    let word = String(raw || "").toLowerCase().replace(/ё/g, "е");
    if (word.length < 3 || !/^[а-я]+$/.test(word)) return word;

    const { rv, r2 } = findRegions(word);
    if (rv >= word.length) return word;

    const head = word.slice(0, rv);
    let rest = word.slice(rv);

    // Step 1
    let temp = stripSuffix(rest, PERFECTIVE_GERUND, true);
    if (temp !== null) {
      rest = temp;
    } else {
      temp = stripSuffix(rest, REFLEXIVE, false);
      if (temp !== null) rest = temp;

      temp = stripSuffix(rest, ADJECTIVE, false);
      if (temp !== null) {
        rest = temp;
        const part = stripSuffix(rest, PARTICIPLE, true);
        if (part !== null) rest = part;
      } else {
        temp = stripSuffix(rest, VERB, true);
        if (temp !== null) {
          rest = temp;
        } else {
          temp = stripSuffix(rest, NOUN, false);
          if (temp !== null) rest = temp;
        }
      }
    }

    // Step 2
    if (rest.endsWith("и")) rest = rest.slice(0, -1);

    // Step 3: DERIVATIONAL (in R2)
    const fullAfter12 = head + rest;
    if (r2 < fullAfter12.length) {
      const r2Tail = fullAfter12.slice(r2);
      const mOst = OST.exec(r2Tail);
      if (mOst && mOst.index + mOst[0].length === r2Tail.length) {
        if (DERIVATIONAL.test(head + rest)) {
          // Only strip if the suffix lies completely inside R2
          if (rest.length >= mOst[0].length && r2 <= fullAfter12.length - mOst[0].length) {
            rest = rest.slice(0, -mOst[0].length);
          }
        }
      }
    }

    // Step 4
    if (rest.endsWith("нн")) {
      rest = rest.slice(0, -1);
    } else {
      const sup = stripSuffix(rest, SUPERLATIVE, false);
      if (sup !== null) {
        rest = sup;
        if (rest.endsWith("нн")) rest = rest.slice(0, -1);
      } else if (rest.endsWith("ь")) {
        rest = rest.slice(0, -1);
      }
    }

    return head + rest;
  }

  function createNormalizer(lemmaMap) {
    const map = lemmaMap && typeof lemmaMap === "object" ? lemmaMap : null;
    const hasOwn = Object.prototype.hasOwnProperty;
    return function normalizeRu(token) {
      const w = String(token || "").toLowerCase().replace(/ё/g, "е");
      if (w.length < 3 || !/^[а-я]+$/.test(w)) return w;
      if (map && hasOwn.call(map, w)) {
        return stem(map[w]);
      }
      return stem(w);
    };
  }

  return { stem, createNormalizer };
});
