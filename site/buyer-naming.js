/* Universal buyer-friendly naming & ERP contraction normalizer for Navigator 026.
 * Usable identically in Browser main thread, Web Worker, Node.js, and XLSX test mode.
 * Zero per-SKU hardcoding; names are derived strictly from actual SKU titles + taxonomy.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NavigatorBuyerNaming = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Privacy-safe official Russian subgroup taxonomy labels (no SKUs, prices, or stock).
  const OFFICIAL_SUBGROUP_LABELS = Object.freeze({
    "1:105": "Строительное оборудование",
    "1:110": "Сухие смеси",
    "1:115": "Строительные материалы",
    "1:120": "Канализация и водостоки",
    "1:125": "Кровельные системы",
    "1:130": "Гидроизоляция",
    "1:135": "Тепло- и шумоизоляция",
    "1:140": "Потолки и перегородки",
    "1:145": "Комплектующие для камина и дымохода",
    "1:150": "Фасадные системы",
    "1:155": "Элементы мощения",
    "1:160": "Ограждения",
    "2:210": "Входные двери и комплектующие",
    "2:215": "Окна и комплектующие",
    "2:216": "Оконная фурнитура",
    "2:225": "Межкомнатные двери и комплектующие",
    "2:230": "Комплектующие для лестниц",
    "2:240": "Рейки, бруски и доски",
    "2:250": "Строительные плиты",
    "2:255": "Террасы и ограждения",
    "2:260": "Мебельные детали",
    "2:265": "Отделка деревом",
    "2:270": "Отделка декоративными панелями",
    "3:305": "Розетки и выключатели",
    "3:310": "Кабель, гофра и кабель-канал",
    "3:315": "Электрощитовое оборудование",
    "3:325": "Безопасность и комфорт дома",
    "3:335": "Системы воздухообмена",
    "3:340": "Электрическое отопление",
    "3:345": "Климатическая техника",
    "3:350": "Тёплый пол и комплектующие",
    "3:355": "Полотенцесушители электрические",
    "4:410": "Ручной инструмент",
    "4:415": "Строительно-отделочный инструмент",
    "4:420": "Дрели, шуруповёрты и другой инструмент",
    "4:425": "Лобзики, циркулярные пилы и другой инструмент",
    "4:430": "Оборудование мастерской",
    "4:435": "Расходные материалы и аксессуары для инструмента",
    "4:440": "Технический уход и защита",
    "5:510": "Ковровые покрытия",
    "5:511": "Искусственный газон",
    "5:515": "Линолеум",
    "5:516": "ПВХ-плитка",
    "5:520": "Ковры",
    "5:521": "Грязезащитные коврики",
    "5:523": "Декоративные коврики",
    "5:525": "Аксессуары для напольных покрытий",
    "5:526": "Плинтусы и комплектующие",
    "5:527": "Подложки",
    "5:528": "Пороги",
    "5:529": "Клеи для напольных покрытий",
    "5:532": "Ламинат",
    "6:601": "Плитка настенная",
    "6:611": "Аксессуары и мозаика для плитки",
    "6:621": "Плитка напольная",
    "6:631": "Техническая плитка",
    "6:641": "Плитка для лестниц и фасадов",
    "6:651": "Укладка и уход за плиткой",
    "7:705": "Душевые ограждения и поддоны",
    "7:710": "Раковины и пьедесталы",
    "7:715": "Унитазы и инсталляции",
    "7:725": "Ванны и комплектующие",
    "7:730": "Душевые кабины",
    "7:735": "Душевое оборудование",
    "7:740": "Смесители для ванной комнаты",
    "7:745": "Аксессуары для ванной комнаты",
    "7:750": "Зеркала для ванной",
    "7:755": "Мебель для ванной комнаты",
    "7:760": "Сауны",
    "7:775": "Бытовая техника для ванной",
    "8:810": "Трубы и запорная арматура",
    "8:820": "Фильтры для воды",
    "8:825": "Канализация и системы слива",
    "8:830": "Водонагреватели",
    "8:835": "Отопительные котлы и комплектующие",
    "8:840": "Радиаторы и полотенцесушители",
    "8:845": "Автономные отопительные приборы",
    "9:910": "Уход за садом",
    "9:915": "Садовый инвентарь",
    "9:920": "Полив",
    "9:925": "Насосы",
    "9:930": "Садовая техника",
    "9:940": "Растительный мир",
    "9:941": "Семена",
    "9:945": "Обработка урожая и животноводство",
    "9:950": "Дачная мебель",
    "9:955": "Приготовление пищи на участке",
    "9:970": "Обустройство участка",
    "9:975": "Горшечные изделия",
    "9:980": "Праздники",
    "10:1005": "Фурнитура межкомнатных дверей",
    "10:1020": "Крепёж",
    "10:1025": "Мебельная фурнитура",
    "10:1030": "Фурнитура входных дверей и безопасность",
    "10:1040": "Товары для хозяйственных нужд",
    "11:1110": "Краски для внутренних работ",
    "11:1115": "Краски для наружных работ",
    "11:1120": "Покрытия для дерева",
    "11:1125": "Эмали",
    "11:1130": "Инструменты для покрасочных работ",
    "11:1135": "Клеи",
    "11:1140": "Изоляция и герметики",
    "11:1145": "Подготовка поверхности",
    "11:1150": "Хозяйственные товары",
    "11:1155": "Колеровочный центр",
    "11:1160": "Растворители и очистители",
    "11:1165": "Профессиональный клининг",
    "12:1210": "Обои",
    "12:1211": "Элементы декора",
    "12:1220": "Текстиль для окна",
    "12:1221": "Текстиль для интерьера",
    "12:1222": "Ткани на отрез и комплектующие",
    "12:1224": "Текстиль для сна",
    "12:1225": "Карнизы и комплектующие",
    "12:1230": "Светозащита",
    "12:1240": "Декоративный клей",
    "12:1250": "Декор потолка и стен",
    "13:1313": "Основное освещение с лампами",
    "13:1315": "Основное светодиодное освещение",
    "13:1321": "Настенные светильники и бра",
    "13:1326": "Настольные лампы и торшеры",
    "13:1332": "Трековые системы",
    "13:1333": "Точечные светильники и споты",
    "13:1335": "Уличное освещение",
    "13:1341": "Техническое освещение",
    "13:1343": "Светодиодная лента и аксессуары",
    "13:1345": "Функциональное освещение",
    "13:1351": "Лампочки",
    "14:1410": "Двери и фасады шкафов",
    "14:1415": "Обустройство шкафов",
    "14:1420": "Аксессуары для шкафов и ёмкости",
    "14:1425": "Напольные стеллажи",
    "14:1430": "Панели и полки для мебели",
    "14:1432": "Отдельностоящая мебель",
    "14:1438": "Полки, крепёж и скобяные изделия",
    "15:1505": "Модульные кухни",
    "15:1510": "Корпуса кухонных шкафов",
    "15:1520": "Кухонные фасады",
    "15:1525": "Кухонная фурнитура",
    "15:1530": "Столешницы и комплектующие",
    "15:1535": "Кухонные столы",
    "15:1540": "Кухонные аксессуары",
    "15:1545": "Стулья и табуреты для кухни",
    "15:1550": "Мойки для кухни",
    "15:1560": "Смесители для кухни",
    "15:1570": "Бытовая техника для кухни",
  });

  // Forbidden ERP fragments that must never appear as buyer-facing group labels.
  const FORBIDDEN_STUB_SET = new Set([
    "вар", "рул", "бат", "кух", "дпг", "дпо", "см-ль", "зат-ка", "эпок", "эпокс",
    "цем", "гиг", "смес", "авт", "выкл", "выключ", "роз", "кг", "пл", "моз", "лам",
    "лин", "наб", "шур", "перф", "дгв", "пшо", "гсп", "шт", "нерж", "оцинк", "алюм",
    "пласт", "универс", "влагост", "мороз", "термо", "самокл", "керам", "поверхн",
    "прямоуг", "прям", "углов", "эл", "электр", "инст", "компл", "акс", "фур",
    "штор", "крем", "сер", "бел", "черн", "разл", "проч",
  ]);

  const ERP_PREFIX_RE = /^(?:\s*(?:OUT(?:_CR\d*)?|[!_]CR\d*_?|!TG_?|НП_|ПО_|Л_|[!_\s\-./]))+/i;

  const SYNTH_STOP = new Set([
    "для", "под", "над", "без", "при", "или", "это", "все", "его", "она", "они",
    "новый", "новая", "новое", "белый", "белая", "черный", "черная", "серый", "серая",
    "красный", "синий", "зеленый", "желтый", "матовый", "глянцевый", "комплект", "набор",
    "универсальный", "универсальная", "с", "со", "в", "на", "из", "к", "от", "по",
  ]);

  const LEADING_BRAND_TOKENS = new Set([
    "glossa", "ceresit", "plitonit", "litochrom", "starlike", "unis", "knauf", "vetonit",
    "iek", "schneider", "legrand", "atlas", "atlasdesign", "osgard", "grohe", "hansgrohe",
    "am", "pm", "damixa", "frap", "gappo", "makita", "bosch", "dexter", "worx", "inspire",
    "artens", "delinia", "sensea", "equation", "standers", "spaceo", "luxens", "axtone",
    "axton", "geberit", "cersanit", "kerama", "marazzi", "eston", "gracia", "azimuth",
    "litokol", "berghoff", "teka", "blanco", "franke", "haier", "krono", "kronospan",
    "tarkett", "egger", "lezard", "lexman", "werkel", "ekf", "dekraft", "midea", "hansa",
    "maunfeld", "weissgauff", "elikor", "granfest", "florentina", "ore", "wf",
  ]);

  const COMPLEMENT_RE = /\s(?:для|д\/|под|над|на|с|со|без|к|от|по)(?=\s|$)/i;

  function cleanErpTitle(rawTitle) {
    return String(rawTitle || "")
      .normalize("NFKC")
      .replace(ERP_PREFIX_RE, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function expandErpTitle(rawTitle, dept, erpAbbrev) {
    let text = cleanErpTitle(rawTitle).toLowerCase().replace(/ё/g, "е");
    // Universal domain-independent ERP contractions
    text = text
      .replace(/\bвар\.?\s*пов(?:ерхн(?:ость)?)?\.?/g, "варочная панель")
      .replace(/\bвар\.?\s*пан(?:ель)?\.?/g, "варочная панель")
      .replace(/\bрул\.?\s*штор[аы]?\.?/g, "рулонная штора")
      .replace(/\bрольштор[аы]?/g, "рулонная штора")
      .replace(/\bд\/в\b/g, "для ванной")
      .replace(/\bд\/ванн\S*/g, "для ванной")
      .replace(/\bд\/кухн\S*/g, "для кухни")
      .replace(/\bавт\.?\s*выкл\.?\S*/g, "автоматический выключатель")
      .replace(/\bвыкл(?:юч)?\.?\s/g, "выключатель ")
      .replace(/\bроз\.?\s/g, "розетка ")
      .replace(/\bсм-ль\b|\bсмес\.(?=\s|$)/g, "смеситель")
      .replace(/\bдпг\b|\bдпо\b/g, "межкомнатная дверь")
      .replace(/\bбат\.(?=\s|$)/g, "батарейка")
      .replace(/\bэпок(?:с)?\.?(?=\s|$)/g, "эпоксидная")
      .replace(/\bцем\.?(?=\s|$)/g, "цементная")
      .replace(/\bпл\.?(?=\s|\d|$)/g, dept === 6 ? "плитка " : "пл ")
      .replace(/\bкг(?=\s|\d|$)/g, dept === 6 ? "керамогранит " : "кг ")
      .replace(/\bлам\.?(?=\s|$)/g, dept === 5 ? "ламинат" : "лампа")
      .replace(/\bлин\.?(?=\s|$)/g, dept === 5 ? "линолеум" : "линейный")
      .replace(/\bшур\.?(?=\s|$)/g, "шуруповерт")
      .replace(/\bперф\.?(?=\s|$)/g, "перфоратор")
      .replace(/\bэл\.?(?=\s|$)/g, "электрический");
    if (erpAbbrev && typeof erpAbbrev === "object") {
      text = text.split(/\s+/).map(tok => {
        const clean = tok.replace(/^[^a-zа-я0-9/-]+|[^a-zа-я0-9/-]+$/g, "");
        return Object.prototype.hasOwnProperty.call(erpAbbrev, clean)
          ? String(erpAbbrev[clean]).split(/\s+/)[0]
          : tok;
      }).join(" ");
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function isForbiddenStub(label) {
    const s = String(label || "").trim();
    if (!s) return true;
    if (ERP_PREFIX_RE.test(s) && /^(?:OUT_|!CR_|!TG_|НП_)/i.test(s)) return true;
    const low = s.toLowerCase().replace(/ё/g, "е");
    // Single forbidden stub token
    if (FORBIDDEN_STUB_SET.has(low)) return true;
    const words = low.split(/[\s/·,()]+/).filter(Boolean);
    if (!words.length) return true;
    // Detect concatenated ERP tokens inside label (e.g. "Плитка кухни вар", "Розетка электрика провод бат")
    if (words.some(w => ["вар", "рул", "бат", "кух", "дпг", "дпо", "см-ль", "зат-ка", "эпок", "поверхн"].includes(w))) {
      return true;
    }
    // Truncated token ending with a dot like "мед." or "гл."
    if (/[а-яa-z]{1,4}\.(?:\s|$)/i.test(s)) return true;
    // Hyphenated ERP stub like "см-ль", "зат-ка"
    if (/(?:^|\s)[а-я]{1,5}-[а-я]{1,3}(?:\s|$)/i.test(low) && !/(?:^|\s)(?:тв|usb|led)-/i.test(low) && low.length < 10) {
      return true;
    }
    return false;
  }

  function officialSubgroupLabel(dept, subgroup) {
    return OFFICIAL_SUBGROUP_LABELS[`${dept}:${subgroup}`] || "";
  }

  function capitalize(str) {
    const s = String(str || "").trim();
    if (!s) return "";
    return s[0].toUpperCase() + s.slice(1);
  }

  /**
   * Derive a clean, buyer-friendly product group name from an actual SKU title + (dept, subgroup).
   * Never glues the user's query with internal abbreviations.
   */
  function classifySkuBuyerGroup(rawTitle, dept, subgroup, erpAbbrev, brandSet) {
    const cleaned = cleanErpTitle(rawTitle);
    const low = cleaned.toLowerCase().replace(/ё/g, "е");
    const expanded = expandErpTitle(rawTitle, dept, erpAbbrev);

    // Department-aware semantic grouping grounded strictly in actual SKU title content
    if (dept === 15) {
      if (subgroup === 1570 || /вар\.?\s*пов|варочн/.test(low)) {
        if (/вар\.?\s*пов|варочн/.test(low)) return "Варочные панели";
        if (/духов/.test(low)) return "Духовые шкафы";
        if (/вытяж/.test(low)) return "Кухонные вытяжки";
        if (/посудомо/.test(low)) return "Посудомоечные машины";
        if (/холодиль/.test(low)) return "Холодильники";
        if (/микроволн|свч/.test(low)) return "Микроволновые печи";
        if (/плитк[аи]/.test(low)) return "Настольные плитки";
      }
      if (subgroup === 1560 || /^смес|^см-л/.test(low)) return "Смесители для кухни";
      if (subgroup === 1550) {
        if (/коврик/.test(low)) return "Коврики на мойку";
        if (/мойк/.test(low)) return "Кухонные мойки";
      }
      if (subgroup === 1530 && /столешн/.test(low)) return "Столешницы для кухни";
      if (subgroup === 1520 && /фасад|двер/.test(low)) return "Кухонные фасады";
      if (/коврик/.test(low)) return "Коврики для кухни";
      if (/сушилк/.test(low)) return "Сушилки для посуды";
      if (/рейлинг/.test(low)) return "Рейлинги для кухни";
    } else if (dept === 12) {
      if (subgroup === 1230 || /рулон\S*\s+штор|рул\.?\s*штор|рольштор/.test(low)) {
        if (/рулон|рул\.|рольштор/.test(low)) return "Рулонные шторы";
        if (/римск/.test(low)) return "Римские шторы";
        if (/жалюзи/.test(low)) return "Жалюзи";
        if (/плиссе/.test(low)) return "Шторы-плиссе";
        if (/фикс|кронштейн|цеп|механизм|комплект/.test(low)) return "Комплектующие для штор";
      }
      if (subgroup === 1220) {
        if (/штор/.test(low)) return "Шторы готовые";
        if (/тюль/.test(low)) return "Тюль";
        if (/портьер/.test(low)) return "Портьеры";
      }
      if (subgroup === 1225) {
        if (/карниз/.test(low)) return "Карнизы для штор";
        if (/кольц|зажим|крючок|люверс|держат/.test(low)) return "Аксессуары для карнизов";
      }
      if (subgroup === 1222 && /лент/.test(low) && /штор/.test(low)) return "Шторная лента";
      if (/розетк/.test(low)) {
        return /потолочн/.test(low)
          ? "Розетки потолочные декоративные"
          : "Розетки декоративные";
      }
      if (/плитк/.test(low) && /потолоч/.test(low)) return "Плитка потолочная";
      if (/обои/.test(low)) return "Обои";
      if (/плинтус/.test(low)) return "Плинтус потолочный";
    } else if (dept === 7) {
      if (/штор/.test(low)) {
        return /карниз|кольц|крюч/.test(low) ? "Карнизы и кольца для ванной" : "Шторы для ванной";
      }
      if (/коврик/.test(low)) return "Коврики для ванной";
      if (subgroup === 740 || /^смес|^см-л/.test(low)) {
        if (/раковин/.test(low)) return "Смесители для раковины";
        if (/ванн/.test(low)) return "Смесители для ванны";
        if (/душ/.test(low)) return "Смесители для душа";
        if (/биде/.test(low)) return "Смесители для биде";
        return "Смесители для ванной комнаты";
      }
      if (/унитаз/.test(low)) {
        if (/сидень|крышк/.test(low)) return "Сиденья для унитаза";
        if (/инсталляц/.test(low)) return "Инсталляции для унитаза";
        return "Унитазы";
      }
      if (/раковин/.test(low)) return "Раковины";
      if (/зеркал/.test(low)) return "Зеркала для ванной";
    } else if (dept === 3) {
      if (/подрозетник/.test(low)) return "Подрозетники";
      if (/\bузо\b/.test(low)) return "УЗО";
      if (/\bавдт\b|дифавт/.test(low)) return "Дифавтоматы";
      if (/авт\.?\s*выкл|автоматическ\S*\s+выключ/.test(low)) return "Автоматические выключатели";
      if (/розетк|\bроз\./.test(low)) {
        if (/\b(?:tv|тв|интернет|rj|usb|телефон|компьютер|акустич|антенн)/.test(low)) {
          return "ТВ и интернет-розетки";
        }
        if (/рамк/.test(low)) return "Рамки для розеток";
        if (/удлинит|сетев/.test(low)) return "Удлинители и сетевые фильтры";
        return "Электрические розетки";
      }
      if (/выключат|\bвыкл\./.test(low) || /выключ\s/.test(low)) {
        if (/рамк/.test(low)) return "Рамки для выключателей";
        return "Выключатели света";
      }
      if (/кабел|провод/.test(low)) return "Кабели и провода";
      if (/щиток|бокс/.test(low)) return "Электрические щитки";
      if (/батарейк|\bбат\./.test(low)) return "Батарейки";
    } else if (dept === 6) {
      if (/эпок/.test(low)) return /клей/.test(low) ? "Эпоксидный клей" : "Эпоксидная затирка";
      if (/цем/.test(low) && /затир/.test(low)) return "Цементная затирка";
      if (/затир|зат-?к/.test(low)) return "Затирка для плитки";
      if (/клей/.test(low)) return "Клей для плитки";
      if (/керамогранит|\bкг\b|\bкер\.?гр/.test(low)) return "Керамогранит";
      if (/мозаик|\bмоз\./.test(low)) return "Мозаика";
      if (/силикон|гермет/.test(low)) return "Силиконовый герметик";
      if (/плитк|\bпл\b|\bпл\d/.test(low)) {
        if (subgroup === 621 || /напольн/.test(low)) return "Плитка напольная";
        if (subgroup === 601 || /настенн/.test(low)) return "Плитка настенная";
        if (subgroup === 641) return "Плитка для лестниц и фасадов";
        if (subgroup === 631) return "Техническая плитка";
        return "Плитка";
      }
    } else if (dept === 5) {
      if (/^лам(?:\.|\s|$)|ламинат/.test(low)) return "Ламинат";
      if (/^лин(?:\.|\s|$)|линолеум/.test(low)) return "Линолеум";
      if (/кварцвинил|\bspc\b|\blvt\b/.test(low)) return "Кварцвинил";
      if (/ковр\/п/.test(low)) return "Ковровое покрытие";
      if (/коврик/.test(low)) {
        return subgroup === 521 || /придвер|грязезащ/.test(low) ? "Коврики придверные" : "Коврики декоративные";
      }
      if (/ковер/.test(low)) return "Ковры";
      if (/плинтус/.test(low)) return "Плинтусы напольные";
      if (/подложк/.test(low)) return "Подложка под ламинат";
      if (/порог/.test(low)) return "Пороги напольные";
    } else if (dept === 2) {
      if (/подоконник/.test(low)) return "Подоконники";
      if (/штор|жалюз/.test(low)) return "Шторы и жалюзи для окон";
      if (/\bosb\b|\bосб\b|\bосп\b/.test(low)) return "Плиты OSB (ОСП)";
      if (/мдф|\bmdf\b/.test(low)) return "Плиты МДФ";
      if (/хдф|\bhdf\b/.test(low)) return "Плиты ХДФ";
      if (/дсп|лдсп/.test(low)) return "Плиты ДСП и ЛДСП";
      if (/фанер/.test(low)) return "Фанера";
      if (/дпг|дпо|межкомн/.test(low) && /двер|пол/.test(low)) return "Межкомнатные двери";
      if (/двер/.test(low) && subgroup === 225) return "Межкомнатные двери";
      if (/двер/.test(low) && subgroup === 210) return "Входные двери";
    } else if (dept === 1) {
      if (/гклв|гипсокартон/.test(low)) return "Гипсокартон";
      if (/\bгвл\b/.test(low)) return "ГВЛ (гипсоволокно)";
      if (/\bцпс\b/.test(low)) return "Цементно-песчаная смесь (ЦПС)";
      if (/штукатур/.test(low)) return "Штукатурка";
      if (/шпатл|шпакл/.test(low)) return "Шпатлёвка";
      if (/сух\S*\s+смес|^смес/.test(low)) return "Сухие смеси";
      if (/пеноплэкс|пеноплекс|утеплит|теплоизол|минват|каменн\S*\s+ват/.test(low)) return "Теплоизоляционные плиты";
      if (/плит/.test(low) && (subgroup === 135 || subgroup === 140)) return "Строительные плиты";
    } else if (dept === 4) {
      if (/плиткорез/.test(low)) return "Плиткорезы";
      if (/шуруповерт|\bшур\b|дрель-шур/.test(low)) return "Шуруповёрты";
      if (/перфоратор|\bперф\b/.test(low)) return "Перфораторы";
      if (/\bушм\b|болгарк/.test(low)) return "Болгарки (УШМ)";
      if (/лобзик/.test(low)) return "Лобзики";
      if (/дрель/.test(low)) return "Дрели";
      if (/насадк\S*-микс/.test(low)) return "Насадки-миксеры";
    } else if (dept === 9) {
      if (/^смес/.test(low) && subgroup === 941) return "Смеси семян";
      if (/^роза\b/.test(low)) return "Розы (саженцы)";
    }

    // General fallback: extract clean non-brand, non-stub Russian head noun before complement
    const compMatch = COMPLEMENT_RE.exec(expanded);
    const subjectPart = compMatch && compMatch.index > 2 ? expanded.slice(0, compMatch.index) : expanded;
    const parts = subjectPart.split(/[\s,;()]+/).filter(Boolean);
    for (let i = 0; i < Math.min(parts.length, 4); i++) {
      const tok = parts[i].replace(/^[^a-zа-я0-9-]+|[^a-zа-я0-9-]+$/g, "");
      if (!tok || tok.length < 3 || /^\d/.test(tok) || SYNTH_STOP.has(tok)) continue;
      if (/^[a-z]/.test(tok) || LEADING_BRAND_TOKENS.has(tok) || brandSet?.has(tok)) continue;
      if (tok.includes(".") || FORBIDDEN_STUB_SET.has(tok)) continue;
      if (/^[а-я]+(?:-[а-я]+)?$/.test(tok)) return capitalize(tok);
    }

    // Final safe fallback: official Russian subgroup name (never raw ERP garbage!)
    return officialSubgroupLabel(dept, subgroup) || "";
  }

  /**
   * Build a clean, flat buyer-facing subtitle without leaking internal ERP subgroup names.
   */
  function formatSuggestionSubtitle({ item, deptName, floorText, brandCountText, noAddrNote }) {
    const label = String(item.label || item.name || "").trim();
    const parts = [];
    if (deptName && deptName.toLowerCase() !== label.toLowerCase()) parts.push(deptName);
    if (brandCountText) parts.push(brandCountText);
    if (item.directionOptions?.length && !item.brandEntity) {
      const previews = [...new Set(
        item.directionOptions
          .map(child => String(child.label || "").trim())
          .filter(t => t && t.toLowerCase() !== label.toLowerCase() && !isForbiddenStub(t))
      )].slice(0, 3);
      if (previews.length) parts.push(previews.join(" / "));
    }
    if (floorText) parts.push(floorText);
    if (noAddrNote) parts.push(noAddrNote);
    return parts.join(" · ");
  }

  return {
    OFFICIAL_SUBGROUP_LABELS,
    FORBIDDEN_STUB_SET,
    cleanErpTitle,
    expandErpTitle,
    isForbiddenStub,
    officialSubgroupLabel,
    classifySkuBuyerGroup,
    formatSuggestionSubtitle,
  };
});
