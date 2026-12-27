/* Deterministic query normalization, homoglyph/layout repair, wrapper stripping,
   out-of-scope refusal detection, service-intent detection, and structured
   construction attribute/dimension parser for Navigator 026 V9.6.
   Usable identically in Browser, Web Worker, and Node.js. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NavigatorQueryParser = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STOP_WORDS = new Set("для в на из к под по от с со и у о за об при про без над не".split(" "));
  const HOMOGLYPHS = {
    a: "а", b: "в", c: "с", e: "е", h: "н", k: "к",
    m: "м", o: "о", p: "р", t: "т", x: "х", y: "у",
  };
  const EN_KEYS = "abcdefghijklmnopqrstuvwxyz[];',.";
  const RU_KEYS = "фисвуапршолдьтщзйкыегмцчняхъжэбю";
  const TRANSLIT = [
    "a", "b", "v", "g", "d", "e", "zh", "z", "i", "y", "k", "l", "m", "n", "o", "p",
    "r", "s", "t", "u", "f", "kh", "ts", "ch", "sh", "shch", "", "y", "", "e", "yu", "ya",
  ];

  function translitKeys(word) {
    const key = Array.from(word, letter => TRANSLIT[letter.charCodeAt(0) - 1072]).join("");
    const common = key.replace(/shch/g, "sch").replace(/kh/g, "h").replace(/ts/g, "c");
    return [...new Set([key, common, key.replace(/iy$/, "ii")])];
  }

  const SERVICE_PREFIXES = [
    /^(?:скажите|подскажите)\s+(?:пожалуйста\s+)?/,
    /^как\s+(?:найти|пройти|дойти|попасть|выехать|спуститься|подняться)(?:\s+(?:к|до|в|на|по))?\s+/,
    /^в\s+какую\s+сторону\s+(?:идти|пройти)(?:\s+(?:к|до|в|на))?\s+/,
    /^где\s+(?:(?:находится|находятся|тут|здесь|у\s+вас)\s+)?/,
    /^(?:как|куда)\s+(?=(?:оформить|заказать|получить|забрать|оплатить|сдать|вернуть|снять|подшить)(?:\s|$))/,
    /^мне\s+нуж(?:ен|на|ны|но)\s+/,
    /^нуж(?:ен|на|ны|но)\s+/,
    /^хочу\s+(?:оформить|сделать|найти|получить|купить)?\s*/,
    /^можно\s+(?:ли\s+)?/,
    /^есть\s+ли\s+(?:у\s+вас)?\s*/,
    /^(?:оформить|заказать)\s+/,
  ];

  const CB_START = "(?<![а-яa-z0-9ё])";
  const CB_END = "(?![а-яa-z0-9ё])";

  // Conversational navigational wrappers stripped from product/descriptive queries (never part of SKU titles)
  const SEARCH_WRAPPERS = [
    /^\s*(?:есть\s+конкретная\s+модель|ищу\s+для\s+покупки)\s*:\s*/i,
    /[,.;]\s*где\s+(?:он|она|оно|они|посмотреть|искать)\s*[?!.]*$/i,
    new RegExp(`${CB_START}ищу\\s+в\\s+отделе\\s+магазина${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}в\\s+какой\\s+аллее\\s+(?:искать|найти|лежит|лежат|посмотреть)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}в\\s+какую\\s+аллею\\s+идти\\s+за${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}какую\\s+аллею\\s+идти\\s+за${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}в\\s+каком\\s+ряду\\s*(?:искать|найти|лежит|лежат|посмотреть|продают|продается|продаются|выбирать|смотреть)?${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}в\\s+какой\\s+ряд\\s+за${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}на\\s+каких\\s+рядах\\s*(?:искать|найти|лежит|лежат|посмотреть|продают|продается|продаются)?${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}подскажите[,]?\\s*ряд\\s+с${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}в\\s+какой\\s+стороне\\s*(?:искать|найти|лежит|лежат|посмотреть|продается|продаются)?${CB_END}[:\\s]*`, "gi"),
    /^в\s+каком\s+месте\s+/i,
    /^в\s+какую\s+сторону\s+за\s+/i,
    /^в\s+какой\s+части\s+магазина\s+(?:искать|найти|посмотреть)\s*[:\s]*/i,
    new RegExp(`${CB_START}в\\s+каком\\s+отделе\\s+(?:продают|продается|продаются|искать|найти|посмотреть|лежит|лежат|находится|находятся|купить|взять|выбрать|выбирать)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}подскажите[,]?\\s*(?:пожалуйста[,]?\\s*)?(?:где\\s+(?:лежит|лежат|найти|искать|посмотреть|продается|продаются|купить|находится|находятся|у\\s+вас|можно\\s+взять|можно\\s+купить|можно\\s+выбрать)|на\\s+каких\\s+рядах|в\\s+каком\\s+ряду|ряд\\s+с)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}не\\s+подскажете[,]?\\s*(?:где\\s+(?:лежит|лежат|найти|искать|посмотреть|купить))?${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}покажите\\s+(?:мне\\s+)?отдел\\s+с${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}отдел\\s+с${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}покажите\\s+(?:мне\\s+)?где\\s+(?:лежит|лежат|найти|посмотреть)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}куда\\s+(?:идти\\s+за|смотреть)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}где\\s+(?:можно\\s+выбрать|можно\\s+купить|можно\\s+найти|выбирать|посмотреть|найти|купить|выбрать|лежит|лежат|стоит|стоят|ищут|продают|продается|продаются|искать|взять|у\\s+вас\\s+лежит|у\\s+вас\\s+лежат|у\\s+вас\\s+найти|у\\s+вас\\s+купить|у\\s+вас)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}помогите\\s+найти${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}хочу\\s+(?:найти|купить|посмотреть|выбрать)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}мне\\s+(?:нужен|нужна|нужны|нужно)${CB_END}[:\\s]*`, "gi"),
    new RegExp(`${CB_START}(?:ищу|найдите|подскажите|покажите|купить|нужен|нужна|нужны|нужно)${CB_END}[:\\s]*`, "gi"),
  ];

  // Measurement descriptor / filler words excluded from semanticTokens (while keeping actual numbers/units!)
  const MEASUREMENT_FILLER = new Set([
    "ширина", "длина", "высота", "толщина", "диаметр",
    "шириной", "длиной", "высотой", "толщиной", "диаметром", "объемом", "объем",
    "весом", "мощностью", "размером", "размер", "размеров", "разных", "цветом", "цвета", "поверх",
    "типа", "маркировкой", "основе", "флакон", "штук", "штуки", "упаковке",
    "упаковка", "упаковки", "миллиметров", "сантиметров", "метров", "литров",
    "килограммов", "граммов", "ватт", "вольт", "ампер", "дюйм", "дюйма", "дюймов", "градусов",
    "магазине", "магазин", "магазина", "отделе", "отдел", "отдела", "аллее", "аллея", "аллею",
    "ряду", "ряд", "рядах", "ряды", "стороне", "уточнить", "пожалуйста", "вас", "у", "тут", "здесь",
    "лежит", "лежат", "искать", "найти", "посмотреть", "смотреть", "продают", "продается", "продаются",
    "купить", "выбрать", "выбирать", "бренда", "коллекции", "обычная", "обычный", "маленькая", "маленький",
    "нужен", "нужна", "нужны", "нужно", "хочу", "ищу", "можно", "есть", "ли", "где",
    "какой", "какую", "каком", "какие", "какая", "куда", "идти", "за", "мне",
    "метрах", "метре", "метра", "метрический", "величиной", "формата", "длины", "ширины", "высоты",
    "очень",
  ]);

  // Out-of-scope / DIY how-to / off-topic question guard (returns empty results honestly instead of hallucinating products)
  const OUT_OF_SCOPE_PATTERNS = [
    new RegExp(`^как\\s+(?!(?:найти|пройти|дойти|попасть)${CB_END})[а-яё]+`, "i"),
    new RegExp(`^(?:почему|зачем|отчего|из-за\\s+чего)\\s+`, "i"),
    new RegExp(`^сколько\\s+(?:сохнет|стоит|времени|нужно|ждать|держать|лить|класть|сыпать|килограмм|литров|мешков|рулонов|коробок|плиток|штук|градусов|процентов|лет|дней|минут|часов)${CB_END}`, "i"),
    new RegExp(`^можно\\s+ли\\s+(?!(?:оформить|заказать\\s+доставку|колеровать|распилить|сдать|вернуть)${CB_END})[а-яё]+`, "i"),
    new RegExp(`^нужно\\s+ли\\s+`, "i"),
    new RegExp(`^(?:на\\s+какой\\s+высоте|на\\s+каком\\s+расстоянии|на\\s+сколько|в\\s+какие\\s+сроки|в\\s+какую\\s+сторону\\s+(?!за${CB_END})|какое\\s+давление|какая\\s+(?:температура|высота)|какую\\s+нагрузку|чем\\s+лечить|потерял\\s+|забыл\\s+)`, "i"),
    /^(?:что\s+(?:делать|значит|безопаснее)|чем\s+отличаются|объясните|сколько\s+\S+\s+(?:положено|добавлять|начислили)|подскажите\s+(?:технику|пропорцию)|какие\s+документы)\s+/i,
    /^(?:восстановите|проверьте|запишите|отправьте|принесите|позвоните)\s+/i,
    new RegExp(`^(?:который\\s+час|сколько\\s+времени|до\\s+скольких\\s+открыт|когда\\s+откроется|когда\\s+закроется|во\\s+сколько\\s+открыва)`, "i"),
    new RegExp(`${CB_START}(?:подключите\\s+меня|переведите\\s+меня|соедините\\s+с|позовите\\s+(?:оператора|менеджера|директора|консультанта)|поставьте\\s+будильник|установите\\s+таймер|покажите\\s+расписание|расписание\\s+(?:автобусов|поездов|электричек|метро|кино)|нужен\\s+рецепт|рецепт\\s+|нужны\\s+билеты|билеты\\s+на|купить\\s+билет|авиабилеты|закажите|переведите\\s+(?:текст|фразу|на\\s+английский|на\\s+русский)|посоветуйте|позвоните|наберите\\s+номер|где\\s+ближайшая\\s+аптека|где\\s+аптека|какая\\s+погода|прогноз\\s+погоды|какой\\s+курс|курс\\s+(?:доллара|евро|валют)|вакансии|ищу\\s+работу|устроиться\\s+на\\s+работу|отдел[ае]?\\s+кадров|анекдот|расскажи\\s+(?:анекдот|сказку|историю)|поставь\\s+таймер|вызовите\\s+такси|вызвать\\s+такси|кто\\s+такой|что\\s+лучше|какой\\s+лучше|сравните|сравни\\s+|чем\\s+отличается|что\\s+такое|в\\s+чем\\s+разница|стоит\\s+ли\\s+|потерял\\s+кошел[её]к)`, "i"),
    new RegExp(`${CB_START}(?:доставка\\s+еды|заказать\\s+пиццу|суши|кофе\\s+с\\s+собой|забронировать\\s+стол|номер\\s+телефона\\s+директора|горячая\\s+линия|инн\\s+компании|юридический\\s+адрес|реквизиты|жалоба|написать\\s+отзыв|оставить\\s+жалобу|курс\\s+биткоин|новости|результат\\s+матча|расписание\\s+врачей|записаться\\s+к\\s+врачу|расписание\\s+самолетов)${CB_END}`, "i"),
    new RegExp(`${CB_START}(?:йогурт|ча[яй]\\s+в\\s+пакетиках|сухой\\s+корм|корм\\s+для\\s+|филе\\s+.*рыбы|листья\\s+салата|морожен[а-яё]*|шампунь\\s+для)`, "i"),
    new RegExp(`${CB_START}(?:пеленальн(?:ая|ый\\s+столик)?|детская\\s+комната|игровая\\s+комната|аптека|кафе|кафетерий|столовая|ресторан|кофейня|фудкорт|камера\\s+хранения|медпункт|отделение\\s+банка|обмен\\s+валют)${CB_END}`, "i"),
  ];

  // Explicit words that indicate the shopper is looking for a RETAIL PRODUCT containing a service-adjacent word
  const PRODUCT_MODIFIER_STEMS = [
    "ершик", "бумаг", "держател", "газлифт", "мебел", "средств", "жидкост",
    "дачн", "био", "освежит", "заглушк", "подставк", "креплен", "шкаф",
    "щетк", "ведр", "швабр", "табличк", "наклейк", "знак", "коврик",
    "сидень", "стульчак", "крышк", "бачок", "кнопк", "шланг", "обод",
    "распыл", "опрыск", "пульвериз", "дождеват",
  ];

  const TECH_LATIN = new Set([
    "led", "e27", "e14", "e40", "gu10", "gx53", "g9", "g4", "gu5.3", "smd", "rgb", "rgbw",
    "cd", "ud", "cw", "uw", "osb", "spc", "lvt", "hdf", "mdf", "pvc", "nym", "pnd", "ppr",
    "sds", "sdspl", "pro", "max", "mini", "eco", "bio", "wc", "ral", "usb", "hdmi", "din",
    "ip20", "ip40", "ip44", "ip54", "ip65", "ip67", "ac", "dc", "uv", "cr", "pe", "pp",
    "lm", "kcal",
  ]);

  const BREAKER_AMPS = new Set(["6", "10", "13", "16", "20", "25", "32", "40", "50", "63", "80", "100"]);
  const CODE_ALIASES = {
    osb: ["osb", "осб", "осп"], осб: ["osb", "осб", "осп"], осп: ["osb", "осб", "осп"],
    mdf: ["mdf", "мдф"], мдф: ["mdf", "мдф"],
    hdf: ["hdf", "хдф"], хдф: ["hdf", "хдф"],
    pvc: ["pvc", "пвх"], пвх: ["pvc", "пвх"],
    spc: ["spc", "спц"], спц: ["spc", "спц"],
    lvt: ["lvt", "лвт"], лвт: ["lvt", "лвт"],
    sds: ["sds", "сдс"], сдс: ["sds", "сдс"],
  };
  const NEGATION_KEEP_NOUNS = [
    "обод", "запах", "сверл", "цокол", "ламп", "рамк", "крышк", "ручк", "слив", "перелив",
    "заземл", "подсвет", "переход", "кабел", "проводок", "замок", "фурнитур", "сборк", "отделк",
  ];

  const UNIT_CANON = {
    "мм": "mm", "mm": "mm", "см": "cm", "cm": "cm", "м": "m", "m": "m",
    "л": "l", "l": "l", "мл": "ml", "ml": "ml",
    "кг": "kg", "kg": "kg", "г": "g", "гр": "g", "g": "g",
    "вт": "w", "w": "w", "квт": "kw", "kw": "kw",
    "в": "v", "v": "v", "а": "a", "a": "a",
    "бар": "bar", "bar": "bar", "дж": "j", "нм": "nm", "nm": "nm",
    "лм": "lm", "lm": "lm", "к": "k", "шт": "pcs",
  };

  const NUM_WORDS = {
    "один": "1", "одна": "1", "одну": "1", "одного": "1",
    "два": "2", "две": "2", "двух": "2",
    "три": "3", "трех": "3", "четыре": "4", "четырех": "4",
    "пять": "5", "пяти": "5", "шесть": "6", "шести": "6",
    "семь": "7", "семи": "7", "восемь": "8", "восьми": "8",
    "девять": "9", "девяти": "9", "десять": "10", "десяти": "10",
    "одиннадцать": "11", "двенадцать": "12", "тринадцать": "13", "четырнадцать": "14",
    "пятнадцать": "15", "шестнадцать": "16", "семнадцать": "17", "восемнадцать": "18",
    "девятнадцать": "19", "двадцать": "20", "тридцать": "30", "сорок": "40",
    "пятьдесят": "50", "шестьдесят": "60", "семьдесят": "70", "восемьдесят": "80",
    "девяносто": "90", "сто": "100", "двести": "200", "триста": "300",
    "полтора": "1.5", "полутора": "1.5",
  };
  const UNIT_SCALE = {
    mm: ["length", 1], cm: ["length", 10], m: ["length", 1000],
    ml: ["volume", 1], l: ["volume", 1000],
    g: ["mass", 1], kg: ["mass", 1000],
    w: ["power", 1], kw: ["power", 1000],
  };

  const DIM_AXB_RE = /(\d+(?:[.,]\d+)?)\s*[xх*×]\s*(\d+(?:[.,]\d+)?)(?:\s*[xх*×]\s*(\d+(?:[.,]\d+)?))?(?:\s*(мм|mm|см|cm|м|m|сантиметр(?:а|ов)?)(?![а-яa-z0-9]))?/gi;
  const THREAD_LENGTH_RE = /(?<![а-яa-z0-9])[mм](\d{1,2})\s*[xх*×]\s*(\d+(?:[.,]\d+)?)(?![\d.,])/gi;
  const FRAC_RE = /(?<!\d)(\d{1,2})\s*[/⁄]\s*(\d{1,2})(?!\d)/g;
  const SQUARE_MM_RE = /(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(?:мм|mm)\s*2(?![а-яa-z0-9])/g;
  const BREAKER_RE = /(?:^|[\s,(/])([bвcсdд])(\d{1,3})([aа])?(?=$|[\s,)/.;\-])/gi;
  const THREAD_RE = /(?:^|[\s,(/])([mм])(\d{1,2})(?=$|[\s,)/xх*×])/gi;
  const NUM_UNIT_RE = /(?:^|[\s,(/])(\d+(?:[.,]\d+)?)\s*(мм|mm|см|cm|м|m|л|l|мл|ml|кг|kg|гр|г|g|квт|kw|вт|w|бар|bar|дж|нм|nm|лм|lm|шт|в|а|v|a|к|k)(?=$|[\s,)/.;])/gi;
  const SOCKET_RE = /(?:^|[\s,(/])(e\d{2}|gu10|gu5\.3|gx53|g9|g4|led|smd)(?=$|[\s,)/.;])/gi;
  const IP_RE = /(?:^|[\s,(/])(ip\s*\d{2,3})(?=$|[\s,)/.;])/gi;
  const PROFILE_CODE_RE = /(?:^|[\s,(/])(cd|ud|cw|uw|ввгнг|ввг|пвс|шввп|nym|пнд|ппр|пвх|гклв|гкл|гвл|spc|lvt|цпс|свп|ушм|узо|авдт|ншви|сиз|sds|osb|осб|осп|mdf|мдф|hdf|хдф|pvc|din|ral|usb|rgb)(?=$|[\s,)/.;\-])/gi;
  const MODEL_CODE_RE = /(?:^|[\s,(/])([a-z]{2,}-?\d{2,}[a-z0-9-]*|[a-z]-[a-z]{0,4}\d{2,}[a-z0-9-]*|[a-z]\d{3,}[a-z0-9-]*|\d{2,}[a-z]{2,}[a-z0-9-]*)(?=$|[\s,)/.;])/gi;
  const BARE_NUM_RE = /(?:^|[\s,(/])(\d+(?:[.,]\d+)?)(?=$|[\s,)/.;])/g;

  function norm(s) {
    return String(s ?? "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/^[\s\xa0!]+/, "")
      .replace(/^cr_/, "")
      .replace(/[^а-яa-z0-9]+/g, " ")
      .trim();
  }

  function tokens(s) {
    return norm(s).split(" ").filter(x => x && !STOP_WORDS.has(x));
  }

  function cleanTitleForIndex(raw) {
    return String(raw ?? "")
      .normalize("NFKC")
      .replace(/^(?:[\s\xa0]+|!CR_|!TG_|!|CR_|ПО_|Л_)+/i, "")
      .trim();
  }

  function fixMixedScript(str) {
    return String(str ?? "").replace(/[a-zа-яё]+(?:-[a-zа-яё]+)?/gi, word => {
      if (/^cв-к$/i.test(word) || /^cвк$/i.test(word)) {
        return word.toLowerCase().replace(/^c/, "с");
      }
      if (/[а-яё]/i.test(word) && /[a-z]/i.test(word)) {
        const low = word.toLowerCase();
        if (low.includes("led") && low.length > 3) {
          return word.replace(/(led)/gi, " $1 ");
        }
        return word.toLowerCase().replace(/[abcehkmoptxy]/g, c => HOMOGLYPHS[c] || c);
      }
      return word;
    }).replace(/\s+/g, " ").trim();
  }

  function normalizeTechCodes(str) {
    return String(str ?? "")
      .replace(/(?<![а-яa-z0-9])е(14|27|40)(?![а-яa-z0-9])/gi, "e$1")
      .replace(/(?<![а-яa-z0-9])гу\s*10(?![а-яa-z0-9])/gi, "gu10")
      .replace(/(?<![а-яa-z0-9])гу\s*5[.,]3(?![а-яa-z0-9])/gi, "gu5.3")
      .replace(/(?<![а-яa-z0-9])гх\s*53(?![а-яa-z0-9])/gi, "gx53")
      .replace(/(?<![а-яa-z0-9])г\s*(4|9)(?![а-яa-z0-9])/gi, "g$1")
      .replace(/(?<![а-яa-z0-9])лед(?![а-яa-z0-9])/gi, "led")
      .replace(/(?<![а-яa-z0-9])смд(?![а-яa-z0-9])/gi, "smd")
      .replace(/(?<![а-яa-z0-9])ргб(?![а-яa-z0-9])/gi, "rgb")
      .replace(/(?<![а-яa-z0-9])юсб(?![а-яa-z0-9])/gi, "usb")
      .replace(/(?<![а-яa-z0-9])ип\s*(\d{2,3})(?![а-яa-z0-9])/gi, "ip$1")
      .replace(/(?<![а-яa-z0-9])сдс(?![а-яa-z0-9])/gi, "sds")
      .replace(/(?<![а-яa-z0-9])цд(?![а-яa-z0-9])/gi, "cd")
      .replace(/(?<![а-яa-z0-9])уд(?![а-яa-z0-9])/gi, "ud")
      .replace(/(?<![а-яa-z0-9])цв(?![а-яa-z0-9])/gi, "cw")
      .replace(/(?<![а-яa-z0-9])ув(?![а-яa-z0-9])/gi, "uw")
      .replace(/(?<![а-яa-z0-9])дин(?![а-яa-z0-9])/gi, "din")
      .replace(/(?<![а-яa-z0-9])рал(?![а-яa-z0-9])/gi, "ral")
      .replace(/(?<![а-яa-z0-9])це\s*(\d{2})(?![а-яa-z0-9])/gi, "ce$1");
  }

  function extractNegation(str) {
    let text = String(str ?? "");
    const negated = [];
    const stripRe = [
      /,\s*(?:а\s+)?не\s+([^,;.]+)/gi,
      /\s+а\s+не\s+([^,;.]+)/gi,
      /\s+вместо\s+([^,;.]+)/gi,
      /\s+кроме\s+([^,;.]+)/gi,
    ];
    for (const re of stripRe) {
      text = text.replace(re, (_, part) => {
        for (const t of tokens(part)) negated.push(t);
        return " ";
      });
    }
    text = text.replace(/\s+без\s+([а-яa-z0-9ё-]+)/gi, (whole, word) => {
      const wl = word.toLowerCase().replace(/ё/g, "е");
      if (NEGATION_KEEP_NOUNS.some(st => wl.startsWith(st))) return whole;
      if (/^(?:шуруп|гвозд|саморез|дюбел|анкер|болт|гайк|сверл|бит|аккум|зарядк|кейс|мотор)/i.test(wl)) {
        negated.push(wl);
        return " ";
      }
      return whole;
    });
    return { text: text.replace(/\s+/g, " ").trim(), negatedTokens: [...new Set(negated)] };
  }

  function swapLayout(str) {
    return String(str ?? "").toLowerCase().replace(/[a-z\[\];',.]/g, c => {
      const idx = EN_KEYS.indexOf(c);
      return idx >= 0 ? RU_KEYS[idx] : c;
    });
  }

  function stripServicePrefix(rawNorm) {
    let s = rawNorm.replace(/\s+(?:у\s+вас|в\s+вашем\s+магазине|в\s+магазине|в\s+торговом\s+зале|здесь|сегодня)$/, "");
    let hadPrefix = false;
    for (const re of SERVICE_PREFIXES) {
      const next = s.replace(re, "").trim();
      if (next !== s && next.length > 0) {
        hadPrefix = true;
        s = next;
      }
    }
    return { text: s || rawNorm, hadPrefix: hadPrefix || s !== rawNorm };
  }

  function stripSearchWrappers(str) {
    let s = String(str ?? "").replace(/[«»""„‟]+/g, " ").replace(/[?!]+$/g, "").trim();
    let changed = false;
    for (let pass = 0; pass < 2; pass++) {
      for (const re of SEARCH_WRAPPERS) {
        re.lastIndex = 0;
        const next = s.replace(re, " ").replace(/\s+/g, " ").trim();
        if (next !== s && next.length > 0) {
          changed = true;
          s = next;
        }
      }
    }
    // Strip leading punctuation/colons left behind
    s = s.replace(/^[:;,.\s\-–—]+/, "").trim();
    return { text: s, stripped: changed };
  }

  function normalizeSpokenDims(str) {
    let s = String(str ?? "").toLowerCase().replace(/ё/g, "е");
    // Spoken fractions & half-meter phrases (Unicode Cyrillic boundaries!)
    s = s.replace(/(?<![а-яa-z0-9ё])(?:полдюйма|полдюймов[а-я]*|полудюймов[а-я]*)(?![а-яa-z0-9ё])/g, "1/2")
         .replace(/(?<![а-яa-z0-9ё])(?:четверть\s+дюйма)(?![а-яa-z0-9ё])/g, "1/4")
         .replace(/(?<![а-яa-z0-9ё])(?:три\s+четверти(?:\s+дюйма)?|трехчетвертн[а-я]*)(?![а-яa-z0-9ё])/g, "3/4")
         .replace(/(?<![а-яa-z0-9ё])полтора\s+метра(?![а-яa-z0-9ё])/g, "1.5м")
         .replace(/(?<![а-яa-z0-9ё])полметра(?![а-яa-z0-9ё])/g, "0.5м")
         .replace(/(?<![а-яa-z0-9ё])пол\s+литра(?![а-яa-z0-9ё])/g, "0.5л")
         .replace(/(?<![а-яa-z0-9ё])полкило(?![а-яa-z0-9ё])/g, "0.5кг")
         .replace(/(?<![а-яa-z0-9ё])(стенка|толщина)\s+двойк[аи](?![а-яa-z0-9ё])/g, "$1 2");
    // Spoken ranges: "от 110 до 200 см" -> "110-200 см"
    s = s.replace(/(?<![а-яa-z0-9ё])от\s+(\d+(?:[.,]\d+)?)\s+до\s+(\d+(?:[.,]\d+)?)/g, "$1-$2");
    // Normalize en/em dashes between digits
    s = s.replace(/(\d)\s*[–—−]\s*(\d)/g, "$1-$2");
    const numKeys = Object.keys(NUM_WORDS).join("|");
    // Spoken word-number NxMxK: "восемь на двенадцать" -> "8x12" (never corrupt hyphenated model codes like "222-414 на 4")
    s = s.replace(new RegExp(`(?<![а-яa-z0-9ё.,-])(${numKeys}|\\d+(?:[.,]\\d+)?)\\s+на\\s+(${numKeys}|\\d+(?:[.,]\\d+)?)(?:\\s+на\\s+(${numKeys}|\\d+(?:[.,]\\d+)?))?(?![а-яa-z0-9ё-])`, "g"), (whole, a, b, c) => {
      const na = NUM_WORDS[a] || (/^\d/.test(a) ? a : null);
      const nb = NUM_WORDS[b] || (/^\d/.test(b) ? b : null);
      const nc = c ? (NUM_WORDS[c] || (/^\d/.test(c) ? c : null)) : null;
      if (!na || !nb || (c && !nc)) return whole;
      return nc ? `${na}x${nb}x${nc}` : `${na}x${nb}`;
    });
    // Spoken NxMxK: "39 на 55" -> "39x55"
    s = s.replace(/(?<![\d.,-])(\d+(?:[.,]\d+)?)\s+на\s+(\d+(?:[.,]\d+)?)(?:\s+на\s+(\d+(?:[.,]\d+)?))?(?![\d-])/g, (_, a, b, c) =>
      c ? `${a}x${b}x${c}` : `${a}x${b}`
    );
    // "60 60 стенка 2" -> "60x60 стенка 2"
    s = s.replace(/(?<![\d.,xх*×])(\d{2,3})\s+(\d{2,3})(?=\s+(?:стенк|толщин|мм|см))/g, "$1x$2");
    // Russian number words before units
    s = s.replace(new RegExp(`(?<![а-яa-z0-9ё])(${numKeys})\\s+(мм|см|м|л|мл|кг|гр|г|шт|вт|квт|в|а)(?![а-яa-z0-9ё])`, "g"), (_, w, u) =>
      `${NUM_WORDS[w] || w}${u}`
    );
    const writtenUnits = {
      миллиметр: "мм", сантиметр: "см", метр: "м",
      миллилитр: "мл", литр: "л", килограмм: "кг", грамм: "г",
      киловатт: "квт", ватт: "вт", вольт: "в", ампер: "а",
    };
    s = s.replace(/(?<![а-яa-z0-9])([а-я]+|\d+(?:[.,]\d+)?)\s+(миллиметр|сантиметр|метр|миллилитр|литр|килограмм|грамм|киловатт|ватт|вольт|ампер)(?:а|ов|ы)?(?![а-яa-z0-9])/g,
      (whole, amount, unit) => /^\d/.test(amount) || Object.hasOwn(NUM_WORDS, amount)
        ? `${NUM_WORDS[amount] || amount}${writtenUnits[unit]}` : whole);
    s = s.replace(/(?<![а-яa-z0-9ё])(на|трубку|диаметр(?:ом)?)\s+(шестнадцать|двадцать|двадцать пять|тридцать два|сорок|пятьдесят)(?![а-яa-z0-9ё])/g,
      (_, lead, word) => `${lead} ${NUM_WORDS[word] || word}`);
    s = s.replace(/(?<![а-яa-z0-9ё])(?:с\s+тремястами\s+отверстиями|трехсот)/g, "300");
    return s;
  }

  function isOutOfScope(rawStr) {
    const cleaned = norm(rawStr);
    if (!cleaned) return false;
    const question = cleaned.replace(/^(?:скажите|подскажите)(?:\s+пожалуйста)?\s+/, "");
    return OUT_OF_SCOPE_PATTERNS.some(re => re.test(cleaned) || re.test(question));
  }

  function normalizeNumberStr(n) {
    return String(n).replace(",", ".").replace(/\.0+$/, "");
  }

  function extractSpecs(rawText) {
    const low = normalizeTechCodes(fixMixedScript(String(rawText ?? "").normalize("NFKC").toLowerCase().replace(/ё/g, "е")));
    const specs = [];
    const seen = new Set();
    const push = (kind, key, raw, extra) => {
      const sig = kind + ":" + key;
      if (seen.has(sig)) return;
      seen.add(sig);
      specs.push({ kind, key, raw, ...(extra || {}) });
    };

    const consumed = [];
    const mark = (start, end) => consumed.push([start, end]);
    const isConsumed = (start, end) => consumed.some(([a, b]) => start >= a && end <= b);

    let m;
    THREAD_LENGTH_RE.lastIndex = 0;
    while ((m = THREAD_LENGTH_RE.exec(low)) !== null) {
      const length = normalizeNumberStr(m[2]);
      push("thread_length", `${m[1]}x${length}`, m[0], { num: m[1] });
      mark(m.index, m.index + m[0].length);
    }
    DIM_AXB_RE.lastIndex = 0;
    while ((m = DIM_AXB_RE.exec(low)) !== null) {
      if (isConsumed(m.index, m.index + m[0].length)) continue;
      const parts = [m[1], m[2], m[3]].filter(Boolean).map(normalizeNumberStr);
      const unit = m[4] && (m[4].startsWith("сантиметр") ? "cm" : UNIT_CANON[m[4]]);
      const key = unit ? millimetrePair(parts, unit) : parts.join("x");
      push(unit ? "dim_mm" : "dim", key, m[0], { parts, unit });
      mark(m.index, m.index + m[0].length);
    }

    FRAC_RE.lastIndex = 0;
    while ((m = FRAC_RE.exec(low)) !== null) {
      if (isConsumed(m.index, m.index + m[0].length)) continue;
      const key = `${m[1]}/${m[2]}`;
      push("frac", key, m[0]);
      mark(m.index, m.index + m[0].length);
    }

    SQUARE_MM_RE.lastIndex = 0;
    while ((m = SQUARE_MM_RE.exec(low)) !== null) {
      if (isConsumed(m.index, m.index + m[0].length)) continue;
      push("square_mm", normalizeNumberStr(m[1]), m[0]);
      mark(m.index, m.index + m[0].length);
    }

    THREAD_RE.lastIndex = 0;
    while ((m = THREAD_RE.exec(low)) !== null) {
      if (isConsumed(m.index + m[0].indexOf(m[1]), m.index + m[0].length)) continue;
      const num = m[2];
      push("thread", `m${num}`, m[1] + num, { num });
      mark(m.index + m[0].indexOf(m[1]), m.index + m[0].length);
    }

    SOCKET_RE.lastIndex = 0;
    while ((m = SOCKET_RE.exec(low)) !== null) {
      push("code", m[1].toLowerCase(), m[1]);
    }

    IP_RE.lastIndex = 0;
    while ((m = IP_RE.exec(low)) !== null) {
      push("code", m[1].replace(/\s+/g, ""), m[1]);
    }

    BREAKER_RE.lastIndex = 0;
    while ((m = BREAKER_RE.exec(low)) !== null) {
      const amp = m[2];
      if (!BREAKER_AMPS.has(amp)) continue;
      const start = m.index + m[0].indexOf(m[1]);
      if (isConsumed(start, m.index + m[0].length)) continue;
      const rawCurve = m[1].toLowerCase();
      const curve = rawCurve === "в" ? "b" : rawCurve === "с" ? "c" : rawCurve === "д" ? "d" : rawCurve;
      push("breaker", `${curve}${amp}`, m[0].trim(), { num: amp, curve });
      mark(start, m.index + m[0].length);
    }

    NUM_UNIT_RE.lastIndex = 0;
    while ((m = NUM_UNIT_RE.exec(low)) !== null) {
      const start = m.index + m[0].indexOf(m[1]);
      if (isConsumed(start, m.index + m[0].length)) continue;
      const num = normalizeNumberStr(m[1]);
      const unit = UNIT_CANON[m[2].toLowerCase()] || m[2].toLowerCase();
      push("unit", `${num}${unit}`, m[1] + m[2], { num, unit });
      mark(start, m.index + m[0].length);
    }

    PROFILE_CODE_RE.lastIndex = 0;
    while ((m = PROFILE_CODE_RE.exec(low)) !== null) {
      push("code", m[1].toLowerCase(), m[1]);
    }

    BARE_NUM_RE.lastIndex = 0;
    while ((m = BARE_NUM_RE.exec(low)) !== null) {
      const start = m.index + m[0].indexOf(m[1]);
      if (isConsumed(start, m.index + m[0].length)) continue;
      const num = normalizeNumberStr(m[1]);
      push("num", num, m[1], { num });
    }

    return specs;
  }

  function millimetrePair(parts, unit) {
    return parts.map(part => Number((Number(part) * UNIT_SCALE[unit][1]).toPrecision(12))).join("x");
  }

  function skuMatchesConstraint(skuTextNorm, skuSpecsSet, constraint, skuRawLow, brandTranslit = null) {
    if (constraint.kind === "dim_mm") {
      const { key, parts } = constraint;
      const reversed = parts.length === 2 ? key.split("x").reverse().join("x") : key;
      return skuSpecsSet.has("dim_mm:" + key) || skuSpecsSet.has("dim_mm:" + reversed) ||
        skuSpecsSet.has("dim:" + key) || skuSpecsSet.has("dim:" + reversed);
    }
    if (constraint.kind === "dim") {
      if (skuSpecsSet.has("dim:" + constraint.key) || skuSpecsSet.has("dim_mm:" + constraint.key)) return true;
      if (constraint.parts && constraint.parts.length === 2) {
        const [a, b] = constraint.parts.map(Number);
        if (Number.isFinite(a) && Number.isFinite(b)) {
          const rev = `${constraint.parts[1]}x${constraint.parts[0]}`;
          if (skuSpecsSet.has("dim:" + rev)) return true;
        }
      }
      const compactKey = constraint.key.replace(/\./g, "[.,]");
      const compactTitle = skuRawLow.replace(/\s+/g, "").replace(/[х×*]/g, "x");
      return new RegExp(`(?<!\\d)${compactKey}(?!\\d)`).test(compactTitle);
    }
    if (constraint.kind === "frac") {
      return skuSpecsSet.has("frac:" + constraint.key) ||
        new RegExp(`(?<!\\d)${constraint.key.replace("/", "\\s*\\/\\s*")}(?!\\d)`).test(skuRawLow);
    }
    if (constraint.kind === "thread") {
      const n = constraint.num;
      return skuSpecsSet.has("thread:m" + n) ||
        new RegExp(`(?:^|[^а-яa-z0-9])[mм]${n}(?=$|[^0-9])`).test(skuRawLow);
    }
    if (constraint.kind === "thread_length") {
      return skuSpecsSet.has("thread_length:" + constraint.key) ||
        (skuSpecsSet.has("thread:m" + constraint.num) && skuSpecsSet.has("dim:" + constraint.key));
    }
    if (constraint.kind === "square_mm") return skuSpecsSet.has("square_mm:" + constraint.key);
    if (constraint.kind === "breaker") {
      if (skuSpecsSet.has("breaker:" + constraint.key)) return true;
      const cMap = { b: "[bв]", c: "[cс]", d: "[dд]" };
      const cPat = cMap[constraint.curve] || constraint.curve;
      return new RegExp(`(?:^|[^а-яa-z0-9])${cPat}${constraint.num}[aа]?(?=$|[^0-9])`, "i").test(skuRawLow);
    }
    if (constraint.kind === "unit") {
      if (skuSpecsSet.has("unit:" + constraint.key)) return true;
      if (constraint.unit === "a") {
        for (const s of skuSpecsSet) {
          if (s.startsWith("breaker:") && s.slice(9) === constraint.num) return true;
        }
        if (new RegExp(`(?:^|[^а-яa-z0-9])[bcdвсд]${constraint.num}[aа]?(?=$|[^0-9])`, "i").test(skuRawLow)) return true;
      }
      const requested = UNIT_SCALE[constraint.unit];
      if (requested) for (const [unit, [dimension, scale]] of Object.entries(UNIT_SCALE)) {
        if (unit === constraint.unit || dimension !== requested[0]) continue;
        const value = Number((Number(constraint.num) * requested[1] / scale).toPrecision(12));
        if (skuSpecsSet.has(`unit:${value}${unit}`)) return true;
      }
      if (constraint.unit === "k" && Number(constraint.num) >= 1000) {
        const kk = Number((Number(constraint.num) / 1000).toPrecision(12));
        if (skuSpecsSet.has(`unit:${kk}k`)) return true;
        const kkEsc = String(kk).replace(".", "[.,]");
        if (new RegExp(`(?:^|[^0-9.,])${kkEsc}\\s*(?:к|k)(?=$|[^а-яa-z])`).test(skuRawLow)) return true;
      }
      const nEsc = constraint.num.replace(".", "[.,]");
      const uRe = unitRegexFor(constraint.unit);
      // Handle concatenated ERP specs like "200LM4000K", "Ф125ММ", "D=125", "Д10СМ", "H36", "70-110СМ", "45ММХ45М"
      if (new RegExp(`(?:^|[^0-9.,])${nEsc}\\s*(?:${uRe})(?=$|[^а-яa-z]|[xх×*])`).test(skuRawLow)) return true;
      if (requested && requested[0] === "length") {
        const mm = Number((Number(constraint.num) * requested[1]).toPrecision(12));
        const cm = Number((mm / 10).toPrecision(12));
        const mVal = Number((mm / 1000).toPrecision(12));
        const lengthTokens = new Set([String(mm), String(cm), String(mVal)]);
        for (const s of skuSpecsSet) {
          if (s.startsWith("dim_mm:")) {
            const sides = s.slice(7).split("x");
            if (sides.includes(String(mm))) return true;
          } else if (s.startsWith("dim:")) {
            const sides = s.slice(4).split("x");
            if (sides.some(side => lengthTokens.has(side))) return true;
          }
        }
      }
      return new RegExp(`(?<!\\d)${nEsc}\\s*(?:${uRe})?(?=$|[^0-9])`).test(skuRawLow) &&
        skuSpecsSet.has("num:" + constraint.num);
    }
    if (constraint.kind === "code") {
      if (skuSpecsSet.has("code:" + constraint.key)) return true;
      const alts = CODE_ALIASES[constraint.key] || [constraint.key];
      for (const alt of alts) {
        if (skuSpecsSet.has("code:" + alt)) return true;
        const esc = alt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`(?:^|[^а-яa-z0-9])${esc}(?=$|[^а-яa-z0-9])`).test(skuRawLow)) return true;
      }
      return false;
    }
    if (constraint.kind === "num") {
      const n = constraint.num;
      if (skuSpecsSet.has("num:" + n)) return true;
      for (const s of skuSpecsSet) {
        if (s.startsWith("unit:" + n) && !/^\d/.test(s.slice(5 + n.length))) return true;
        if (s === "thread:m" + n) return true;
        if (s.startsWith("dim:") && s.slice(4).split("x").includes(n)) return true;
        if (s.startsWith("frac:" + n + "/")) return true;
      }
      const nEsc = n.replace(".", "[.,]");
      // Also match "D=125", "Ф125", "L-1500", "H36", "Д10", "70-110"
      return new RegExp(`(?:^|[^0-9.,]|ф|d=?|l-?|h|д)${nEsc}(?:мм|mm|см|cm|м|m|л|l|мл|ml|кг|kg|вт|w|а|a|x|х|×|/|-|\\s|$)`).test(skuRawLow);
    }
    if (constraint.kind === "brand") {
      const candidates = [constraint.key];
      if (brandTranslit && Array.isArray(brandTranslit[constraint.key])) {
        candidates.push(...brandTranslit[constraint.key]);
      }
      for (const ck of candidates) {
        const esc = ck.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`(?:^|[^а-яa-z0-9])${esc}(?=$|[^а-яa-z0-9])`).test(skuRawLow)) return true;
      }
      return false;
    }
    return false;
  }

  function unitRegexFor(canon) {
    const map = {
      mm: "мм|mm", cm: "см|cm", m: "м|m", l: "л|l", ml: "мл|ml",
      kg: "кг|kg", g: "гр|г|g", w: "вт|w", kw: "квт|kw",
      v: "в|v", a: "а|a", bar: "бар|bar", j: "дж", nm: "нм|nm",
      lm: "лм|lm", k: "к|k", pcs: "шт",
    };
    return map[canon] || canon;
  }

  function parseQuery(rawInput, knownBrands) {
    const raw = String(rawInput ?? "").normalize("NFKC").trim();
    const explicitSku = raw.match(/^(?:где\s+)?(?:артикул|арт\.?|sku|код|номер)\s*[:№#]?\s*([0-9\s\-‐‑–]+)$/i);
    const skuCandidate = (explicitSku?.[1] || raw).replace(/[\s\-‐‑–]/g, "");
    const isSku = /^\d+$/.test(skuCandidate) && skuCandidate.length >= 1;

    let explicitEmbeddedSku = false;
    const embeddedSkus = [];
    if (!isSku) {
      const embExpRe = /(?:^|[\s,(])(?:артикул|арт\.?|sku|код|№)\s*[:№#]?\s*(\d{5,10})(?=$|[\s,.)!?;:])/gi;
      let em;
      while ((em = embExpRe.exec(raw)) !== null) {
        explicitEmbeddedSku = true;
        if (!embeddedSkus.includes(em[1])) embeddedSkus.push(em[1]);
      }
      const embNumRe = /(?:^|[^\d])(\d{6,10})(?!\d)/g;
      while ((em = embNumRe.exec(raw)) !== null) {
        if (!embeddedSkus.includes(em[1])) embeddedSkus.push(em[1]);
      }
    }

    const mixedFixed = fixMixedScript(raw);
    const techFixed = normalizeTechCodes(mixedFixed);
    const outOfScope = !isSku && isOutOfScope(mixedFixed);
    const normalized = norm(techFixed);
    const { text: intentNorm, hadPrefix: hasServicePrefix } = stripServicePrefix(normalized);
    const serviceQuestion = /^(?:(?:подскажите|скажите)\s+)?(?:где|куда|к\s+кому|с\s+кем|к\s+какой\s+кассе|в\s+какую\s+сторону\s+идти|хочу\s+заказать|могу\s+ли|можно\s+ли|есть\s+ли)\s+/.test(normalized) ||
      /^(?:на\s+)?(?:первом|втором|[12])\s+этаже\s+где\s+/.test(normalized) ||
      /(?:^|\s)подскажите\s+где\s+/.test(normalized) ||
      /^как\s+(?:с\s+коляской\s+)?(?:подняться|спуститься|выехать)\s+/.test(normalized);

    // Strip conversational wrappers, extract negation clauses, and normalize spoken dimensions
    const { text: wrappedClean, stripped: wrapperStripped } = stripSearchWrappers(techFixed);
    const { text: positiveSearchText, negatedTokens } = extractNegation(wrappedClean);
    const dimsFixed = normalizeSpokenDims(positiveSearchText || wrappedClean);
    const searchNorm = norm(dimsFixed);

    const isPureLatinInput = /^[a-z\s\[\];',.0-9\/\-]+$/i.test(raw) && /[a-z]{2,}/i.test(raw);
    const layoutCandidate = isPureLatinInput ? swapLayout(raw) : null;
    const layoutNorm = layoutCandidate ? norm(layoutCandidate) : null;

    const rawLow = dimsFixed.toLowerCase().replace(/ё/g, "е");
    const rawSpecs = extractSpecs(rawLow);

    const specRawTokens = new Set();
    for (const s of rawSpecs) {
      if (s.kind === "dim" || s.kind === "dim_mm" || s.kind === "frac" || s.kind === "num" || s.kind === "unit" ||
          s.kind === "thread" || s.kind === "thread_length" || s.kind === "square_mm" || s.kind === "breaker") {
        for (const t of norm(s.raw).split(" ")) if (t) specRawTokens.add(t);
      }
    }

    const modelCodes = [];
    if (!isSku) {
      MODEL_CODE_RE.lastIndex = 0;
      let mm;
      while ((mm = MODEL_CODE_RE.exec(rawLow)) !== null) {
        const tok = mm[1].toLowerCase();
        if (TECH_LATIN.has(tok)) continue;
        if (/^(?:ip|gu|gx|e)\d/.test(tok)) continue;
        if (/^\d+(?:mm|cm|ml|kg|kw|nm|lm|bar|pcs|w|v|a|k|m|l|g)$/.test(tok)) continue;
        if (/^[a-z]?\d+(?:[a-z]{1,2})$/.test(tok) && /^(?:w|v|a|k|m|l|g|mm|cm|ml|kg|kw|nm|lm)$/.test(tok.replace(/^[a-z]?\d+/, ""))) continue;
        if (/^[bcd]\d{1,3}a?$/.test(tok) && BREAKER_AMPS.has(tok.replace(/^[bcd]|a$/g, ""))) continue;
        if (rawSpecs.some(s => (s.kind === "unit" || s.kind === "breaker" || s.kind === "code" || s.kind === "thread") && norm(s.raw) === norm(tok))) continue;
        if (!modelCodes.includes(tok)) modelCodes.push(tok);
      }
    }

    const allTokens = tokens(rawLow);
    const semanticTokens = [];
    const brandConstraints = [];
    const brandSet = knownBrands instanceof Set ? knownBrands : new Set();

    for (const tok of allTokens) {
      if (/^\d+$/.test(tok)) continue;
      if (specRawTokens.has(tok) && (/\d/.test(tok) || /^сантиметр(?:а|ов)?$/.test(tok))) continue;
      if (rawSpecs.some(s => s.kind === "breaker" && s.key === tok)) continue;
      if (rawSpecs.some(s => s.kind === "code" && s.key === tok &&
          /^(?:e\d{2}|gu\d|gx\d|g[49]|ip\d+|led|smd|rgb|usb|din|ral|cd|ud|cw|uw|sds)$/.test(s.key))) continue;
      if (UNIT_CANON[tok] && rawSpecs.some(s => s.unit === UNIT_CANON[tok])) continue;
      if (MEASUREMENT_FILLER.has(tok)) continue;
      if (/^[a-zа-я]{3,}$/.test(tok) && !TECH_LATIN.has(tok) && brandSet.has(tok)) {
        brandConstraints.push({ kind: "brand", key: tok, raw: tok });
        continue;
      }
      if (tok.length === 1 && !/[а-я]/.test(tok)) continue;
      if (tok === "про" && brandConstraints.length) continue;
      semanticTokens.push(tok);
    }

    const constraints = [...rawSpecs, ...brandConstraints];
    const purpose = dimsFixed.match(/^(.+?)\s+для\s+\S/);
    const purposeWords = purpose ? tokens(purpose[1]) : [];
    const purposeHeadTokens = semanticTokens.filter(t => purposeWords.includes(t));

    const hasProductModifier = allTokens.some(t =>
      PRODUCT_MODIFIER_STEMS.some(st => t.startsWith(st))
    );

    return {
      raw,
      skuCandidate: isSku ? skuCandidate : null,
      isSku,
      embeddedSkus,
      explicitEmbeddedSku,
      isOutOfScope: outOfScope,
      mixedFixed,
      mixedChanged: mixedFixed !== raw && /[а-яё]/i.test(mixedFixed),
      normalized,
      searchNorm: searchNorm || normalized,
      searchText: dimsFixed,
      positiveSearchText,
      negatedTokens,
      modelCodes,
      wrapperStripped,
      intentNorm,
      hasServicePrefix,
      serviceQuestion,
      hasProductModifier,
      isPureLatinInput,
      layoutCandidate,
      layoutNorm,
      allTokens,
      semanticTokens,
      purposeHeadTokens,
      constraints,
    };
  }

  return {
    STOP_WORDS,
    TECH_LATIN,
    CODE_ALIASES,
    MEASUREMENT_FILLER,
    norm,
    tokens,
    cleanTitleForIndex,
    fixMixedScript,
    normalizeTechCodes,
    extractNegation,
    swapLayout,
    stripServicePrefix,
    stripSearchWrappers,
    normalizeSpokenDims,
    isOutOfScope,
    extractSpecs,
    skuMatchesConstraint,
    parseQuery,
    translitKeys,
  };
});
