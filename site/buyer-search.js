/* Presentation of the catalog engine for Navigator 026 V9.4.
   Adds map-block/department aliases and robust, typo-tolerant service intent matching
   without fabricating unverified products or routes. */
(function () {
  const HOMOGLYPHS = {
    a: "а", c: "с", e: "е", k: "к", m: "м", o: "о",
    p: "р", t: "т", x: "х", y: "у", b: "в", h: "н",
  };

  const DEPT_ALIASES = {
    "стройматериалы": [1],
    "строительные материалы": [1],
    "столярные изделия": [2],
    "двери": [2],
    "окна и двери": [2],
    "электротовары": [3],
    "электрика": [3],
    "инструменты": [4],
    "инструмент": [4],
    "напольные покрытия": [5],
    "напольные": [5],
    "плитка": [6],
    "сантехника": [7],
    "водоснабжение": [8],
    "сад": [9],
    "скобяные изделия": [10],
    "скобяные": [10],
    "краски": [11],
    "декор": [12],
    "освещение": [13],
    "хранение": [14],
    "товары для уборки": [14, 11],
    "кухни": [15],
  };

  const SERVICE_PREFIXES = [
    /^как\s+(?:найти|пройти(?:\s+к|\s+до)?|дойти(?:\s+до)?)\s+/,
    /^где\s+(?:находится|находятся|тут|здесь|у\s+вас)?\s*/,
    /^подскажите\s+(?:где)?\s*/,
    /^нужен\s+/,
    /^нужна\s+/,
    /^нужны\s+/,
    /^мне\s+нуж(?:ен|на|ны)\s+/,
    /^хочу\s+/,
    /^можно\s+ли\s+/,
    /^есть\s+ли\s+/,
  ];

  // Words that indicate the shopper wants a retail PRODUCT rather than a store service.
  const PRODUCT_BLOCK_WORDS = [
    "ершик", "бумага", "держатель", "газлифт", "мебел", "средств", "жидкост",
    "дачн", "био", "освежит", "заглушк", "подставк", "креплени", "шкаф",
    "щетк", "ведро", "швабр", "табличк", "наклейк", "знак",
  ];

  function fixMixed(str) {
    return String(str || "").replace(/[a-zа-яё]+/gi, word =>
      /[а-яё]/i.test(word) && /[a-z]/i.test(word)
        ? word.toLowerCase().replace(/[acekmoptxybh]/g, c => HOMOGLYPHS[c])
        : word
    );
  }

  function cleanServiceQuery(raw) {
    let s = NavigatorSearch.norm(fixMixed(raw)).replace(/\./g, " ").replace(/\s+/g, " ").trim();
    for (const re of SERVICE_PREFIXES) s = s.replace(re, "").trim();
    return s;
  }

  function dist1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    return NavigatorSearch.dist(a, b) === 1;
  }

  function matchServices(rawQuery, services) {
    if (!services || !services.length) return [];
    const baseRaw = String(rawQuery || "").trim();
    if (!baseRaw || /^\d+$/.test(baseRaw.replace(/[\s\-‐‑–]/g, ""))) return [];

    const variants = [cleanServiceQuery(baseRaw)];
    if (/^[a-z\s\[\];',.]+$/i.test(baseRaw) && baseRaw.length >= 3) {
      variants.push(cleanServiceQuery(NavigatorSearch.layout(baseRaw.toLowerCase())));
    }

    const qTokens = NavigatorSearch.tokens(variants[0]);
    if (qTokens.some(t => PRODUCT_BLOCK_WORDS.some(pw => t.startsWith(pw)))) return [];

    const matched = new Map();
    const add = (svc, score) => {
      const prev = matched.get(svc.id);
      if (!prev || score > prev.score) matched.set(svc.id, { svc, score });
    };

    for (const intent of variants) {
      if (!intent) continue;
      const singleWord = !intent.includes(" ");
      for (const service of services) {
        const phrases = [...(service.aliases || []), service.name].map(p => NavigatorSearch.norm(p)).filter(Boolean);
        for (const alias of phrases) {
          if (alias === intent) {
            add(service, 100);
          } else if (intent.length >= 4 && alias.startsWith(intent)) {
            add(service, 85);
          } else if (intent.length >= 5 && alias.length >= 5 && intent.includes(" ") && intent.includes(alias)) {
            // Only match multi-word queries containing full multi-word/distinct service alias when no product blocker matched
            if (alias.includes(" ") || alias.length >= 6) add(service, 70);
          } else if (singleWord && intent.length >= 4 && !alias.includes(" ") && alias.length >= 4 && dist1(intent, alias)) {
            add(service, 60);
          }
        }
      }
      if (matched.size) break;
    }

    return [...matched.values()]
      .sort((a, b) => b.score - a.score || (a.svc.floor || 9) - (b.svc.floor || 9))
      .map(x => x.svc);
  }

  function resolveDepartmentIds(term, departments) {
    if (DEPT_ALIASES[term]) {
      return DEPT_ALIASES[term].filter(id => departments[id]);
    }
    return Object.entries(departments)
      .filter(([, label]) => NavigatorSearch.norm(label) === term)
      .map(([id]) => Number(id));
  }

  self.BuyerSearch = {
    matchServices,
    run(engine, query, departments) {
      const base = engine.search(query, 200);
      if (base.type.startsWith("exact")) return base;
      const term = NavigatorSearch.norm(query);
      const departmentIds = resolveDepartmentIds(term, departments);
      const semantic = base.type === "products" ? [] : base.items || [];
      const classified = term.length >= 3 && !departmentIds.length
        ? engine.findCatalogGroups(query, 150).items : [];
      const byDepartment = departmentIds.length
        ? departmentIds.flatMap(id => engine.listSubgroups(id)) : [];
      const candidates = departmentIds.length
        ? [
            ...byDepartment,
            ...semantic.filter(item => departmentIds.includes(item.dept)),
          ]
        : [...semantic, ...classified, ...(semantic.length || classified.length ? [] : base.items || [])];
      const unique = new Map();
      for (const item of candidates) {
        const key = item.dept + "|" + NavigatorSearch.norm(item.label || item.name);
        if (!unique.has(key)) unique.set(key, item);
      }

      const hasAddress = item => (item.locations?.length || 0) + (item.otherLocations?.length || 0) +
        (item.peripheryLocations?.length || 0) + (item.expoLocations?.length || 0) > 0;
      const groups = [
        ...[...unique.values()].filter(hasAddress),
        ...[...unique.values()].filter(item => !hasAddress(item)),
      ];
      if (NavigatorSearch.tokens(term).length === 1 && semantic.length > 6 && !departmentIds.length) {
        const represented = new Set(groups.slice(0, 6).map(item => item.dept));
        const diverseIndex = groups.findIndex((item, index) => index >= 6 && index < semantic.length &&
          !represented.has(item.dept));
        if (diverseIndex !== -1) groups.splice(5, 0, ...groups.splice(diverseIndex, 1));
      }

      const items = groups.map(({ id, name, label, dept, department, locations, otherLocations,
        expoLocations, peripheryLocations, navigation, kind }) => ({
        id, name, label, dept, department, locations, otherLocations, expoLocations,
        peripheryLocations, navigation, kind,
      }));
      return { type: "suggestions", total: items.length, items };
    },
  };
})();
