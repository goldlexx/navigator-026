/* Systemic, offline, local-first search engine for Navigator 026 V9.5.
   Powered by MiniSearch (MIT), pure-JS Russian Snowball stemmer (BSD-3-Clause),
   compact offline pymorphy3 irregular lemmaMap, structured attribute parser,
   and verified construction domain dictionary.
   Usable identically in Browser Web Worker and Node.js. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    const MiniSearch = require("./vendor/minisearch/minisearch.cjs");
    const SnowballRu = require("./snowball-ru.js");
    const QueryParser = require("./query-parser.js");
    let BuyerNaming = null;
    try { BuyerNaming = require("./buyer-naming.js"); } catch { /* optional fallback */ }
    module.exports = factory(MiniSearch, SnowballRu, QueryParser, BuyerNaming);
  } else {
    root.NavigatorSearchV95 = factory(root.MiniSearch, root.SnowballRu, root.NavigatorQueryParser, root.NavigatorBuyerNaming || null);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (MiniSearch, SnowballRu, QueryParser, BuyerNaming) {
  const { norm, tokens, cleanTitleForIndex, extractSpecs, skuMatchesConstraint, parseQuery } = QueryParser;

  // Curated UX-13 brand, product-line and model registry (live-verified against `exact` at create() time;
  // no hardcoded department lists or addresses).
  const UX13_ENTITIES = [
    ["knauf", "brand", "Knauf", ["knauf", "кнауф"], ["knauf", "кнауф"], "token"],
    ["iek", "brand", "IEK", ["iek", "иэк"], ["iek", "иэк"], "token"],
    ["unis", "brand", "Unis", ["unis", "юнис"], ["unis", "юнис"], "token"],
    ["makita", "brand", "Makita", ["makita", "макита"], ["makita"], "token"],
    ["ceresit", "brand", "Ceresit", ["ceresit", "церезит"], ["ceresit", "церезит"], "token"],
    ["vetonit", "brand", "Vetonit", ["vetonit", "ветонит"], ["vetonit"], "token"],
    ["plitonit", "brand", "Plitonit", ["plitonit", "плитонит"], ["plitonit", "плитонит"], "token"],
    ["cemmix", "brand", "Cemmix", ["cemmix", "цеммикс"], ["cemmix"], "token"],
    ["glims", "brand", "Glims", ["glims", "глимс"], ["glims"], "token"],
    ["технониколь", "brand", "Технониколь", ["технониколь", "technonicol"], ["технониколь"], "token"],
    ["пеноплэкс", "brand", "Пеноплэкс", ["пеноплэкс", "пеноплекс", "penoplex"], ["пеноплэкс", "penoplex", "пеноплекс"], "contextual"],
    ["axton", "brand", "Axton", ["axton", "акстон"], ["axton"], "token"],
    ["monlid", "brand", "Monlid", ["monlid", "монлид"], ["monlid", "монлид"], "token"],
    ["artens", "brand", "Artens", ["artens", "артенс"], ["artens"], "token"],
    ["standers", "brand", "Standers", ["standers", "стандерс"], ["standers"], "token"],
    ["kreaforta", "brand", "Kreaforta", ["kreaforta", "креафорта"], ["kreaforta"], "token"],
    ["dilwis", "brand", "Dilwis", ["dilwis", "дилвис"], ["dilwis"], "token"],
    ["quick-deck", "brand", "Quick Deck", ["quick deck", "quickdeck", "квик дек"], ["quickdeck", "quick deck"], "token"],
    ["docke", "brand", "Docke", ["docke", "döcke", "деке"], ["docke"], "token"],
    ["ultralam", "brand", "Ultralam", ["ultralam", "ультралам"], ["ultralam"], "token"],
    ["roto", "brand", "Roto", ["roto", "рото"], ["roto"], "contextual"],
    ["palladium", "brand", "Palladium", ["palladium", "палладиум"], ["palladium"], "token"],
    ["legrand", "brand", "Legrand", ["legrand", "легранд"], ["legrand"], "token"],
    ["lezard", "brand", "Lezard", ["lezard", "лезард"], ["lezard"], "token"],
    ["lexman", "brand", "Lexman", ["lexman", "лексман"], ["lexman"], "token"],
    ["duwi", "brand", "Duwi", ["duwi", "дюви"], ["duwi"], "token"],
    ["ekf", "brand", "EKF", ["ekf", "екф", "экф"], ["ekf"], "token"],
    ["dekraft", "brand", "Dekraft", ["dekraft", "декрафт"], ["dekraft"], "token"],
    ["rexant", "brand", "Rexant", ["rexant", "рексант"], ["rexant"], "token"],
    ["equation", "brand", "Equation", ["equation", "эквейшн"], ["equation"], "token"],
    ["oxion", "brand", "Oxion", ["oxion", "оксион"], ["oxion"], "token"],
    ["elitech", "brand", "Elitech", ["elitech", "элитеч"], ["elitech"], "token"],
    ["dexter", "brand", "Dexter", ["dexter", "декстер"], ["dexter"], "token"],
    ["вихрь", "brand", "Вихрь", ["вихрь", "vihr"], ["вихрь"], "contextual"],
    ["ресанта", "brand", "Ресанта", ["ресанта", "resanta"], ["ресанта"], "token"],
    ["deko", "brand", "Deko", ["deko", "деко"], ["deko", "деко"], "token"],
    ["einhell", "brand", "Einhell", ["einhell", "айнхель", "эйнхель"], ["einhell"], "token"],
    ["denzel", "brand", "Denzel", ["denzel", "дензел"], ["denzel"], "token"],
    ["kwb", "brand", "KWB", ["kwb", "квб"], ["kwb"], "token"],
    ["vira", "brand", "Vira", ["vira", "вира"], ["vira"], "token"],
    ["kranz", "brand", "Kranz", ["kranz", "кранц"], ["kranz"], "token"],
    ["matrix", "brand", "Matrix", ["matrix", "матрикс"], ["matrix"], "contextual"],
    ["bellota", "brand", "Bellota", ["bellota", "беллота"], ["bellota"], "token"],
    ["felo", "brand", "Felo", ["felo", "фело"], ["felo"], "token"],
    ["sparta", "brand", "Sparta", ["sparta", "спарта"], ["sparta"], "token"],
    ["oasis", "brand", "Oasis", ["oasis", "оазис"], ["oasis", "оазис"], "contextual"],
    ["abgres", "brand", "ABGRES", ["abgres", "абгрес"], ["abgres"], "token"],
    ["litokol", "brand", "Litokol", ["litokol", "литокол"], ["litokol"], "token"],
    ["cersanit", "brand", "Cersanit", ["cersanit", "церсанит"], ["cersanit"], "token"],
    ["iddis", "brand", "Iddis", ["iddis", "иддис"], ["iddis"], "token"],
    ["frap", "brand", "Frap", ["frap", "фрап"], ["frap"], "token"],
    ["gappo", "brand", "Gappo", ["gappo", "гаппо"], ["gappo"], "token"],
    ["sensea", "brand", "Sensea", ["sensea", "сенсеа"], ["sensea"], "token"],
    ["konsensa", "brand", "Konsensa", ["konsensa", "консенса"], ["konsensa"], "token"],
    ["osgard", "brand", "OSGARD", ["osgard", "осгард"], ["osgard"], "token"],
    ["am.pm", "brand", "AM.PM", ["am.pm", "ам.пм"], ["am pm"], "token"],
    ["stout", "brand", "Stout", ["stout", "стаут"], ["stout"], "token"],
    ["valfex", "brand", "Valfex", ["valfex", "валфекс"], ["valfex"], "token"],
    ["valtec", "brand", "Valtec", ["valtec", "валтек"], ["valtec"], "token"],
    ["uni-fitt", "brand", "Uni-Fitt", ["uni-fitt", "юни-фитт"], ["uni fitt"], "token"],
    ["rifar", "brand", "Rifar", ["rifar", "рифар"], ["rifar", "рифар"], "token"],
    ["rommer", "brand", "Rommer", ["rommer", "роммер"], ["rommer"], "token"],
    ["mcalpine", "brand", "McAlpine", ["mcalpine", "макалпайн"], ["mcalpine"], "token"],
    ["bugatti", "brand", "Bugatti", ["bugatti", "бугатти"], ["bugatti"], "token"],
    ["аквафор", "brand", "Аквафор", ["аквафор", "aquaphor"], ["аквафор"], "token"],
    ["гейзер", "brand", "Гейзер", ["гейзер", "geyser"], ["гейзер"], "contextual"],
    ["барьер", "brand", "Барьер", ["барьер", "barrier"], ["барьер", "barrier"], "contextual"],
    ["gardena", "brand", "Gardena", ["gardena", "гардена"], ["gardena"], "token"],
    ["geolia", "brand", "Geolia", ["geolia", "геолия"], ["geolia"], "token"],
    ["seminis", "brand", "Seminis", ["seminis", "семинис"], ["seminis"], "token"],
    ["plantic", "brand", "Plantic", ["plantic", "плантик"], ["plantic"], "token"],
    ["bona-forte", "brand", "Bona Forte", ["bona forte", "бона форте"], ["bona forte"], "token"],
    ["patriot", "brand", "Patriot", ["patriot", "патриот"], ["patriot", "патриот"], "token"],
    ["forester", "brand", "Forester", ["forester", "форестер"], ["forester"], "token"],
    ["ingreen", "brand", "Ingreen", ["ingreen", "ингрин"], ["ingreen"], "token"],
    ["greenworks", "brand", "Greenworks", ["greenworks", "гринворкс"], ["greenworks"], "token"],
    ["worx", "brand", "Worx", ["worx", "воркс"], ["worx"], "token"],
    ["daewoo", "brand", "Daewoo", ["daewoo", "дэу"], ["daewoo"], "token"],
    ["mosquitall", "brand", "Mosquitall", ["mosquitall", "москитол"], ["mosquitall", "москитол"], "token"],
    ["sormat", "brand", "Sormat", ["sormat", "сормат"], ["sormat"], "token"],
    ["apecs", "brand", "Apecs", ["apecs", "апекс"], ["apecs", "апекс"], "token"],
    ["armex", "brand", "Armex", ["armex", "армекс"], ["armex"], "token"],
    ["luxens", "brand", "Luxens", ["luxens", "люксенс"], ["luxens"], "token"],
    ["dali", "brand", "Dali", ["dali", "дали"], ["dali", "дали"], "contextual"],
    ["synergetic", "brand", "Synergetic", ["synergetic", "синергетик"], ["synergetic"], "token"],
    ["prosept", "brand", "Prosept", ["prosept", "просепт"], ["prosept"], "token"],
    ["linnimax", "brand", "Linnimax", ["linnimax", "линнимакс"], ["linnimax"], "token"],
    ["parade", "brand", "Parade", ["parade", "парад"], ["parade"], "contextual"],
    ["dufa", "brand", "Dufa", ["dufa", "düfa", "дюфа"], ["dufa"], "token"],
    ["jobi", "brand", "Jobi", ["jobi", "йоби"], ["jobi"], "token"],
    ["tytan", "brand", "Tytan", ["tytan"], ["tytan"], "token"],
    ["kudo", "brand", "Kudo", ["kudo", "кудо"], ["kudo"], "token"],
    ["vixen", "brand", "Vixen", ["vixen", "виксен"], ["vixen"], "token"],
    ["unibob", "brand", "Unibob", ["unibob", "юнибоб"], ["unibob"], "token"],
    ["inspire", "brand", "Inspire", ["inspire", "инспайр"], ["inspire"], "token"],
    ["breesal", "brand", "Breesal", ["breesal", "бризаль"], ["breesal"], "token"],
    ["uniel", "brand", "Uniel", ["uniel", "юниэль"], ["uniel"], "token"],
    ["osram", "brand", "Osram", ["osram", "осрам"], ["osram"], "token"],
    ["volpe", "brand", "Volpe", ["volpe", "вольпе"], ["volpe"], "token"],
    ["bellight", "brand", "Bellight", ["bellight", "беллайт"], ["bellight"], "token"],
    ["voltega", "brand", "Voltega", ["voltega", "вольтега"], ["voltega"], "token"],
    ["wolta", "brand", "Wolta", ["wolta", "вольта"], ["wolta"], "token"],
    ["vitaluce", "brand", "Vitaluce", ["vitaluce", "виталюче"], ["vitaluce"], "token"],
    ["freya", "brand", "Freya", ["freya", "фрея"], ["freya"], "token"],
    ["gauss", "brand", "Gauss", ["gauss", "гаусс"], ["gauss"], "token"],
    ["luminarte", "brand", "Luminarte", ["luminarte", "люминарте"], ["luminarte"], "token"],
    ["spaceo", "brand", "Spaceo", ["spaceo", "спейсео"], ["spaceo"], "token"],
    ["larvij", "brand", "Larvij", ["larvij", "ларвидж"], ["larvij"], "token"],
    ["delinia", "brand", "Delinia", ["delinia", "делиния"], ["delinia"], "token"],
    ["mallony", "brand", "Mallony", ["mallony", "маллони"], ["mallony"], "token"],
    ["esko", "brand", "Esko", ["esko", "эско"], ["esko"], "token"],
    ["haiba", "brand", "Haiba", ["haiba", "хайба"], ["haiba"], "token"],
    ["firmax", "brand", "Firmax", ["firmax", "фирмакс"], ["firmax"], "token"],
    ["maunfeld", "brand", "Maunfeld", ["maunfeld", "маунфелд"], ["maunfeld"], "token"],
    ["haier", "brand", "Haier", ["haier", "хайер"], ["haier"], "token"],
    ["midea", "brand", "Midea", ["midea", "мидеа"], ["midea"], "token"],
    ["florentina", "brand", "Florentina", ["florentina", "флорентина"], ["florentina"], "token"],
    ["granfest", "brand", "GranFest", ["granfest", "гранфест"], ["granfest"], "token"],
    ["elikor", "brand", "Elikor", ["elikor", "эликор"], ["elikor"], "token"],
    ["huter", "brand", "Huter", ["huter", "хутер"], ["huter"], "token"],
    ["weissgauff", "brand", "Weissgauff", ["weissgauff", "вайсгауф", "вейсгауф"], ["weissgauff"], "token"],
    ["karcher", "brand", "Karcher", ["karcher", "kärcher", "керхер"], ["karcher"], "token"],
    ["thermex", "brand", "Thermex", ["thermex", "термекс"], ["thermex", "термекс"], "token"],
    ["laufen", "brand", "Laufen", ["laufen", "лауфен"], ["laufen"], "token"],
    ["hansa", "brand", "Hansa", ["hansa", "ханса"], ["hansa"], "token"],
    ["aquario", "brand", "Aquario", ["aquario", "акварио"], ["aquario"], "token"],
    ["rehau", "brand", "Rehau", ["rehau", "рехау"], ["rehau", "рехау"], "token"],
    ["systec", "brand", "Systec", ["systec", "систек"], ["systec"], "token"],
    ["vertex", "brand", "Vertex", ["vertex", "вертекс"], ["vertex"], "token"],
    ["vertextools", "brand", "VertexTools", ["vertextools", "вертекстулс"], ["vertextools"], "token"],
    ["gardex", "brand", "Gardex", ["gardex", "гардекс"], ["gardex"], "token"],
    ["ballu", "brand", "Ballu", ["ballu", "баллу"], ["ballu"], "token"],
    ["abus", "brand", "Abus", ["abus", "абус"], ["abus"], "token"],
    ["camelion", "brand", "Camelion", ["camelion", "камелион"], ["camelion"], "token"],
    ["geberit", "brand", "Geberit", ["geberit", "геберит"], ["geberit"], "token"],
    ["escada", "brand", "Escada", ["escada", "эскада"], ["escada"], "token"],
    ["damixa", "brand", "Damixa", ["damixa", "дамикса"], ["damixa"], "token"],
    ["norton", "brand", "Norton", ["norton", "нортон"], ["norton", "нортон"], "token"],
    ["grass", "brand", "Grass", ["grass", "грасс"], ["grass"], "token"],
    ["penosil", "brand", "Penosil", ["penosil", "пеносил"], ["penosil"], "token"],
    ["волма", "brand", "Волма", ["волма", "volma"], ["волма", "volma"], "token"],
    ["электролюкс", "brand", "Электролюкс", ["электролюкс", "electrolux"], ["electrolux"], "token"],
    ["hammerite", "brand", "Hammerite", ["hammerite", "хаммерайт"], ["hammerite"], "token"],
    ["philips", "brand", "Philips", ["philips", "филипс"], ["philips"], "token"],
    ["roca", "brand", "Roca", ["roca", "рока"], ["roca"], "token"],
    ["palisad", "brand", "Palisad", ["palisad", "палисад"], ["palisad"], "token"],
    ["soudal", "brand", "Soudal", ["soudal", "соудал"], ["soudal"], "token"],
    ["werkel", "brand", "Werkel", ["werkel", "веркель"], ["werkel"], "token"],
    ["dulux", "brand", "Dulux", ["dulux", "дюлукс"], ["dulux"], "token"],
    ["bostik", "brand", "Bostik", ["bostik", "бостик"], ["bostik"], "token"],
    ["bergauf", "brand", "Bergauf", ["bergauf", "бергауф"], ["bergauf"], "token"],
    ["neomid", "brand", "Neomid", ["neomid", "неомид"], ["neomid", "неомид"], "token"],
    ["pinotex", "brand", "Pinotex", ["pinotex", "пинотекс"], ["pinotex"], "token"],
    ["сенеж", "brand", "Сенеж", ["сенеж", "senezh"], ["сенеж"], "token"],
    ["kapro", "brand", "Kapro", ["kapro", "капро"], ["kapro"], "token"],
    ["dorma", "brand", "Dorma", ["dorma", "дорма"], ["dorma"], "token"],
    ["condtrol", "brand", "Condtrol", ["condtrol", "кондтрол"], ["condtrol"], "token"],
    ["zitrek", "brand", "Zitrek", ["zitrek", "зитрек"], ["zitrek"], "token"],
    ["esab", "brand", "ESAB", ["esab", "эсаб"], ["esab"], "token"],
    ["smartbuy", "brand", "Smartbuy", ["smartbuy", "смартбай"], ["smartbuy"], "token"],
    ["veka", "brand", "Veka", ["veka", "века"], ["veka"], "token"],
    ["caleo", "brand", "Caleo", ["caleo", "калео"], ["caleo"], "token"],
    ["eurosvet", "brand", "Eurosvet", ["eurosvet", "евросвет"], ["eurosvet"], "token"],
    ["marshall", "brand", "Marshall", ["marshall", "маршалл"], ["marshall"], "token"],
    ["milardo", "brand", "Milardo", ["milardo", "милардо"], ["milardo"], "token"],
    ["акватек", "brand", "Акватек", ["акватек", "aquatek"], ["aquatek"], "token"],
    ["tikkivala", "brand", "Tikkivala", ["tikkivala", "тиккивала"], ["tikkivala"], "token"],
    ["flexione", "brand", "Flexione", ["flexione", "флексион"], ["flexione"], "token"],
    ["internika", "brand", "Internika", ["internika", "интерника"], ["internika"], "token"],
    ["valma", "brand", "Valma", ["valma", "вальма"], ["valma"], "token"],
    ["luxium", "brand", "Luxium", ["luxium", "люксиум"], ["luxium"], "token"],
    ["ritter", "brand", "Ritter", ["ritter", "риттер"], ["ritter"], "token"],
    ["krafter", "brand", "Krafter", ["krafter", "крафтер"], ["krafter"], "token"],
    ["glade", "brand", "Glade", ["glade", "глейд"], ["glade"], "token"],
    ["rotband", "line", "Rotband", ["rotband", "ротбанд"], ["ротбанд"], "token"],
    ["fugen", "line", "Fugen", ["fugen", "фуген"], ["фуген"], "token"],
    ["perlfix", "line", "Perlfix", ["perlfix", "перлфикс"], ["перлфикс"], "token"],
    ["teplon", "line", "Teplon", ["teplon", "теплон"], ["теплон"], "token"],
    ["knauf-therm", "line", "Knauf Therm", ["knauf therm", "кнауф терм"], ["knauf therm"], "token"],
    ["теплоknauf", "line", "ТеплоKNAUF", ["теплоknauf", "теплокнауф"], ["теплоknauf"], "token"],
    ["акустиknauf", "line", "АкустиKNAUF", ["акустиknauf", "акустикнауф"], ["акустиknauf"], "token"],
    ["etika", "line", "Etika", ["etika", "этика"], ["etika"], "token"],
    ["valena", "line", "Valena", ["valena", "валена"], ["valena"], "token"],
    ["quteo", "line", "Quteo", ["quteo", "кутео"], ["quteo"], "token"],
    ["glossa", "line", "Glossa", ["glossa", "глосса"], ["glossa"], "token"],
    ["atlasdesign", "line", "AtlasDesign", ["atlasdesign", "атласдизайн"], ["atlasdesign"], "token"],
    ["litochrom", "line", "Litochrom", ["litochrom", "литохром"], ["litochrom"], "token"],
    ["starlike", "line", "Starlike", ["starlike", "старлайк"], ["starlike"], "token"],
    ["rifar-monolit", "line", "Rifar Monolit", ["rifar monolit", "рифар монолит"], ["rifar monolit"], "token"],
    ["spaceo-kub", "line", "Spaceo KUB", ["spaceo kub", "спейсео куб"], ["spaceo kub"], "token"],
    ["konsensa-kub", "line", "Konsensa KUB", ["konsensa kub", "консенса куб"], ["konsensa kub"], "token"],
    ["roto-swing", "line", "Roto Swing", ["roto swing", "рото свинг"], ["roto swing"], "token"],
    ["dufatex", "line", "Dufatex", ["dufatex", "дюфатекс"], ["dufatex"], "token"],
    ["plitosil", "line", "Plitosil", ["plitosil", "плитосил"], ["plitosil"], "token"],
    ["hr2470", "model", "HR2470", ["hr2470"], ["hr2470"], "token"],
    ["brite", "line", "Brite", ["brite", "брайт"], ["brite"], "token"],
    ["ga9050", "model", "GA9050", ["ga9050"], ["ga9050"], "token"],
    ["ga9020", "model", "GA9020", ["ga9020"], ["ga9020"], "token"],
    ["tm3000c", "model", "TM3000C", ["tm3000c"], ["tm3000c"], "token"],
    ["mih65782", "model", "MIH65782", ["mih65782"], ["mih65782"], "token"],
    ["mid45s130i", "model", "MID45S130I", ["mid45s130i"], ["mid45s130i"], "token"],
    ["mid60s130i", "model", "MID60S130I", ["mid60s130i"], ["mid60s130i"], "token"],
    ["mg643tgb", "model", "MG643TGB", ["mg643tgb"], ["mg643tgb"], "token"],
    ["bosch", "brand", "Bosch", ["bosch", "бош"], [], "negative"],
  ];

  // Generic words never treated as standalone brands even if present in lexicon `brands`.
  const BRAND_NOISE = new Set([
    "aaa", "air", "active", "base", "bim", "black", "cat", "clip", "coat", "cob", "cream",
    "cyl", "din", "diy", "drive", "eco", "epdm", "era", "euro", "eva", "evo", "first", "fix",
    "flash", "force", "forma", "ftp", "grace", "light", "max", "mini", "plus", "pro", "smart",
    "stone", "style", "white", "wood", "деко",
  ]);
  const EXTRA_ERP_ABBREV = {
    "св-к": "светильник", "свк": "светильник", "лин": "линейный",
    "дпо": "дверь полотно межкомнатная", "штур": "шуруповерт", "шур": "шуруповерт",
    "авт": "автоматический выключатель", "выкл": "выключатель", "выключ": "выключатель",
    "3-кл": "трехклавишный", "2-кл": "двухклавишный", "1-кл": "одноклавишный", "прох": "проходной",
    "с-серый": "светло серый", "с-сер": "светло серый", "светл-сер": "светло серый",
    "дгв": "дюбель гвоздь", "дюб": "дюбель", "нейл": "нейлоновый", "ней": "нейлоновый", "цил": "цилиндрический",
    "метал": "металлический металлик", "сер": "серый серебро серебристый",
    "лам": "ламинат", "пшо": "саморез прессшайба", "пшс": "саморез прессшайба",
    "оц": "оцинкованный", "т-серый": "темно серый", "гсп": "гипсокартон лист",
    "влагост": "влагостойкий", "мотокоса": "бензокоса", "пилка": "полотно",
    "пл": "плитка", "кг": "керамогранит", "д/в": "для ванны",
    "tellaro": "телларо", "к/ш": "кухонный шкаф", "кух/шк": "кухонный шкаф",
    "пп": "полипропилен", "шар": "шаровой", "вин": "винтовой", "винт": "винтовой",
    "торц": "торцевой", "шпалерная": "шпалера", "огурц": "огурцы",
    "металл": "металлический", "sdspl": "sds plus", "sdsmax": "sds max", "sdsm": "sds max",
    "профильная": "профиль", "проф": "профиль", "фур": "фурнитура",
  };
  const BRAND_CUE_WORDS = new Set([
    "марка", "марки", "марку", "маркой", "бренд", "бренда", "бренд", "фирма", "фирмы", "фирму",
    "товар", "товары", "товаров", "продукция", "продукции", "линейка", "линейки", "линейку",
    "серия", "серии", "серию", "производитель", "производителя", "представлены", "представлен", "продаются",
  ]);
  const COLOR_FINISH_STEMS = new Set([
    "бел", "черн", "сер", "беж", "бежев", "коричнев", "зелен", "син", "красн", "желт",
    "золот", "серебр", "хром", "мат", "глянц", "графит", "дуб", "орех", "венг",
  ]);
  const DECOR_MODIFIER_STEMS = new Set([
    "декор", "звезд", "узор", "орнамент", "бордюр", "вставк", "панно", "мозаик", "рельеф", "структур",
  ]);
  const SERVICE_LATIN_ALIASES = {
    restroom: ["toilet", "wc", "tualet", "restroom", "ubornaya"],
    checkouts_bank: ["kassa", "kassy", "kass", "cassa", "cashier", "checkout", "oplata"],
    elevator: ["lift", "elevator"],
    travelators: ["travolator", "escalator", "eskalator"],
    customer_service: ["vozvrat", "obmen", "service", "servis", "cok", "tsok"],
    pickup: ["pickup", "samovyvoz", "zakaz"],
    delivery: ["dostavka", "delivery"],
    parking: ["parkovka", "parking"],
    info_desk: ["info", "infostoika", "spravka"],
    service_tinting: ["kolerovka", "koler", "tinting"],
    service_woodcut: ["raspil", "rezka"],
    service_curtains: ["shtory", "poshiv"],
  };

  // Map-block & department aliases derived from the approved store floor plan.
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

  function dist(a, b) {
    const al = a.length, bl = b.length;
    if (al === 0) return bl;
    if (bl === 0) return al;
    const d = Array.from({ length: al + 1 }, (_, i) => [i]);
    for (let j = 0; j <= bl; j++) d[0][j] = j;
    for (let i = 1; i <= al; i++) {
      for (let j = 1; j <= bl; j++) {
        d[i][j] = Math.min(
          d[i - 1][j] + 1,
          d[i][j - 1] + 1,
          d[i - 1][j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)
        );
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
      }
    }
    return d[al][bl];
  }

  function fuzzyMaxFor(term) {
    if (!term || /\d/.test(term)) return 0;
    if (term.length >= 8) return 2;
    if (term.length >= 4) return 1;
    return 0;
  }

  // Russian phonetic/vowel confusion pairs & ЙЦУКЕН / QWERTY keyboard rows for plausible-typo gating.
  const PHONETIC_GROUPS = [
    "ао", "еияэё", "ую", "ыи", "бп", "вф", "гк", "дт", "жш", "зс", "шщ", "цс", "чщ", "лр", "мн",
  ];
  const KB_ROWS = [
    "йцукенгшщзхъ",
    "фывапролджэ",
    "ячсмитьбю",
    "qwertyuiop",
    "asdfghjkl",
    "zxcvbnm",
  ];
  function isKeyAdjacent(a, b) {
    for (const row of KB_ROWS) {
      const ia = row.indexOf(a);
      const ib = row.indexOf(b);
      if (ia >= 0 && ib >= 0 && Math.abs(ia - ib) === 1) return true;
    }
    return false;
  }
  function isPhoneticPair(a, b) {
    return PHONETIC_GROUPS.some(g => g.includes(a) && g.includes(b));
  }
  /**
   * Distinguish real typos & incomplete words from random unrelated consonant substitutions
   * (e.g. "перфаратор"~"перфоратор" TRUE, "плинтуз"~"плинтус" TRUE, "ацетон"~"абетон" FALSE).
   */
  function isPlausibleTypo(qWord, mWord) {
    const q = String(qWord || "").toLowerCase().replace(/ё/g, "е").trim();
    const m = String(mWord || "").toLowerCase().replace(/ё/g, "е").trim();
    if (!q || !m) return false;
    if (q === m || m.startsWith(q) || q.startsWith(m)) return true;
    const d = dist(q, m);
    if (d === 0) return true;
    if (d === 1) {
      // Insertion, deletion, or adjacent transposition are always plausible typos.
      if (q.length !== m.length) return true;
      const diffs = [];
      for (let i = 0; i < q.length; i++) if (q[i] !== m[i]) diffs.push(i);
      if (diffs.length === 2 && diffs[1] === diffs[0] + 1 && q[diffs[0]] === m[diffs[1]] && q[diffs[1]] === m[diffs[0]]) {
        return true;
      }
      if (diffs.length === 1) {
        if (q.length >= 8) return true;
        const a = q[diffs[0]];
        const b = m[diffs[0]];
        return isPhoneticPair(a, b) || isKeyAdjacent(a, b);
      }
      return false;
    }
    if (d === 2) return q.length >= 8 && m.length >= 8;
    return false;
  }

  function chooseNavigation(ordinary, periphery, expo, theoretical, shelf = {}) {
    const special = l => ["PM", "SZ", "CC"].includes(l.aisle);
    const asK = l => ({ kind: "K", key: `K:${l.aisle}:${l.floor}` });
    const regular = ordinary
      .filter(l => !special(l))
      .map(asK)
      .concat(
        periphery.map(l => ({ kind: "P", key: `P:${l.zone}` })),
        ordinary.filter(special).map(asK)
      );
    const withPositive = regular.find(l => shelf[l.key]?.hasPositive === true);
    if (withPositive) return { ...withPositive, reason: "positive_shelf_quantity" };
    const unknown = regular.find(l => shelf[l.key]?.allKnown !== true);
    if (typeof theoretical === "number" && Number.isFinite(theoretical) && theoretical > 0 && unknown) {
      return { ...unknown, reason: "positive_theoretical_stock" };
    }
    if (expo.length) return { kind: "expo", key: expo[0].key, reason: "expo_without_positive_retail_evidence" };
    if (regular.length) return { ...regular[0], reason: "retail_address_only" };
    return { kind: "none", key: null, reason: "no_customer_address" };
  }

  function chooseGroupNavigation(navs) {
    const types = {}, keys = {};
    for (const n of navs) {
      if (n.kind !== "none") {
        types[n.kind] = (types[n.kind] || 0) + 1;
        keys[n.kind] ??= {};
        keys[n.kind][n.key] = (keys[n.kind][n.key] || 0) + 1;
      }
    }
    if (!Object.keys(types).length) return { kind: "none", key: null, reason: "no_customer_address", preferredCounts: {} };
    const priority = { K: 3, P: 2, expo: 1 };
    const kind = Object.keys(types).sort((a, b) => types[b] - types[a] || priority[b] - priority[a])[0];
    const key = Object.keys(keys[kind]).sort((a, b) => keys[kind][b] - keys[kind][a] || (a < b ? -1 : a > b ? 1 : 0))[0];
    return { kind, key, reason: "group_preferred_count", preferredCounts: types };
  }

  function create(categories, exact = {}, skuSubgroups = {}, mapIndex = {}, periphery = null, exposition = null, legacyLexicon = null, lexiconV95 = null, initialServices = [], searchFamilyBySku = null, familiesBySku = null) {
    const departments = mapIndex.departments || {};
    const lexData = lexiconV95 && (lexiconV95.terms || lexiconV95.conceptTerms || lexiconV95.abbreviations || lexiconV95.erpAbbrev || lexiconV95.lemmaMap) ? lexiconV95 : null;
    const lemmaMap = lexData?.lemmaMap || {};
    const abbreviations = lexData?.abbreviations || {};
    const erpAbbrev = lexData?.erpAbbrev || {};
    const brandTranslit = lexData?.brandTranslit || {};
    const effectiveBrandTranslit = {};
    const addTranslitPair = (a, b) => {
      const ka = norm(a), kb = norm(b);
      if (!ka || !kb || ka === kb) return;
      if (!effectiveBrandTranslit[ka]) effectiveBrandTranslit[ka] = [];
      if (!effectiveBrandTranslit[ka].includes(kb)) effectiveBrandTranslit[ka].push(kb);
      if (!effectiveBrandTranslit[kb]) effectiveBrandTranslit[kb] = [];
      if (!effectiveBrandTranslit[kb].includes(ka)) effectiveBrandTranslit[kb].push(ka);
    };
    for (const [k, alts] of Object.entries(brandTranslit)) {
      if (Array.isArray(alts)) for (const alt of alts) addTranslitPair(k, alt);
    }
    const knownBrands = new Set(lexData?.brands || []);
    const entityByAlias = new Map();
    const entityList = UX13_ENTITIES.map(([id, kind, canonical, aliases, titleAliases, policy]) => {
      const normAliases = [...new Set(aliases.flatMap(a => [norm(a), norm(QueryParser.fixMixedScript(a))]).filter(Boolean))];
      const normTitleAliases = [...new Set(titleAliases.flatMap(a => [norm(a), norm(QueryParser.fixMixedScript(a))]).filter(Boolean))];
      if (kind === "brand" || kind === "line") {
        for (const a of normAliases) {
          for (const b of normAliases) addTranslitPair(a, b);
          for (const t of normTitleAliases) addTranslitPair(a, t);
        }
      }
      const entity = {
        id, kind, canonical,
        aliases: normAliases,
        titleAliases: normTitleAliases,
        policy,
        skus: [],
        skuSet: new Set(),
      };
      for (const a of entity.aliases) {
        if (!entityByAlias.has(a)) entityByAlias.set(a, entity);
        if (policy !== "contextual" && !a.includes(" ") && a.length >= 3 && !BRAND_NOISE.has(a)) knownBrands.add(a);
      }
      return entity;
    });
    // Also remove contextual common Russian nouns from knownBrands if lexicon listed them
    for (const entity of entityList) {
      if (entity.policy === "contextual") {
        for (const a of entity.aliases) knownBrands.delete(a);
      }
    }
    const multiWordEntityAliases = [...entityByAlias.entries()]
      .filter(([a]) => a.includes(" "))
      .sort((a, b) => b[0].length - a[0].length);
    const titleAliasIndex = new Map();
    const titleAliasWords2 = new Set();
    for (const entity of entityList) {
      if (entity.policy === "negative") continue;
      for (const ta of entity.titleAliases) {
        const toks = ta.split(" ").filter(Boolean);
        if (toks.length === 1) {
          if (!titleAliasIndex.has(ta)) titleAliasIndex.set(ta, []);
          titleAliasIndex.get(ta).push(entity);
        } else if (toks.length >= 2) {
          titleAliasWords2.add(ta);
        }
      }
    }
    const multiTitleAliases = [...titleAliasWords2].map(ta => [ta, entityList.filter(e => e.policy !== "negative" && e.titleAliases.includes(ta))]);
    const stemRu = SnowballRu.createNormalizer(lemmaMap);
    const productForms = new Map([
      ["электродрел", "дрел"], ["ступеньк", "ступен"], ["керамогранитн", "керамогран"], ["санузел", "санузл"],
      ["пеноплэкс", "пеноплекс"],
    ]);

    const termCache = new Map();
    const processTerm = rawTerm => {
      const key = String(rawTerm || "");
      if (termCache.has(key)) return termCache.get(key);
      const t = key.toLowerCase().replace(/ё/g, "е");
      let res = null;
      if (t && !QueryParser.STOP_WORDS.has(t)) {
        const expanded = Object.prototype.hasOwnProperty.call(abbreviations, t) ? abbreviations[t] : t;
        const protectedRoot = expanded.match(/^расп[ыи]л/);
        if (protectedRoot) {
          res = protectedRoot[0];
        } else if (/^[а-я]+$/.test(expanded) && expanded.length >= 3) {
          const stem = stemRu(expanded);
          res = stem === "пол" && expanded.startsWith("полив") ? "полив" : productForms.get(stem) || stem;
        } else {
          res = expanded.replace(/^м(\d)/, "m$1").replace(/(\d)х(\d)/g, "$1x$2");
        }
      }
      if (termCache.size < 40000) termCache.set(key, res);
      return res;
    };

    const stemPhrase = phrase => tokens(phrase).map(processTerm).filter(Boolean);
    const stemKey = phrase => [...new Set(stemPhrase(phrase))].sort().join(" ");
    const relation = /\s(?:для|под|над|с|со|без|к|от|на|по|в|во|д(?=\/))(?=\s|\/)/i;

    const GENERIC_HEAD_STOP = new Set([
      "белый", "белая", "белое", "белые", "черный", "черная", "черное", "черные",
      "красный", "красная", "синий", "синяя", "зеленый", "зеленая", "серый", "серая",
      "желтый", "коричневый", "золотой", "серебряный", "прозрачный", "матовый", "глянцевый",
      "пластик", "пластиковый", "пластиковая", "металл", "металлический", "металлическая",
      "дерево", "деревянный", "деревянная", "сталь", "стальной", "алюминий", "алюминиевый",
      "дом", "дома", "комната", "комнаты", "ремонт", "ремонта", "работа", "работы",
      "система", "системы", "набор", "комплект", "средство", "вода", "воды", "стена", "стены",
      "пол", "пола", "потолок", "потолка", "улица", "улицы", "сад", "сада", "кухня", "кухни",
      "ванна", "ванной", "обычный", "обычная", "маленький", "маленькая", "большой", "большая",
      "универсальный", "универсальная", "ручной", "ручная", "декоративный", "декоративная",
      "строительный", "строительная", "садовый", "садовая", "электрический", "электрическая",
      "кухонный", "кухонная", "настенный", "настенная", "напольный", "напольная", "потолочный",
      "длинный", "короткий", "широкий", "узкий", "высокий", "низкий", "новый", "старый",
      "жидкий", "сухой", "горячий", "холодный", "теплый", "светлый", "темный", "покрытие", "покрытия",
      "цвет", "цвета", "форма", "формы", "материал", "товар", "товары", "аксессуар", "аксессуары",
    ]);

    // Keep navigation.key strictly aligned with locations[0] (top ranked confirmed aisle).
    function alignNavigationWithLocations(locations, peripheryLocations, expoLocations, fallbackNav) {
      if (Array.isArray(locations) && locations.length > 0 && locations[0].aisle !== undefined && locations[0].aisle !== null) {
        const top = locations[0];
        const key = `K:${top.aisle}:${top.floor === undefined || top.floor === null ? "null" : top.floor}`;
        return { ...(fallbackNav && fallbackNav.kind === "K" && fallbackNav.key === key ? fallbackNav : {}), kind: "K", key };
      }
      if (Array.isArray(peripheryLocations) && peripheryLocations.length > 0 && peripheryLocations[0].zone) {
        return { kind: "P", key: `P:${peripheryLocations[0].zone}` };
      }
      if (Array.isArray(expoLocations) && expoLocations.length > 0 && expoLocations[0].key) {
        return { kind: "expo", key: expoLocations[0].key };
      }
      return fallbackNav || { kind: "none", key: null };
    }

    // Enrich categories with periphery/expo metadata if provided separately
    let enrichedCats = categories;
    if (periphery?.byGroup) {
      enrichedCats = enrichedCats.map(c => ({ ...c, ...(periphery.byGroup[c.id] || {}) }));
    }
    if (exposition?.byGroup) {
      enrichedCats = enrichedCats.map(c => ({ ...c, ...exposition.byGroup[c.id] }));
    }
    const demandIndex = lexData?.demandIndex || null;
    const resolveDemandTier = c => {
      if (!c) return 0;
      if (typeof c.demandTier === "number" && c.demandTier >= 1 && c.demandTier <= 5) return c.demandTier;
      if (!demandIndex) return 0;
      if (c.conceptId && demandIndex.byConceptId?.[c.conceptId]) return demandIndex.byConceptId[c.conceptId];
      const lbl = String(c.label || c.name || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
      if (lbl && demandIndex.byFamily?.[`${c.dept}:${lbl}`]) return demandIndex.byFamily[`${c.dept}:${lbl}`];
      const base = lbl.replace(/\s*\([^)]*\)\s*$/, "").trim();
      if (base && demandIndex.byFamily?.[`${c.dept}:${base}`]) return demandIndex.byFamily[`${c.dept}:${base}`];
      return 0;
    };

    // Enforce navigation.key == locations[0] invariant & attach anonymized demandTier (1..5).
    enrichedCats = enrichedCats.map(c => {
      if (!c || (c.kind !== "family" && c.kind !== "scoped_family" && c.kind !== "subgroup")) return c;
      const alignedNav = alignNavigationWithLocations(c.locations, c.peripheryLocations, c.expoLocations, c.navigation);
      const dTier = resolveDemandTier(c);
      const needNav = alignedNav && alignedNav.key !== c.navigation?.key;
      const needTier = dTier >= 1 && dTier <= 5 && c.demandTier !== dTier;
      if (!needNav && !needTier) return c;
      return {
        ...c,
        ...(needNav ? { navigation: alignedNav } : {}),
        ...(needTier ? { demandTier: dTier } : {}),
      };
    });

    const byId = new Map(enrichedCats.map(c => [c.id, c]));
    const subgroupByDeptCode = new Map();
    for (const c of enrichedCats) {
      if (c.kind === "subgroup" && Array.isArray(c.subgroups) && c.subgroups.length) {
        subgroupByDeptCode.set(`${c.dept}:${c.subgroups[0]}`, c);
      }
    }

    const stockTierBySku = exposition?.stockTierBySku || {};
    const skuP = sku => periphery?.bySku?.[sku] || [];
    const skuExpo = sku => exposition?.bySku?.[sku] || [];
    const skuTier = sku => (Object.prototype.hasOwnProperty.call(stockTierBySku, sku) ? stockTierBySku[sku] : null);
    const zoneMeta = (dept, aisle) => {
      const l = mapIndex.locations?.[dept + ":" + aisle];
      return l?.customerType
        ? { customerType: l.customerType, access: l.access, label: l.label, guide: l.guide, precision: l.precision, ...(l.temporary ? { temporary: true } : {}) }
        : {};
    };
    const navForSku = (sku, e) =>
      exposition?.navigation?.[sku] ||
      chooseNavigation(
        e[2].map(a => ({ aisle: a[0], floor: a[1] })),
        skuP(sku),
        skuExpo(sku),
        null,
        {}
      );
    const formatDisplaySkuTitle = raw =>
      String(raw || "")
        .replace(/^(?:\s*(?:OUT(?:_CR\d*)?_?|!CR\d*_?|CR\d+_|!TG_?|[!_]+)\s*)+/i, "")
        .trim() || String(raw || "");
    const makeProduct = (sku, e) => {
      const nav = navForSku(sku, e);
      const tier = skuTier(sku);
      const pLocs = skuP(sku);
      const xLocs = skuExpo(sku);
      const warehouseOnly = Boolean(
        nav?.warehouseOnly ||
        (nav?.kind === "none" && !e[2]?.length && !pLocs.length && !xLocs.length && (tier || 0) > 0)
      );
      const effNav = warehouseOnly && nav && !nav.warehouseOnly
        ? { ...nav, warehouseOnly: true, reason: nav.reason || "warehouse_only" }
        : nav;
      return {
        sku,
        name: formatDisplaySkuTitle(BuyerNaming?.expandJoineryTitle(e[0], e[1]) || e[0]),
        dept: e[1],
        stockTier: tier,
        ...(warehouseOnly ? { warehouseOnly: true } : {}),
        locations: e[2].map(a => ({ aisle: a[0], floor: a[1], ...zoneMeta(e[1], a[0]) })),
        ...(periphery ? { peripheryLocations: pLocs } : {}),
        ...(exposition
          ? {
              expoLocations: xLocs.map(l =>
                l.kind === "aisle"
                  ? { ...l, ...(mapIndex.locations?.[e[1] + ":" + l.aisle]?.customerType ? { ...zoneMeta(e[1], l.aisle), access: "sample_only" } : {}) }
                  : l
              ),
              navigation: effNav,
            }
          : {}),
      };
    };

    const isGenericLabel = label => /прочие|другие|аксессуары|комплектующие/.test(norm(label));
    const ACCESSORY_LABEL_RE = /(?:^|\s)(?:укладка|уход\s+за|аксессуары|комплектующие|хозяйственные\s+товары|расходные\s+материалы|технический\s+уход|герметик\s+для|подложка\s+под|клинья|крестики|затирка\s+для|клей\s+для|рамка\s+для|крышка\s+для|заглушка\s+для|крепление\s+для|фурнитура|чистящ\S*\s+и\s+моющие|средств\S*\s+для\s+(?:мытья|очистки|уборки)|губк\S*|салфетк\S*|тряпк\S*)(?:\s|$)/i;
    const isAccessoryCategory = (c, queryNorm = "") => {
      const lbl = String(c?.label || "");
      const m = ACCESSORY_LABEL_RE.exec(lbl);
      if (!m) return false;
      const word = m[0].trim().split(/\s+/)[0].toLowerCase().replace(/ё/g, "е");
      const qLow = String(queryNorm || "").toLowerCase().replace(/ё/g, "е");
      // Never demote an accessory category if the shopper actually asked for it
      if (qLow && (qLow.includes(word.slice(0, Math.min(5, word.length))))) return false;
      return true;
    };
    const hasConfirmedK = c => (c.locations?.length || 0) + (c.otherLocations?.length || 0) > 0;
    const hasAnyAddr = c => hasConfirmedK(c) || (c.peripheryLocations?.length || 0) > 0 || (c.expoLocations?.length || 0) > 0;
    const catCount = c => c.count || 0;

    // Shared Variant B (Balanced Ratio+Share) unique-SKU aisle concentration aggregator
    // with multi-factor primary selection (unique SKU count, placement confirmation,
    // positive availability ratio, and semantic match to aisle sign label).
    function aggregateAisleDistribution(skuIds, dept, labelHint = "") {
      const aisleSkus = new Map();
      const aisleFloor = new Map();
      const aisleInStock = new Map();
      let located = 0;
      const uniqueInput = [...new Set(skuIds)];
      for (const sku of uniqueInput) {
        const e = exact[sku];
        if (!e || !e[2]?.length) continue;
        if (dept !== null && dept !== undefined && e[1] !== dept) continue;
        located++;
        const inStock = (skuTier(sku) || 0) > 0;
        for (const [aisle, floor] of e[2]) {
          const k = String(aisle);
          if (!aisleSkus.has(k)) {
            aisleSkus.set(k, new Set());
            aisleInStock.set(k, new Set());
          }
          aisleSkus.get(k).add(sku);
          if (inStock) aisleInStock.get(k).add(sku);
          if (!aisleFloor.has(k) || aisleFloor.get(k) === null) aisleFloor.set(k, floor);
        }
      }
      if (!aisleSkus.size) return { locations: [], otherLocations: [], located, primary: false };
      const hintStems = labelHint
        ? new Set(stemPhrase(String(labelHint)).filter(st => st.length >= 3))
        : new Set();
      const aisleScore = row => {
        const meta = dept !== null && dept !== undefined ? (mapIndex.locations?.[`${dept}:${row.aisle}`] || {}) : {};
        const isConfirmedK = typeof row.aisle === "number" && (row.floor === 1 || row.floor === 2 || meta.floor === 1 || meta.floor === 2);
        const isConfirmedPodium = (row.aisle === "PM" || row.aisle === "SZ") && meta.customerType && (row.floor === 1 || meta.floor === 1);
        const placeBonus = isConfirmedK ? 1.0 : isConfirmedPodium ? 1.0 : row.aisle === "C" ? 0.65 : 0.4;
        const stockRatio = row.count > 0 ? (aisleInStock.get(String(row.aisle))?.size || 0) / row.count : 0;
        let labelBonus = 0;
        if (hintStems.size && meta.label) {
          const lStems = new Set(stemPhrase(meta.label));
          let hits = 0;
          for (const st of hintStems) if (lStems.has(st)) hits++;
          if (hits > 0) labelBonus = Math.min(0.25, hits * 0.12);
        }
        return row.count * (1 + 0.08 * placeBonus + 0.05 * stockRatio + labelBonus);
      };
      const rawRanked = [...aisleSkus.entries()]
        .map(([k, skus]) => ({
          aisle: /^\d+$/.test(k) ? Number(k) : k,
          floor: aisleFloor.get(k) ?? null,
          skus,
          count: skus.size,
          share: located ? +(skus.size / located).toFixed(4) : 0,
        }))
        .map(row => ({ ...row, _rankScore: aisleScore(row) }))
        .sort((a, b) => {
          // Only let secondary factors override raw count when competing aisles are within 60% of each other
          if (Math.min(a.count, b.count) >= 0.6 * Math.max(a.count, b.count) && Math.abs(b._rankScore - a._rankScore) > 0.01) {
            return b._rankScore - a._rankScore;
          }
          if (b.count !== a.count) return b.count - a.count;
          const an = typeof a.aisle === "number" ? 0 : 1;
          const bn = typeof b.aisle === "number" ? 0 : 1;
          if (an !== bn) return an - bn;
          return String(a.aisle).localeCompare(String(b.aisle), undefined, { numeric: true });
        });
      const n1 = rawRanked[0].count;
      const covered = new Set();
      const deduped = [];
      for (const row of rawRanked) {
        let uniqueCount = 0;
        for (const sku of row.skus) {
          if (!covered.has(sku)) uniqueCount++;
        }
        for (const sku of row.skus) covered.add(sku);
        if (uniqueCount === 0) continue; // omit 100%-duplicate cross/overlap aisle
        const meta = dept !== null && dept !== undefined ? (mapIndex.locations?.[`${dept}:${row.aisle}`] || {}) : {};
        deduped.push({
          ...meta,
          aisle: row.aisle,
          floor: row.floor ?? meta.floor ?? null,
          count: row.count,
          uniqueCount,
          share: row.share,
        });
      }
      const locations = [];
      const otherLocations = [];
      deduped.forEach((loc, idx) => {
        const u = loc.uniqueCount;
        if (idx === 0 || (u >= 2 && (u / n1 >= 0.35 || (loc.share >= 0.20 && u / n1 >= 0.25)))) {
          locations.push(loc);
        } else {
          otherLocations.push(loc);
        }
      });
      // Podium dominance rule: if a confirmed podium (PM/SZ on floor 1) accounts for the overwhelming
      // majority (>=5 unique SKUs and >=5x stray numeric K of <=2 SKUs), promote it to primary.
      if (locations.length && typeof locations[0].aisle === "number" && (locations[0].uniqueCount || locations[0].count || 0) <= 2) {
        const podCands = [...locations, ...otherLocations].filter(l =>
          (l.aisle === "PM" || l.aisle === "SZ") && l.floor === 1 && (l.uniqueCount || l.count || 0) >= 5
        );
        if (podCands.length) {
          const bestP = podCands.sort((a, b) => (b.uniqueCount || 0) - (a.uniqueCount || 0))[0];
          if ((bestP.uniqueCount || 0) >= 5 * (locations[0].uniqueCount || 1)) {
            const stray = locations.filter(l => l !== bestP);
            locations.length = 0;
            locations.push(bestP);
            const rest = otherLocations.filter(l => l !== bestP);
            otherLocations.length = 0;
            for (const s of stray) otherLocations.push(s);
            for (const o of rest) otherLocations.push(o);
          }
        }
      }
      const primary = locations.length === 1 && locations[0].uniqueCount >= 2 &&
        locations[0].share >= 0.6 && (uniqueInput.length ? located / uniqueInput.length >= 0.5 : false);
      return { locations, otherLocations, located, primary };
    }

    // Task 1: promote overwhelming confirmed numeric expo (>=10 SKUs and >=5x stray 1-2 K SKUs)
    // while moving stray K into otherLocations and keeping navigation.key == locations[0].
    function promoteDominantExpo(locations, otherLocations, expoLocations, dept) {
      const locs = Array.isArray(locations) ? [...locations] : [];
      const others = Array.isArray(otherLocations) ? [...otherLocations] : [];
      const topK = locs.length ? (locs[0].uniqueCount || locs[0].count || 0) : 0;
      if (topK <= 0 || topK > 2 || !Array.isArray(expoLocations) || !expoLocations.length) {
        return { locations: locs, otherLocations: others, promoted: false };
      }
      const numExpos = expoLocations
        .filter(e => e && e.kind === "aisle" && typeof e.aisle === "number" && (e.floor === 1 || e.floor === 2))
        .sort((a, b) => (b.count || 0) - (a.count || 0) || a.aisle - b.aisle);
      const expoSum = numExpos.reduce((s, e) => s + (e.count || 0), 0);
      if (expoSum < 10 || expoSum < 5 * topK || !numExpos.length) {
        return { locations: locs, otherLocations: others, promoted: false };
      }
      const en1 = numExpos[0].count || 1;
      const promotedLocs = [];
      const extraExpos = [];
      numExpos.forEach((ex, idx) => {
        const meta = dept !== null && dept !== undefined ? (mapIndex.locations?.[`${dept}:${ex.aisle}`] || {}) : {};
        const entry = {
          ...meta,
          aisle: ex.aisle,
          floor: ex.floor ?? meta.floor ?? null,
          count: ex.count || 0,
          uniqueCount: ex.count || 0,
          share: +( (ex.count || 0) / expoSum ).toFixed(4),
          isExpoPrimary: true,
          displayType: "Экспозиция",
        };
        if (idx === 0 || (entry.count >= 2 && (entry.count / en1 >= 0.35 || (entry.share >= 0.20 && entry.count / en1 >= 0.25)))) {
          promotedLocs.push(entry);
        } else {
          extraExpos.push(entry);
        }
      });
      return {
        locations: promotedLocs,
        otherLocations: [...others, ...extraExpos, ...locs],
        promoted: true,
      };
    }

    // Raw-character ordered affinity helper (helps rank "биотуалет" above "биотлинбау" for typo "биотьу").
    function rawWordAffinity(queryWord, targetWord) {
      const q = String(queryWord || "").toLowerCase().replace(/ё/g, "е");
      const t = String(targetWord || "").toLowerCase().replace(/ё/g, "е");
      if (!q || !t) return 0;
      if (q === t) return 1.0;
      const pfxLen = Math.min(q.length, t.length);
      let commonPfx = 0;
      while (commonPfx < pfxLen && q[commonPfx] === t[commonPfx]) commonPfx++;
      const d = dist(q, t.slice(0, Math.min(t.length, q.length + 2)));
      const dSim = Math.max(0, 1 - d / Math.max(q.length, 3));
      const pfxSim = commonPfx / Math.max(q.length, 1);
      return 0.55 * dSim + 0.45 * pfxSim;
    }

    // Semantic Family Passport pass: refine opaque/stub family labels and safely split broad
    // mixed-purpose families (e.g. "Герметик" -> sanitary, acrylic, heat-resistant, roofing, universal)
    // strictly from actual SKU compositions, before building dictionary/category/prefix indexes.
    const splitMap = new Map();
    const splitOriginals = new Map();
    const splitFamSkusOverride = new Map();
    if (BuyerNaming?.synthesizeFamilyPassport && familiesBySku && typeof familiesBySku === "object") {
      const preFamSkus = new Map();
      for (const [sku, fids] of Object.entries(familiesBySku)) {
        if (!exact[sku] || !Array.isArray(fids)) continue;
        for (const fid of fids) {
          if (!preFamSkus.has(fid)) preFamSkus.set(fid, []);
          preFamSkus.get(fid).push(sku);
        }
      }
      const nextCats = [];
      const VAGUE_FAMILY_LABELS = new Set(["сушилка", "герметик", "подвес", "розет декор", "сушил", "ушилка", "крестик"]);
      for (const c of enrichedCats) {
        if (c.kind === "family" && c.dept === 12 && /^декоративное зеркало$/i.test(c.label)) {
          c.label = "Зеркала декоративные";
          c.aliases = [...new Set([...(c.aliases || []), "декоративное зеркало", "зеркала декоративные", "зеркало декоративное"])];
        }
        if (c.kind !== "family" || (c.count || 0) <= 0) {
          nextCats.push(c);
          continue;
        }
        const cLow = norm(c.label);
        const isSplittable = BuyerNaming.SPLITTABLE_CONCEPTS?.has(cLow);
        const isStubOrVague = BuyerNaming.isForbiddenStub(c.label) || VAGUE_FAMILY_LABELS.has(cLow);
        if (!isSplittable && !isStubOrVague) {
          nextCats.push(c);
          continue;
        }
        const skus = preFamSkus.get(c.id) || [];
        if (!skus.length) {
          nextCats.push(c);
          continue;
        }
        const rows = skus.map(sku => ({ sku, title: exact[sku][0], subgroup: skuSubgroups[sku] }));
        const passport = BuyerNaming.synthesizeFamilyPassport(rows, c.dept, erpAbbrev, knownBrands, lemmaMap);
        const viableBuckets = (passport.buckets || []).filter(b => b.count >= 1 && b.label && !BuyerNaming.isForbiddenStub(b.label));
        const coveredCount = viableBuckets.reduce((acc, b) => acc + b.count, 0);
        // Case A: split broad mixed-purpose family into distinct purpose sub-families (preserve rare >=1 SKU buckets)
        if (isSplittable && viableBuckets.length >= 2 && coveredCount >= skus.length * 0.55) {
          const subIds = [];
          for (let bi = 0; bi < viableBuckets.length; bi++) {
            const b = viableBuckets[bi];
            const subId = `${c.id}::${bi}`;
            subIds.push(subId);
            const distRes = aggregateAisleDistribution(b.skus, c.dept, b.label);
            const pCounts = new Map(), eCounts = new Map(), navs = [];
            let inStock = 0;
            for (const sku of b.skus) {
              if ((skuTier(sku) || 0) > 0) inStock++;
              for (const pl of skuP(sku)) pCounts.set(pl.zone, (pCounts.get(pl.zone) || 0) + 1);
              for (const ex of skuExpo(sku)) {
                if (!eCounts.has(ex.key)) eCounts.set(ex.key, { ...ex, count: 0 });
                eCounts.get(ex.key).count++;
              }
              navs.push(navForSku(sku, exact[sku]));
            }
            const subPeriphery = [...pCounts].map(([zone, count]) => ({ zone, count })).sort((a, b2) => b2.count - a.count);
            const subExpo = [...eCounts.values()].sort((a, b2) => b2.count - a.count);
            const prom = promoteDominantExpo(distRes.locations, distRes.otherLocations, subExpo, c.dept);
            const subCat = {
              ...c,
              id: subId,
              label: b.label,
              role: b.role || "primary",
              lowVolume: b.skus.length < 3,
              aliases: [...new Set([c.label.toLowerCase(), ...(c.aliases || []), ...(b.aliases || [])])],
              subgroups: b.subgroups.length ? b.subgroups.sort((a, b2) => a - b2) : c.subgroups,
              count: b.skus.length,
              located: distRes.located,
              inStockCount: inStock,
              inStockShare: b.skus.length ? +(inStock / b.skus.length).toFixed(4) : 0,
              locations: prom.locations,
              otherLocations: prom.otherLocations,
              peripheryLocations: subPeriphery,
              expoLocations: subExpo,
              primary: prom.promoted ? prom.locations.length === 1 : distRes.primary,
              navigation: alignNavigationWithLocations(prom.locations, subPeriphery, subExpo, chooseGroupNavigation(navs)),
              skuIds: b.skus,
              passport: { concept: b.label.split(/\s+/)[0], purpose: b.label, role: b.role || "primary", evidence: b.evidence || [], confidence: "high", parentFamilyId: c.id },
            };
            splitFamSkusOverride.set(subId, b.skus);
            nextCats.push(subCat);
          }
          splitMap.set(c.id, subIds);
          splitOriginals.set(c.id, c);
          continue;
        }
        // Case B: unanimous stub/vague label refinement (high confidence only)
        if (passport.confidence === "high" && passport.buyerLabel && !BuyerNaming.isForbiddenStub(passport.buyerLabel)) {
          nextCats.push({
            ...c,
            label: passport.buyerLabel,
            aliases: [...new Set([c.label.toLowerCase(), ...(c.aliases || []), ...(passport.aliases || [])])],
            passport: { concept: passport.concept, purpose: passport.purpose, confidence: passport.confidence },
          });
          continue;
        }
        nextCats.push(c);
      }
      // Apply Task 1 expo promotion pass on all enriched families (covers prebuilt LOCAL catalog.json).
      const finalCats = nextCats.map(c => {
        if (!c || c.kind !== "family" || !c.expoLocations?.length || !c.locations?.length) return c;
        const prom = promoteDominantExpo(c.locations, c.otherLocations, c.expoLocations, c.dept);
        if (!prom.promoted) return c;
        return {
          ...c,
          locations: prom.locations,
          otherLocations: prom.otherLocations,
          navigation: alignNavigationWithLocations(prom.locations, c.peripheryLocations, c.expoLocations, c.navigation),
        };
      });
      if (splitMap.size || finalCats.length !== enrichedCats.length || finalCats.some((c, i) => c !== enrichedCats[i])) {
        enrichedCats = finalCats;
        byId.clear();
        for (const c of enrichedCats) byId.set(c.id, c);
      }
    }

    // Build reverse dictionary index: categoryId -> attached synonym/slang terms
    const dictExact = new Map();
    const dictStem = new Map();
    const dictPrefix = new Map();
    const dictByLen = new Map();
    const catDictTerms = new Map();
    const putArr = (map, key, val) => {
      if (!map.has(key)) map.set(key, []);
      const a = map.get(key);
      if (!a.includes(val)) a.push(val);
    };

    const addDictEntry = (rawTerm, entry) => {
      const nt = norm(rawTerm);
      if (!nt || !Array.isArray(entry?.ids)) return;
      const expandedIds = [];
      for (const id of entry.ids) {
        if (splitMap.has(id)) expandedIds.push(...splitMap.get(id));
        else expandedIds.push(id);
      }
      const ids = expandedIds.filter(id => byId.has(id) && (byId.get(id).count || 0) > 0);
      if (!ids.length) return;
      if (dictExact.has(nt)) {
        const prev = dictExact.get(nt);
        prev.ids = [...new Set([...prev.ids, ...ids])];
        if (entry.serviceOverlap) prev.serviceOverlap = true;
        if (entry.kind === "ambiguous" || entry.kind === "task") prev.kind = entry.kind;
      } else {
        dictExact.set(nt, {
          ids,
          kind: entry.kind || "synonym",
          serviceOverlap: Boolean(entry.serviceOverlap),
        });
      }
      const sk = stemKey(nt);
      if (sk.length >= 2) {
        for (const id of ids) putArr(dictStem, sk, id);
      }
      const minP = nt.includes(" ") ? 4 : 3;
      for (let n = minP; n < nt.length; n++) {
        const pref = nt.slice(0, n).trimEnd();
        if (pref.length >= minP) {
          for (const id of ids) putArr(dictPrefix, pref, id);
        }
      }
      if (!nt.includes(" ") && nt.length >= 5) {
        if (!dictByLen.has(nt.length)) dictByLen.set(nt.length, []);
        dictByLen.get(nt.length).push(nt);
      }
      for (const id of ids) putArr(catDictTerms, id, nt);
    };

    if (legacyLexicon) {
      for (const [term, entry] of Object.entries(legacyLexicon)) addDictEntry(term, entry);
    }
    if (lexData?.terms) {
      for (const [term, entry] of Object.entries(lexData.terms)) addDictEntry(term, entry);
    }
    // Portable concept-based synonym terms (zero store hash IDs, works identically in LOCAL and ?test=1 XLSX mode).
    // V9.8.5: fast indexed resolution so 2,000+ ported synonyms resolve in a few milliseconds.
    if (lexData?.conceptTerms && typeof lexData.conceptTerms === "object") {
      const bowKeyLocal = (s) => {
        const toks = norm(s).split(/\s+/).filter(w => w.length >= 2 && !["и", "в", "на", "для", "под", "с", "по", "от", "до"].includes(w));
        return toks.length >= 2 ? [...new Set(toks.map(w => stemRu(w)))].sort().join("|") : "";
      };
      const catsByConceptId = new Map();
      const catsByDeptNorm = new Map();
      const catsByDeptBow = new Map();
      const catsByDeptSub = new Map();
      const addIdx = (m, k, c) => {
        if (!k) return;
        let arr = m.get(k);
        if (!arr) { arr = []; m.set(k, arr); }
        if (!arr.includes(c)) arr.push(c);
      };
      for (const c of enrichedCats) {
        if ((c.count || 0) <= 0) continue;
        if (c.conceptId) addIdx(catsByConceptId, String(c.conceptId), c);
        const lNorm = norm(c.label);
        addIdx(catsByDeptNorm, `${c.dept}|${lNorm}`, c);
        addIdx(catsByDeptNorm, `*|${lNorm}`, c);
        const lBow = bowKeyLocal(c.label);
        if (lBow) {
          addIdx(catsByDeptBow, `${c.dept}|${lBow}`, c);
          addIdx(catsByDeptBow, `*|${lBow}`, c);
        }
        for (const a of (c.aliases || [])) {
          const aNorm = norm(a);
          addIdx(catsByDeptNorm, `${c.dept}|${aNorm}`, c);
          addIdx(catsByDeptNorm, `*|${aNorm}`, c);
        }
        for (const s of (c.subgroups || [])) {
          addIdx(catsByDeptSub, `${c.dept}:${s}`, c);
        }
      }
      const rankAndIds = (cands, phrase = "") => {
        const uniq = [...new Set(cands)];
        const pSubj = phrase ? subjectOf(phrase) : "";
        const pStems = phrase ? stemPhrase(phrase).filter(st => st && st !== pSubj) : [];
        const headRank = c => {
          if (!pSubj) return 0;
          if (isComplement(c.label, pSubj)) return 2;
          return subjectOf(c.label) === pSubj ? 0 : 1;
        };
        const modHits = c => {
          if (!pStems.length) return 0;
          const ls = new Set(stemPhrase(c.label));
          return pStems.filter(st => ls.has(st)).length;
        };
        uniq.sort((a, b) =>
          (a.kind === "subgroup" ? 1 : 0) - (b.kind === "subgroup" ? 1 : 0) ||
          headRank(a) - headRank(b) ||
          modHits(b) - modHits(a) ||
          (b.count || 0) - (a.count || 0)
        );
        const famOnly = uniq.filter(c => c.kind !== "subgroup");
        return (famOnly.length ? famOnly : uniq).map(c => c.id);
      };
      for (const [phrase, spec] of Object.entries(lexData.conceptTerms)) {
        if (!spec || typeof spec !== "object") continue;
        const allowDepts = Array.isArray(spec.depts) && spec.depts.length ? new Set(spec.depts) : null;
        const cands = [];
        for (const cid of (spec.conceptIds || [])) {
          for (const c of (catsByConceptId.get(String(cid)) || [])) {
            if (!allowDepts || allowDepts.has(c.dept)) cands.push(c);
          }
        }
        for (const rawLbl of (spec.labels || [])) {
          const lNorm = norm(rawLbl);
          if (!lNorm) continue;
          const deptList = allowDepts ? [...allowDepts] : ["*"];
          let hit = false;
          for (const d of deptList) {
            const exactArr = catsByDeptNorm.get(`${d}|${lNorm}`);
            if (exactArr) { cands.push(...exactArr); hit = true; }
          }
          if (!hit) {
            const lBow = bowKeyLocal(rawLbl);
            if (lBow) {
              for (const d of deptList) {
                const bowArr = catsByDeptBow.get(`${d}|${lBow}`);
                if (bowArr) cands.push(...bowArr);
              }
            }
          }
        }
        if (!cands.length && Array.isArray(spec.labels) && spec.labels.length && allowDepts) {
          const subFilter = Array.isArray(spec.subgroups) && spec.subgroups.length ? new Set(spec.subgroups.map(String)) : null;
          const labelHeads = new Set(spec.labels.map(l => subjectOf(l)).filter(Boolean));
          if (labelHeads.size) {
            for (const c of enrichedCats) {
              if ((c.count || 0) <= 0 || c.kind === "subgroup" || !allowDepts.has(c.dept)) continue;
              if (subFilter && !(c.subgroups || []).some(sg => subFilter.has(`${c.dept}:${sg}`))) continue;
              const cs = subjectOf(c.label);
              if (cs && labelHeads.has(cs) && !isComplement(c.label, cs)) cands.push(c);
            }
          }
        }
        if (!cands.length && Array.isArray(spec.subgroups) && spec.subgroups.length) {
          for (const ds of spec.subgroups) {
            const subArr = catsByDeptSub.get(String(ds));
            if (subArr) cands.push(...subArr);
          }
        }
        if (cands.length) {
          const matchedIds = rankAndIds(cands, phrase);
          if (matchedIds.length) {
            addDictEntry(phrase, { ids: matchedIds, kind: spec.kind || "synonym" });
          }
        }
      }
    }
    // Always register core cross-mode synonym fixes for LOCAL & TEST-XLSX (even if generic lexicon omits them).
    const APPLIANCE_HOOKUP_LABELS = [
      "шланги заливные и сливные",
      "патрубки и отводы для стиральных машин",
      "гибкая подводка для воды",
      "сифоны сантехнические",
      "отвод (для канализации)",
      "гофры и гибкие трубы для слива",
      "шланг (водоснабжение)",
      "шланг для водоснабжения",
    ];
    const riggingLabels = ["трос", "карабин", "талреп", "коуш", "цепь (цепи)", "цепь хозяйственная"];
    const PORTABLE_CORE_TERMS = [
      ["такелаж", [10], riggingLabels],
      ["такелажное оборудование", [10], riggingLabels],
      ["сантехнический герметик", [11, 8, 6], ["герметики санитарные (для ванной и кухни)", "герметики резьбовые (анаэробные)"]],
      ["герметик сантехнический", [11, 8, 6], ["герметики санитарные (для ванной и кухни)", "герметики резьбовые (анаэробные)"]],
      ["стяжки для кабеля", [3], ["хомут кабельный", "стяжки и хомуты"]],
      ["стяжка для кабеля", [3], ["хомут кабельный", "стяжки и хомуты"]],
      ["подключение стиральной машины", [8], APPLIANCE_HOOKUP_LABELS],
      ["подключить стиральную машину", [8], APPLIANCE_HOOKUP_LABELS],
      ["подключение посудомоечной машины", [8], APPLIANCE_HOOKUP_LABELS],
      ["подключить посудомоечную машину", [8], APPLIANCE_HOOKUP_LABELS],
      ["шланг для стиральной машины", [8], APPLIANCE_HOOKUP_LABELS],
      ["шланг для посудомоечной машины", [8], APPLIANCE_HOOKUP_LABELS],
      ["заливной шланг", [8], APPLIANCE_HOOKUP_LABELS],
      ["сливной шланг", [8], APPLIANCE_HOOKUP_LABELS],
      ["фильтр под мойку", [8], ["фильтры для питьевой воды", "фильтр для воды", "фильтры для воды"]],
      ["фильтры под мойку", [8], ["фильтры для питьевой воды", "фильтр для воды", "фильтры для воды"]],
      ["фильтр под раковину", [8], ["фильтры для питьевой воды", "фильтр для воды", "фильтры для воды"]],
      ["фильтр для питьевой воды", [8], ["фильтры для питьевой воды", "фильтр для воды", "фильтры для воды"]],
      ["шуруповерт аккумуляторный", [4], ["шуруповёрты", "шуруповёрт", "шуруповерт"]],
      ["аккумуляторный шуруповерт", [4], ["шуруповёрты", "шуруповёрт", "шуруповерт"]],
      ["стеллаж металлический", [14], ["стеллажи металлические", "напольные стеллажи", "стеллаж"]],
      ["металлический стеллаж", [14], ["стеллажи металлические", "напольные стеллажи", "стеллаж"]],
      ["душевой поддон", [7], ["душевые ограждения и поддоны", "душевой поддон"]],
      ["поддон душевой", [7], ["душевые ограждения и поддоны", "душевой поддон"]],
      ["душевая система", [7], ["душевые системы и стойки", "душевая стойка"]],
      ["душевая система со смесителем", [7], ["душевые системы и стойки", "душевая стойка"]],
      ["кнопка для инсталляции", [7], ["кнопки смыва для инсталляции", "кнопка смыва"]],
      ["варочная панель индукционная", [15], ["варочные панели", "варочная панель"]],
      ["индукционная варочная панель", [15], ["варочные панели", "варочная панель"]],
      ["лента под резьбу", [8], ["фум-ленты и сантехнические ленты", "фум-лента"]],
      ["лента для резьбы", [8], ["фум-ленты и сантехнические ленты", "фум-лента"]],
      ["лента чтобы не текло под резьбой", [8], ["фум-ленты и сантехнические ленты", "фум-лента"]],
      ["уплотнительная лента для резьбы", [8], ["фум-ленты и сантехнические ленты", "фум-лента"]],
      ["коврик перед дверью", [5], ["коврики придверные", "коврик придверный"]],
      ["коврик в прихожую", [5], ["коврики придверные", "коврик придверный"]],
      ["крючок без сверления", [7], ["крючки для ванной", "крючок для ванной"]],
      ["крючок на стену без сверления", [7], ["крючки для ванной", "крючок для ванной"]],
      ["самоклеящийся крючок", [7], ["крючки для ванной", "крючок для ванной"]],
      ["ограничитель для двери", [10], ["дверные стопоры (ограничители)", "дверной стопор"]],
      ["дверной ограничитель", [10], ["дверные стопоры (ограничители)", "дверной стопор"]],
      ["дверной упор", [10], ["дверные стопоры (ограничители)", "дверной стопор"]],
      ["клей для линолеума", [5], ["клеи для напольных покрытий", "клей для линолеума"]],
      ["средство от плесени в ванной", [11], ["средства от плесени", "средство от плесени"]],
      ["средство от плесени", [11], ["средства от плесени", "средство от плесени"]],
      ["вешалка плечики", [14], ["вешалки для одежды", "плечики"]],
      ["краска для стен моющаяся", [11], ["краски для внутренних работ", "краска для стен и потолка"]],
    ];
    for (const [phrase, depts, labels] of PORTABLE_CORE_TERMS) {
      const allowDepts = new Set(depts);
      const labelSet = new Set(labels);
      const portCats = enrichedCats
        .filter(c => (c.count || 0) > 0 && allowDepts.has(c.dept) &&
          (labelSet.has(norm(c.label)) || (c.aliases || []).some(a => labelSet.has(norm(a)))))
        .sort((a, b) => (a.kind === "subgroup" ? 1 : 0) - (b.kind === "subgroup" ? 1 : 0) || (b.count || 0) - (a.count || 0));
      const portFam = portCats.filter(c => c.kind !== "subgroup");
      const ids = (portFam.length ? portFam : portCats).map(c => c.id);
      if (ids.length) {
        dictExact.set(norm(phrase), { ids, kind: "synonym", serviceOverlap: false });
        const sk = stemKey(norm(phrase));
        if (sk.length >= 2) {
          dictStem.set(sk, [...ids]);
        }
      }
    }
    const floorTypes = new Set(["Наливной пол", "Тёплый пол", "Ламинат", "Линолеум", "Плитка напольная"]);
    addDictEntry("пол", { kind: "broad", ids: enrichedCats.filter(c => c.kind === "family" && floorTypes.has(c.label)).map(c => c.id) });
    const purposeAliases = new Map([
      ["Межкомнатные двери", "дверь комнатная"],
      ["Коврик декоративный", "коврик комнатный"],
      ["Коврик для ванной", "коврик для санузла"],
      ["Спот", "спот потолочный"],
    ]);
    const taskRules = [...dictExact].filter(([, entry]) => entry.kind === "task")
      .map(([phrase, entry]) => ({ words: stemPhrase(phrase), ids: entry.ids }));

    function taskCategories(parsed) {
      if (parsed.constraints.length || parsed.isOutOfScope) return [];
      const request = parsed.searchNorm.replace(/^(?:чем|чтобы|во что|на чем|что взять|что нужно)\s+/, "");
      const words = stemPhrase(request);
      const matched = taskRules.filter(rule => rule.words.length >= 2 &&
        words[0] === rule.words[0] && words.length - rule.words.length <= 3 &&
        words.filter((word, i) => words.indexOf(word) === i).filter(word => rule.words.includes(word)).length === rule.words.length);
      if (!matched.length) return [];
      const longest = Math.max(...matched.map(rule => rule.words.length));
      return [...new Set(matched.filter(rule => rule.words.length === longest).flatMap(rule => rule.ids))]
        .map(id => byId.get(id));
    }

    // Also build exact/stem direct lookup over category labels & aliases (fast tier check)
    const catExactName = new Map();
    const catStemName = new Map();
    const catWordToIds = new Map();
    const catWordByLen = new Map();
    const baseFullSet = new Set();
    const productPhrases = new Map();
    for (const c of enrichedCats) {
      if ((c.count || 0) <= 0) continue;
      if (c.kind === "family") putArr(productPhrases, stemKey(c.label), c.id);
      for (const p of [c.label, ...(c.aliases || [])]) {
        const np = norm(p);
        if (!np) continue;
        putArr(catExactName, np, c.id);
        if (c.kind !== "scoped_family") baseFullSet.add(np);
        const sk = stemKey(np);
        if (sk.length >= 2) putArr(catStemName, sk, c.id);
        for (const w of tokens(np)) {
          if (w.length >= 5) {
            putArr(catWordToIds, w, c.id);
            if (!catWordByLen.has(w.length)) catWordByLen.set(w.length, new Set());
            catWordByLen.get(w.length).add(w);
          }
        }
      }
    }

    function embeddedDirections(parsed) {
      if (parsed.constraints.length || parsed.semanticTokens.length < 4) return [];
      const found = new Set();
      for (const clause of parsed.searchText.split(/[,;.!?]/)) {
        const text = clause.trim().split(/(?:^|\s)(?:не|вместо|кроме|без)\s+/i, 1)[0];
        const emphasis = text.match(/(?:^|\s)(?:именно|только)\s+([а-яё-]+)/i);
        const words = tokens(text);
        if (emphasis) {
          for (const id of productPhrases.get(stemKey(emphasis[1])) || []) found.add(id);
        }
        const start = /^(?:какой|какая|какие|какое|обычный|обычная|обычные|обычное)$/.test(words[0]) ? 1 : 0;
        for (const size of [2, 3, 4]) {
          if (start + size > words.length) break;
          const key = stemKey(words.slice(start, start + size).join(" "));
          for (const id of productPhrases.get(key) || []) found.add(id);
        }
      }
      const candidates = [...found].map(id => byId.get(id));
      // More specific families subsume a shorter phrase using the same words.
      return candidates.filter(c => !candidates.some(other => {
        if (c.dept !== other.dept || c === other) return false;
        const short = stemPhrase(c.label);
        const long = stemPhrase(other.label);
        return long.length > short.length && short.every(word => long.includes(word));
      }));
    }

    // 1. MiniSearch Category Index (814 taxonomy nodes)
    const categoryMs = new MiniSearch({
      fields: ["label", "aliases", "dictTerms", "parentLabel", "deptName"],
      storeFields: ["id"],
      tokenize: s => tokens(s),
      processTerm,
      searchOptions: {
        boost: { label: 4.0, aliases: 3.0, dictTerms: 2.5, parentLabel: 0.15, deptName: 0.1 },
        prefix: term => term.length >= 4,
        fuzzy: 0,
      },
    });
    categoryMs.addAll(
      enrichedCats
        .filter(c => (c.count || 0) > 0)
        .map(c => ({
          id: c.id,
          label: c.label || "",
          aliases: (c.aliases || []).join(" "),
          dictTerms: (catDictTerms.get(c.id) || []).slice(0, 40).join(" "),
          parentLabel: (c.parents || []).map(p => p.label || "").join(" "),
          deptName: departments[c.dept] || c.department || "",
        }))
    );

    // 2. MiniSearch SKU Index (47,474 SKUs — enriched with ERP abbrev expansions, brand translit & restored search-only family labels)
    const skuMs = new MiniSearch({
      fields: ["title", "extra"],
      storeFields: ["id"],
      tokenize: s => tokens(s),
      processTerm,
      searchOptions: {
        boost: { title: 3.0, extra: 1.6 },
        prefix: term => term.length >= 4,
        fuzzy: 0,
      },
    });
    const skuDocs = [];
    const siteTitleDocs = [];
    const hasErpAbbrev = Object.keys(erpAbbrev).length > 0;
    const hasBrandTranslit = Object.keys(brandTranslit).length > 0;
    const famMap = searchFamilyBySku && typeof searchFamilyBySku === "object" ? searchFamilyBySku : null;
    const restoredFamilies = new Map();
    const titleHeads = new Map();
    const familySkus = new Map();
    let trace;
    function traceSearch(query, limit, record) {
      trace = record;
      try {
        const result = search(query, limit);
        record({ stage: "visible", tier: result.matchTier, top6: (result.items || [result]).slice(0, 6).map(item => item.id || item.sku) });
        return result;
      } finally {
        trace = undefined;
      }
    }
    const translit = new Map();
    const addTranslit = word => {
      if (!/^[а-я]{3,}$/.test(word)) return;
      for (const key of QueryParser.translitKeys(word)) {
        const existing = translit.get(key);
        if (existing === undefined) translit.set(key, word);
        else if (existing && processTerm(existing) !== processTerm(word)) translit.set(key, null);
      }
    };
    for (const term of [...catExactName.keys(), ...dictExact.keys()]) tokens(term).forEach(addTranslit);
    const skuFamilyIds = sku => {
      const raw = [...(familiesBySku?.[sku] || []), ...(searchFamilyBySku?.[sku] ? [searchFamilyBySku[sku]] : [])];
      if (!splitMap.size) return raw;
      const out = [];
      for (const id of raw) {
        if (splitMap.has(id)) {
          for (const subId of splitMap.get(id)) {
            if ((splitFamSkusOverride.get(subId) || []).includes(sku)) out.push(subId);
          }
        } else {
          out.push(id);
        }
      }
      return out;
    };
    for (const [sku, e] of Object.entries(exact)) {
      const cleaned = QueryParser.fixMixedScript(cleanTitleForIndex(e[0]));
      const normTitle = norm(cleaned);
      const normPadded = " " + normTitle + " ";
      const rawTitleLow = cleaned.toLowerCase().replace(/ё/g, "е");
      const subject = subjectOf(cleaned);
      titleHeads.set(sku, subject);
      tokens(cleaned).slice(0, 3).forEach(addTranslit);
      for (const id of skuFamilyIds(sku)) {
        if (!familySkus.has(id)) familySkus.set(id, []);
        familySkus.get(id).push(sku);
      }
      const matchedEntities = new Set();
      const titleToks = normTitle.split(" ").filter(Boolean);
      for (let i = 0; i < titleToks.length; i++) {
        const list = titleAliasIndex.get(titleToks[i]);
        if (list) {
          for (const entity of list) {
            if (!entity.skuSet.has(sku)) {
              entity.skuSet.add(sku);
              entity.skus.push(sku);
            }
            matchedEntities.add(entity);
          }
        }
      }
      for (const [ta, list] of multiTitleAliases) {
        if (normPadded.includes(" " + ta + " ")) {
          for (const entity of list) {
            if (!entity.skuSet.has(sku)) {
              entity.skuSet.add(sku);
              entity.skus.push(sku);
            }
            matchedEntities.add(entity);
          }
        }
      }
      let extra = "";
      const parts = [];
      for (const entity of matchedEntities) {
        for (const a of entity.aliases) parts.push(a);
      }
      if (e[1] === 15 && normPadded.includes(" аша ")) parts.push("кухонный");
      const slashTokens = rawTitleLow.split(/[\s,;()]+/);
      for (let i = 0; i < slashTokens.length; i++) {
        const w = slashTokens[i].replace(/^\.+|\.+$/g, "");
        if (!w || w.length < 2) continue;
        if (Object.prototype.hasOwnProperty.call(EXTRA_ERP_ABBREV, w)) {
          parts.push(EXTRA_ERP_ABBREV[w]);
        }
        const stripped = w.replace(/[^а-яa-z0-9]/g, "");
        if (stripped === "аша" && e[1] === 15) parts.push("кухонный");
        else if (stripped === "свк" || /^св-к$/.test(w)) parts.push("светильник");
        else if (stripped === "лин" && e[1] === 13) parts.push("линейный");
        else if (stripped === "телларо" || stripped === "tellaro") parts.push("штора для ванны");
        else if (stripped === "дпо" && e[1] === 2) parts.push("межкомнатная дверь полотно");
        else if (stripped === "пл" && e[1] === 6) parts.push("плитка");
        else if (e[1] === 6 && /^(?:кг|кергр|кергранит)(?:\d|$)/.test(stripped)) parts.push("керамогранит");
        else if (e[1] === 6 && /^пл\d/.test(stripped)) parts.push("плитка");
        else if (e[1] === 6 && stripped === "моз") parts.push("мозаика");
        else if (e[1] === 5 && stripped === "лам") parts.push("ламинат");
        else if (e[1] === 5 && stripped === "лин") parts.push("линолеум");
        else if (e[1] === 5 && /^коврп/.test(stripped)) parts.push("ковровое покрытие ковролин");
        else if (e[1] === 7 && stripped === "ковр") parts.push("коврик");
        else if (e[1] === 5 && stripped === "ковр") parts.push("ковролин ковровое покрытие");
        else if (e[1] === 3 && (stripped === "роз" || /^роз\.?$/.test(w))) parts.push("розетка");
        else if (e[1] === 6 && /^эпок/.test(stripped)) parts.push(/клей/.test(rawTitleLow) ? "эпоксидный клей" : "эпоксидная затирка");
        else if (e[1] === 6 && /^цем\.?затир/.test(w)) parts.push("цементная затирка");
        else if (e[1] === 4 && /^насадк[аи]?-микс/.test(w)) parts.push("насадка миксер");
        else if (e[1] === 4 && /^дрель[- ]?шур/.test(w)) parts.push("дрель шуруповерт");
        else if ((e[1] === 7 || e[1] === 15) && stripped === "смес") parts.push("смеситель");
      }
      if (e[1] === 15 && /аша/i.test(rawTitleLow) && !normPadded.includes(" аша ")) parts.push("аша кухонный");
      if (e[1] === 13 && /(?:^|\s)6[.,]5\s*[кk](?=\s|$)/i.test(rawTitleLow)) parts.push("холодный свет");
      if (e[1] === 13 && skuSubgroups[sku] === 1351 && /^ламп/i.test(rawTitleLow)) parts.push("лампочка");
      if (e[1] === 13 && /(?:^|[^0-9.,])(?:2[.,]7|3(?:[.,]0)?)\s*[кk](?=$|[^а-яa-z])|(?:^|[^0-9])(?:2700|3000)\s*[кk](?=$|[^а-яa-z])/i.test(rawTitleLow)) parts.push("теплый свет");
      if (e[1] === 13 && skuSubgroups[sku] === 1332 && /трек/i.test(rawTitleLow)) parts.push("трековый светильник");
      if (e[1] === 4 && skuSubgroups[sku] === 420 && /дрел[ьи]\s+акк/i.test(rawTitleLow)) parts.push("шуруповерт аккумуляторный дрель-шуруповерт");
      if (e[1] === 4 && /sdspl/i.test(rawTitleLow)) parts.push("sds plus");
      if (e[1] === 4 && /(?:^|[^a-z0-9])(?:sdsmax|sdsm)(?=$|[^a-z0-9])/i.test(rawTitleLow)) parts.push("sds max");
      if (e[1] === 4 && /п\/бет/i.test(rawTitleLow)) parts.push("по бетону");
      if (e[1] === 15 && skuSubgroups[sku] === 1570 && /(?:^|[^а-яa-z0-9])индк?\.?(?=\s|$)/i.test(rawTitleLow)) parts.push("индукционная");
      if (e[1] === 15 && skuSubgroups[sku] === 1570 && /вар\.?\s*пов/i.test(rawTitleLow)) parts.push("варочная панель поверхность");
      if (e[1] === 8 && skuSubgroups[sku] === 840 && /п\/су/i.test(rawTitleLow)) parts.push("полотенцесушитель водяной");
      if (e[1] === 8 && skuSubgroups[sku] === 825 && /^труб/i.test(rawTitleLow)) parts.push("канализационная канализация");
      if (e[1] === 8 && skuSubgroups[sku] === 825 && /^кнопк/i.test(rawTitleLow)) parts.push("кнопка смыва");
      if (e[1] === 5 && /линол/i.test(rawTitleLow)) parts.push("линолеум для линолеума");
      if (e[1] === 1 && /профильн/i.test(rawTitleLow) && /труб/i.test(rawTitleLow)) parts.push("квадратного сечения");
      if (hasErpAbbrev || hasBrandTranslit || famMap) {
        if (hasErpAbbrev || hasBrandTranslit) {
          const rawToks = rawTitleLow.split(/[^а-яa-z0-9]+/);
          for (let i = 0; i < rawToks.length; i++) {
            const w = rawToks[i];
            if (!w || w.length < 2) continue;
            if (hasErpAbbrev && Object.prototype.hasOwnProperty.call(erpAbbrev, w) &&
                !(BuyerNaming?.CONTEXT_UNSAFE_ERP_ABBREV?.has(w))) {
              parts.push(erpAbbrev[w]);
            }
            if (hasBrandTranslit && Object.prototype.hasOwnProperty.call(brandTranslit, w)) {
              const alts = brandTranslit[w];
              for (let j = 0; j < alts.length; j++) parts.push(alts[j]);
            }
          }
        }
        if (famMap && Object.prototype.hasOwnProperty.call(famMap, sku)) {
          const fObj = byId.get(famMap[sku]);
          if (fObj && fObj.kind !== "subgroup" && fObj.dept === e[1] && fObj.subgroups?.includes(skuSubgroups[sku])) {
            parts.push(fObj.label);
            restoredFamilies.set(sku, fObj);
          }
        }
      }
      if (parts.length) extra = [...new Set(parts)].join(" ");
      skuDocs.push({
        id: sku,
        title: cleaned,
        extra,
      });
      if (typeof e[3] === "string" && norm(e[3]) !== norm(e[0])) {
        siteTitleDocs.push({ id: sku, title: QueryParser.fixMixedScript(cleanTitleForIndex(e[3])) });
      }
    }
    skuMs.addAll(skuDocs);
    // Alternate titles should recover missed queries without changing the existing SKU scores.
    const siteTitleMs = siteTitleDocs.length
      ? new MiniSearch({ fields: ["title"], tokenize: tokens, processTerm })
      : null;
    siteTitleMs?.addAll(siteTitleDocs);

    // Precompute confirmed prefix suggestion index (for 2-3 character queries, no random sku_fuzzy).
    const prefixEntries = [];
    const prefixSeen = new Set();
    const noisyPrefixLabel = label => {
      const words = norm(label).split(" ").filter(Boolean);
      return !words.length || (words.length === 2 && words[1].length <= 1);
    };
    const addPrefixEntry = (phrase, item, priority, baseScore) => {
      const np = norm(phrase);
      if (!np || np.length < 2) return;
      const key = (item.serviceIntent ? "svc:" : "cat:") + item.id;
      if (prefixSeen.has(key + "|" + np)) return;
      prefixSeen.add(key + "|" + np);
      prefixEntries.push({ norm: np, words: np.split(" "), item, priority, baseScore });
    };
    for (const c of enrichedCats) {
      if ((c.count || 0) <= 0 || !hasAnyAddr(c) || noisyPrefixLabel(c.label)) continue;
      if (BuyerNaming?.isForbiddenStub?.(c.label)) continue;
      const base = (c.kind === "family" ? 30 : c.kind === "scoped_family" ? 20 : 10) +
        (hasConfirmedK(c) ? 18 : 6) + Math.log1p(c.inStockCount || c.count || 0) * 2.5;
      addPrefixEntry(c.label, c, c.kind === "family" ? 3 : 2, base);
      for (const a of c.aliases || []) {
        if (!noisyPrefixLabel(a) && !BuyerNaming?.isForbiddenStub?.(a)) addPrefixEntry(a, c, 2, base - 4);
      }
    }
    const entityPrefixEntries = [];
    for (const entity of entityList) {
      if (entity.policy === "negative" || !entity.skus.length) continue;
      for (const a of entity.aliases) {
        if (a.length >= 2) entityPrefixEntries.push({ norm: a, entity });
      }
    }

    // 3. Confirmed service aliases (updated when navigation loads)
    const serviceWords = phrase => phrase.split(" ").map(word => processTerm(word) || word);
    let services = [];
    let serviceAliasList = [];
    let serviceTranslit = new Map();
    let servicePrefixEntries = [];
    let directionZones = {};
    function setServices(list, zones = directionZones) {
      services = Array.isArray(list) ? list : [];
      directionZones = zones;
      serviceAliasList = [];
      serviceTranslit = new Map();
      servicePrefixEntries = [];
      for (const svc of services) {
        const phrases = [svc.name, ...(svc.aliases || [])].map(norm).filter(Boolean);
        const prefixKey = svc.id.split(":")[0];
        for (const p of phrases) {
          serviceAliasList.push({ svc, phrase: p, stem: stemKey(p), ordered: serviceWords(p) });
          for (const w of p.split(" ")) {
            if (/^[а-я]{3,}$/.test(w)) {
              for (const tk of QueryParser.translitKeys(w)) {
                if (!serviceTranslit.has(tk)) serviceTranslit.set(tk, new Set());
                serviceTranslit.get(tk).add(svc);
              }
            }
          }
        }
        if (SERVICE_LATIN_ALIASES[prefixKey]) {
          for (const la of SERVICE_LATIN_ALIASES[prefixKey]) {
            if (!serviceTranslit.has(la)) serviceTranslit.set(la, new Set());
            serviceTranslit.get(la).add(svc);
          }
        }
        servicePrefixEntries.push({ norm: norm(svc.name), words: norm(svc.name).split(" "), svc });
        for (const p of phrases.slice(1, 5)) {
          if (p.length >= 3) servicePrefixEntries.push({ norm: p, words: p.split(" "), svc });
        }
      }
    }

    const STORE_SERVICE_ACTIONS = [
      [/(?:^| )(?:вернуть|обменять) (?:купленн\S* |бракованн\S* )?(?:товар|покупк)/, "customer_service"],
      [/(?:^| )обмен (?:купленн\S* |бракованн\S* )?(?:товар|покупк)/, "customer_service"],
      [/(?:^| )(?:расплатиться|оплатить) (?:за )?(?:покупк|заказ|товар)/, "checkouts_bank"],
      [/(?:^| )(?:забрать|получить) (?:свой |мой |интернет )?заказ/, "pickup"],
      [/(?:заказ|онлайн).*(?:где|куда) (?:его )?(?:забрать|получить)(?: |$)/, "pickup"],
      [/(?:^| )(?:отколеровать|заколеровать|колеровать) крас/, "service_tinting"],
      [/^(?:от|за)?ко+л+еров(?:к|а)\S*(?: крас\S*)?(?: |$)/, "service_tinting"],
      [/^(?:услуг[аи]\s+)?(?:от|за)?ко+л+еров(?:к|а)\S*(?:\s+(?:крас\S*|эмал\S*|штукатур\S*))?$/, "service_tinting"],
      [/^(?:услуг[аи]\s+)?(?:распил\S*|раскро[йя]\S*)\s+(?:дерев\S*|дос[оа]?к\S*|щит\S*|пол[оа]?к\S*|фанер\S*|дсп|лдсп|мдф|двп|осб|осп|osb|столешниц\S*|брус\S*|плит[ыа]?|лист\S*|мебельн\S*\s+\S+)(?:\s+и\s+\S+)?$/, "service_woodcut"],
      [/^(?:дсп|лдсп|мдф|двп|фанер\S*|столешниц\S*|дерев\S*|дос[оа]?к\S*)\s+распил\S*$/, "service_woodcut"],
      [/^(?:пункт\s+)?(?:самовывоз\S*|выдач[аиу]\S*)\s+(?:интернет[\s-]+)?заказ\S*(?:\s+онлайн)?$/, "pickup"],
      [/^(?:интернет[\s-]+)?заказ\S*\s+самовывоз\S*$/, "pickup"],
      [/(?:^| )(?:распилят|распилить|раскроят|раскроить) (?:деревянн\S* |мебельн\S* )?(?:дерев|доск|щит|полк|фанер)/, "service_woodcut"],
      [/(?:^| )стекл\S* (?:\S+ ){0,5}(?:порезал\S*|разрезал\S*|разрезат\S*)(?: |$)/, "service_woodcut"],
      [/(?:^| )(?:подшить|подшили|укоротить|укоротят) штор/, "service_curtains"],
    ];
    const SERVICE_LEAD_WORDS = new Set("мне можн найт иск расположен наход находся идт дойт где сто нуж оформ подойт как каков перв втор этаж подня спуст в на по до к с 1 2".split(" "));

    function matchesServiceFloor(question, service) {
      const floor = question.match(/(?:^| )(?:на )?(первом|втором|[12]) этаж(?:е)?(?: |$)/);
      return !floor || service.floor === (/^(?:первом|1)$/.test(floor[1]) ? 1 : 2);
    }

    function contextualServices(parsed) {
      if (!parsed.serviceQuestion || /(?:автовокзал|аэропорт|госуслуг|соседнем\s+(?:магазин|супермаркет)|у\s+себя\s+дома|самому|почт[аы]\s+россии)/.test(parsed.normalized)) return [];
      const question = parsed.normalized;
      const terms = serviceWords(parsed.intentNorm);
      const choice = new Map();
      const add = (svc, score) => {
        if (!matchesServiceFloor(question, svc)) return;
        if (!choice.has(svc.id) || choice.get(svc.id).score < score) choice.set(svc.id, { svc, score });
      };
      for (const [pattern, prefix] of STORE_SERVICE_ACTIONS) {
        if (!pattern.test(question)) continue;
        for (const svc of services) if (svc.id.split(":")[0] === prefix) add(svc, 75);
      }
      for (const { svc, ordered } of serviceAliasList) {
        if (!ordered.length) continue;
        const index = terms.findIndex((_term, i) => ordered.every((term, j) => terms[i + j] === term));
        if (index < 0) continue;
        const shortLead = terms.slice(0, index).every(term => SERVICE_LEAD_WORDS.has(term));
        if (ordered.length >= 2 || shortLead) add(svc, 50 + 10 * ordered.length - Math.min(index, 9));
      }
      const ranked = [...choice.values()].sort((a, b) => b.score - a.score);
      return ranked.filter(x => x.score === ranked[0]?.score).map(({ svc, score }) => ({ ...svc, _svcScore: score, _svcVia: "onsite_question" }));
    }
    setServices(initialServices);

    // Match services separated strictly into STRONG vs FUZZY tiers.
    function matchServicesDetailed(parsed) {
      if (!services.length || parsed.isSku) return { strong: [], fuzzy: [] };
      if (parsed.hasProductModifier) return { strong: [], fuzzy: [] };

      const candidates = [parsed.intentNorm];
      if (parsed.layoutNorm && parsed.layoutNorm !== parsed.intentNorm) {
        candidates.push(parsed.layoutNorm);
      }
      const isLatinSvc = /^[a-z]+$/.test(parsed.intentNorm) && parsed.intentNorm.length >= 3;

      const strongMap = new Map();
      const fuzzyMap = new Map();
      const add = (map, svc, score, via) => {
        const prev = map.get(svc.id);
        if (!prev || score > prev.score) map.set(svc.id, { svc, score, via });
      };
      if (isLatinSvc) {
        const tHits = serviceTranslit.get(parsed.intentNorm);
        if (tHits) {
          for (const svc of tHits) add(strongMap, svc, 92, "translit_exact");
        } else if (parsed.intentNorm.length >= 4) {
          for (const [tk, svcSet] of serviceTranslit) {
            if (Math.abs(tk.length - parsed.intentNorm.length) <= 1 && dist(tk, parsed.intentNorm) === 1) {
              for (const svc of svcSet) add(fuzzyMap, svc, 58, "translit_typo");
            }
          }
        }
      }

      for (const intent of candidates) {
        if (!intent) continue;
        const intentStem = stemKey(intent);
        const singleWord = !intent.includes(" ");
        const isLayout = intent !== parsed.intentNorm;
        const floorRequest = intent.match(/\s+на\s+([12]|первый|второй|первом|втором)\s+этаже?$/);

        for (const { svc, phrase, stem } of serviceAliasList) {
          if (intent === phrase) {
            add(strongMap, svc, isLayout ? 95 : 100, isLayout ? "layout_exact" : "exact");
          } else if (intentStem.length >= 4 && intentStem === stem && Math.abs(tokens(intent).length - tokens(phrase).length) === 0) {
            // Systemic stem collision guard: short stems (<=4 chars, e.g. Snowball "расп" for BOTH "распыл" and "распил")
            // must agree on unstemmed prefix up to min(a.len, b.len) - 1 so distinct root vowels never collide!
            let stemSafe = intentStem.length >= 5;
            if (!stemSafe) {
              const it = tokens(intent);
              const pt = tokens(phrase);
              stemSafe = it.length === pt.length && it.every((w, i) => {
                const pw = pt[i];
                const minLen = Math.min(w.length, pw.length);
                let lcp = 0;
                while (lcp < minLen && w[lcp] === pw[lcp]) lcp++;
                return lcp >= Math.max(3, minLen - 1);
              });
            }
            if (stemSafe) {
              add(strongMap, svc, isLayout ? 90 : 94, isLayout ? "layout_stem" : "stem");
            }
          } else if (singleWord && intent.length >= 4 && phrase.startsWith(intent) && !isLayout) {
            // Prefix match like "касс" -> "касса" only as strong if >= 5 chars or exact alias start;
            // short 4-char prefixes stay in fuzzy to prevent hijacking unrelated words!
            if (intent.length >= 5) add(strongMap, svc, 82, "prefix");
            else add(fuzzyMap, svc, 62, "short_prefix");
          } else if (!isLayout && floorRequest &&
              intent.slice(0, floorRequest.index) === phrase && svc.floor === (/^(?:1|перв)/.test(floorRequest[1]) ? 1 : 2)) {
            add(strongMap, svc, 84, "onsite_location");
          } else if (
            singleWord &&
            intent.length >= 4 &&
            !phrase.includes(" ") &&
            phrase.length >= 4 &&
            Math.abs(intent.length - phrase.length) <= 1 &&
            dist(intent, phrase) === 1
          ) {
            add(fuzzyMap, svc, 55, isLayout ? "layout_typo" : "typo");
          }
        }
        // Only try layout swap if original produced NO strong service match
        if (strongMap.size && !isLayout) break;
      }

      const sortSvc = m =>
        [...m.values()]
          .sort((a, b) => b.score - a.score || (a.svc.floor || 9) - (b.svc.floor || 9))
          .map(x => ({ ...x.svc, _svcScore: x.score, _svcVia: x.via }));

      // Also evaluate explicit store service action phrases (e.g. "коллеровка краски") without a question word
      if (!strongMap.size) {
        const qForAct = parsed.normalized;
        if (!/(?:автовокзал|аэропорт|госуслуг|соседнем\s+(?:магазин|супермаркет)|у\s+себя\s+дома|самому|почт[аы]\s+россии)/.test(qForAct)) {
          for (const [pattern, prefix] of STORE_SERVICE_ACTIONS) {
            if (!pattern.test(qForAct)) continue;
            for (const svc of services) {
              if (svc.id.split(":")[0] === prefix && matchesServiceFloor(qForAct, svc)) {
                add(strongMap, svc, 88, "action_phrase");
              }
            }
          }
        }
      }
      return { strong: strongMap.size ? sortSvc(strongMap) : contextualServices(parsed), fuzzy: sortSvc(fuzzyMap) };
    }

    function prefixSuggestions(prefixNorm, limit = 12, opts = {}) {
      const p = norm(prefixNorm);
      if (!p || p.length < 2 || p.includes(" ")) return [];
      const strictPrefixOnly = Boolean(opts.strictPrefixOnly);
      const catalogOnly = Boolean(opts.catalogOnly);
      const seen = new Map();
      const push = (key, item, score) => {
        const prev = seen.get(key);
        if (!prev || score > prev.score) seen.set(key, { item, score });
      };
      const projectHits = [];
      if (!catalogOnly) {
        for (const e of servicePrefixEntries) {
          const startsPhrase = strictPrefixOnly
            ? (e.norm.length > p.length && e.norm.startsWith(p))
            : e.norm.startsWith(p);
          const startsWord = !startsPhrase && e.words.some(w => (strictPrefixOnly ? w.length > p.length : true) && w.startsWith(p));
          if (startsPhrase || startsWord) {
            if (e.svc.project) {
              if (!projectHits.includes(e.svc)) projectHits.push(e.svc);
            } else {
              push("svc:" + e.svc.id.split(":")[0], { ...e.svc, serviceIntent: true }, startsPhrase ? 120 : 88);
            }
          }
        }
      }
      if (projectHits.length) {
        const order = ["service_bath_design:2", "service_kitchen_design:2", "service_storage_design:2", "service_joinery_design:2"];
        const allProjects = services.filter(s => s.project && s.deptLink);
        allProjects.sort((a, b) => {
          const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
        push("svc:project-group", {
          id: "group:projects",
          name: `Проектные отделы (${allProjects.length})`,
          label: "Проектные отделы",
          serviceIntent: true,
          projectGroup: true,
          floor: 2,
          children: allProjects.map(s => ({ ...s, serviceIntent: true })),
        }, 105);
      }
      for (const e of prefixEntries) {
        let startsPhrase, startsWord;
        if (strictPrefixOnly) {
          const isLabel = e.norm === norm(e.item.label);
          const head = e.words[0] || "";
          startsPhrase = isLabel && head.length > p.length && head.startsWith(p);
          startsWord = false;
        } else {
          startsPhrase = e.norm.startsWith(p);
          startsWord = !startsPhrase && e.words.some(w => w.startsWith(p));
        }
        if (startsPhrase || startsWord) {
          const lowVolPenalty = (e.item.lowVolume || (e.item.count || 0) <= 1) ? 25 : ((e.item.count || 0) === 2 ? 10 : 0);
          const roleIsAcc = e.item.role === "accessory" || e.item.role === "consumable" || e.item.role === "spare_part";
          const accPenalty = roleIsAcc ? 18 : 0;
          const dTier = resolveDemandTier(e.item);
          const demandBoost = !roleIsAcc && dTier >= 1 ? (dTier - 1) * 1.5 : 0;
          const score = (startsPhrase ? 100 : 72) + e.baseScore + e.priority * 4 + demandBoost - lowVolPenalty - accPenalty;
          push(`${e.item.dept}|${norm(e.item.label)}`, stripItem(e.item), score);
        }
      }
      if (!catalogOnly) {
        for (const { norm: en, entity } of entityPrefixEntries) {
          if (BuyerNaming?.VALID_SHORT_NOUNS?.has(p) && en !== p) continue;
          const ok = strictPrefixOnly ? (en.length > p.length && en.startsWith(p)) : en.startsWith(p);
          if (ok) {
            const depts = [...new Set(entity.skus.map(s => exact[s][1]))];
            const primaryDept = depts[0];
            const sample = entity.skus.slice(0, 3).map(s => makeProduct(s, exact[s]));
            push("brand:" + entity.id, {
              id: "brand:" + entity.id,
              label: entity.canonical,
              dept: primaryDept,
              department: departments[primaryDept] || "",
              locations: [],
              otherLocations: [],
              expoLocations: [],
              peripheryLocations: [],
              sampleProducts: sample,
              kind: "brand_suggest",
            }, 82);
          }
        }
      }
      const sorted = [...seen.values()].sort((a, b) => b.score - a.score || String(a.item.label || a.item.name).localeCompare(String(b.item.label || b.item.name), "ru"));
      const svcAll = sorted.filter(x => x.item.serviceIntent);
      const projEntry = svcAll.find(x => x.item.projectGroup);
      const nonProjSvc = svcAll.filter(x => !x.item.projectGroup).slice(0, projEntry ? 1 : 2).map(x => x.item);
      const projList = projEntry ? [projEntry.item] : [];
      const catTop = finalizeSemanticGroups(sorted.filter(x => !x.item.serviceIntent).map(x => x.item));
      // Strictly keep "Проектные отделы" at the very end AFTER all product categories (never splitting them).
      const maxCats = Math.max(0, limit - nonProjSvc.length - projList.length);
      const merged = [];
      for (const item of [...catTop.slice(0, maxCats), ...nonProjSvc, ...projList]) {
        if (!merged.includes(item)) merged.push(item);
      }
      return merged.slice(0, limit);
    }

    function detectBrandEntities(parsed) {
      const q = parsed.searchNorm || parsed.normalized;
      if (!q) return { entities: [], remainingNorm: q, remainingTokens: parsed.semanticTokens };
      const allWords = q.split(" ").filter(Boolean);
      const hasBrandCue = allWords.some(w => BRAND_CUE_WORDS.has(w));
      const matched = [];
      const consumedSpans = [];
      let work = " " + q + " ";
      for (const [alias, entity] of multiWordEntityAliases) {
        if (work.includes(" " + alias + " ")) {
          if (!matched.includes(entity)) matched.push(entity);
          consumedSpans.push(alias);
          work = work.replace(" " + alias + " ", " ");
        }
      }
      const remWords = [];
      for (const w of work.trim().split(" ").filter(Boolean)) {
        if (BRAND_CUE_WORDS.has(w)) continue;
        const entity = entityByAlias.get(w);
        if (entity && !matched.includes(entity)) {
          matched.push(entity);
          consumedSpans.push(w);
        } else {
          remWords.push(w);
        }
      }
      if (!matched.length) return { entities: [], remainingNorm: q, remainingTokens: parsed.semanticTokens };
      const consumedSet = new Set(consumedSpans.flatMap(s => s.split(" ")));
      const filteredMatched = matched.filter(entity => {
        if (entity.policy !== "contextual") return true;
        if (remWords.length === 0 || hasBrandCue) return true;
        if (parsed.constraints.length > 0 && parsed.semanticTokens.every(t => consumedSet.has(t))) return true;
        const entityDepts = new Set(entity.skus.map(s => exact[s]?.[1]).filter(Boolean));
        const remStems = remWords.map(processTerm).filter(Boolean);
        return remStems.some(st => entity.skus.some(sku => stemPhrase(exact[sku][0]).includes(st) && entityDepts.has(exact[sku][1])));
      });
      if (!filteredMatched.length) return { entities: [], remainingNorm: q, remainingTokens: parsed.semanticTokens };
      const remainingTokens = parsed.semanticTokens.filter(t => !consumedSet.has(t) && !BRAND_CUE_WORDS.has(t));
      return { entities: filteredMatched, remainingNorm: remWords.join(" ").trim(), remainingTokens };
    }

    function buildBrandDepartmentCards(entity, skus) {
      const byDept = new Map();
      const seenSku = new Set();
      for (const sku of skus) {
        if (seenSku.has(sku)) continue;
        const e = exact[sku];
        if (!e) continue;
        seenSku.add(sku);
        if (!byDept.has(e[1])) byDept.set(e[1], []);
        byDept.get(e[1]).push(sku);
      }
      const totalSkus = seenSku.size || 1;
      const rankedDepts = [...byDept.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
      if (!rankedDepts.length) return [];
      const [primaryDept, primarySkus] = rankedDepts[0];
      const primarySkuSet = new Set(primarySkus);
      const primaryTitleSet = new Set(primarySkus.map(s => norm(exact[s]?.[0] || "")).filter(Boolean));
      const primaryCount = primarySkus.length;
      const cards = [];
      for (const [dept, deptSkus] of rankedDepts) {
        let uniqueCount = deptSkus.length;
        if (dept !== primaryDept) {
          const uniq = deptSkus.filter(s => !primarySkuSet.has(s) && !primaryTitleSet.has(norm(exact[s]?.[0] || "")));
          uniqueCount = uniq.length;
          // If every item in the secondary dept duplicates the primary dept, omit the redundant card.
          if (uniqueCount === 0) continue;
        }
        const isPrimary = dept === primaryDept;
        const isSignificant = isPrimary || (uniqueCount >= 10 && uniqueCount / primaryCount >= 0.15);
        const rawChildren = dynamicGroupFromSkus(deptSkus, entity.canonical, Infinity).map(stripItem);
        // Merge any same-concept / wordform-duplicate children inside the same department
        const mergedChildMap = new Map();
        for (const ch of rawChildren) {
          const cleanLabel = BuyerNaming?.isForbiddenStub?.(ch.label)
            ? (BuyerNaming.officialSubgroupLabel(dept, ch.subgroups?.[0]) || ch.label)
            : ch.label;
          const wfKey = BuyerNaming?.canonicalWordformKey
            ? BuyerNaming.canonicalWordformKey(cleanLabel, stemRu)
            : norm(cleanLabel);
          if (!mergedChildMap.has(wfKey)) {
            mergedChildMap.set(wfKey, { items: [], labelVotes: [], skuIds: new Set(), subgroups: new Set(), samples: [] });
          }
          const bucket = mergedChildMap.get(wfKey);
          bucket.items.push(ch);
          bucket.labelVotes.push({ label: cleanLabel, count: ch.count || 0 });
          for (const s of ch.skuIds || []) bucket.skuIds.add(s);
          for (const sg of ch.subgroups || []) bucket.subgroups.add(sg);
          for (const sp of ch.sampleProducts || []) if (bucket.samples.length < 3) bucket.samples.push(sp);
        }
        const children = [...mergedChildMap.values()].map(bucket => {
          if (bucket.items.length === 1 && !BuyerNaming?.isForbiddenStub?.(bucket.items[0].label)) {
            return bucket.items[0];
          }
          const first = bucket.items[0];
          const chosenLabel = BuyerNaming?.choosePreferredWordform
            ? BuyerNaming.choosePreferredWordform(bucket.labelVotes)
            : first.label;
          const mergedSkuIds = [...bucket.skuIds];
          const chDist = mergedSkuIds.length
            ? aggregateAisleDistribution(mergedSkuIds, dept, chosenLabel)
            : { locations: first.locations || [], otherLocations: first.otherLocations || [], located: first.located || 0, primary: first.primary || false };
          const uniqLoc = (field, idFn) => [...new Map(bucket.items.flatMap(it => (it[field] || []).map(l => [idFn(l), l]))).values()];
          const navs = mergedSkuIds.length ? mergedSkuIds.map(s => navForSku(s, exact[s])) : [];
          return {
            ...first,
            label: chosenLabel,
            subgroups: [...bucket.subgroups].sort((a, b) => a - b),
            count: mergedSkuIds.length || bucket.items.reduce((acc, it) => acc + (it.count || 0), 0),
            located: chDist.located,
            locations: chDist.locations,
            otherLocations: chDist.otherLocations,
            peripheryLocations: uniqLoc("peripheryLocations", l => l.zone),
            expoLocations: uniqLoc("expoLocations", l => l.key),
            navigation: navs.length ? chooseGroupNavigation(navs) : first.navigation,
            skuIds: mergedSkuIds,
            sampleProducts: bucket.samples,
          };
        }).sort((a, b) => (b.count || 0) - (a.count || 0) || a.label.localeCompare(b.label, "ru"));
        const aisleDist = aggregateAisleDistribution(deptSkus, dept);
        const unique = (field, identify) => [...new Map(children.flatMap(item =>
          (item[field] || []).map(loc => [identify(loc), loc]))).values()];
        const locations = aisleDist.locations.length ? aisleDist.locations : unique("locations", loc => `${loc.floor}:${loc.aisle}`);
        const otherLocations = aisleDist.otherLocations;
        cards.push({
          id: `brand:${entity.id}:${dept}`,
          kind: "brand_department",
          dept,
          department: departments[dept] || "",
          label: departments[dept] || `Отдел ${dept}`,
          count: uniqueCount,
          skuCount: uniqueCount,
          uniqueCount,
          brandShare: +(uniqueCount / totalSkus).toFixed(4),
          brandSecondary: !isSignificant,
          located: aisleDist.located,
          locations,
          otherLocations,
          expoLocations: unique("expoLocations", loc => loc.key),
          peripheryLocations: unique("peripheryLocations", loc => loc.zone),
          subgroups: [...new Set(children.flatMap(c => c.subgroups || []))],
          sampleProducts: children.flatMap(c => c.sampleProducts || []).slice(0, 3),
          directionOptions: children,
          brandEntity: entity.canonical,
          _isPrimary: isPrimary ? 1 : 0,
          _isSignificant: isSignificant ? 1 : 0,
          _skuCount: uniqueCount,
        });
      }
      cards.sort((a, b) => b._isPrimary - a._isPrimary || b._isSignificant - a._isSignificant || b._skuCount - a._skuCount || a.dept - b.dept);
      return cards.map(({ _isPrimary, _isSignificant, _skuCount, ...card }) => card);
    }

    function filterBrandSkus(entitySkus, semTokens, nonBrandConstraints, { allowSubgroupFallback = true } = {}) {
      const wantAutoOnly = semTokens.some(t => /^автомат/i.test(t));
      const wantDrillDriver = semTokens.some(t => /^шуруповерт/i.test(t));
      const stemTargets = semTokens.map(processTerm).filter(Boolean);
      const specCandidates = [];
      for (const sku of entitySkus) {
        const e = exact[sku];
        if (!e) continue;
        const rawLow = cleanTitleForIndex(e[0]).toLowerCase().replace(/ё/g, "е");
        if (wantAutoOnly && /\bавдт\b|\bузо\b|\bдифавт/i.test(rawLow)) continue;
        if (wantDrillDriver && !/шур|шуруповерт/i.test(rawLow)) continue;
        if (nonBrandConstraints.length) {
          let specRow = skuConstraintIndex.get(sku);
          if (!specRow) {
            const specs = extractSpecs(rawLow);
            const specSet = new Set(specs.map(s => `${s.kind}:${s.key}`));
            if (/^болт\s+din\s*(?:931|933)\b/i.test(rawLow)) {
              const pair = specs.find(spec => spec.kind === "dim" && spec.parts.length === 2);
              if (pair) specSet.add("thread:m" + pair.parts[0]);
            }
            if (e[1] === 3 && /^(?:кабель|провод)(?:\s|$)/.test(rawLow)) {
              const pair = specs.find(spec => spec.kind === "dim" && spec.parts.length === 2);
              if (pair && /^\d+$/.test(pair.parts[0])) specSet.add("square_mm:" + pair.parts[1]);
            }
            specRow = { rawLow, specSet };
            if (skuConstraintIndex.size >= 4096) skuConstraintIndex.delete(skuConstraintIndex.keys().next().value);
            skuConstraintIndex.set(sku, specRow);
          }
          if (!nonBrandConstraints.every(c => skuMatchesConstraint(null, specRow.specSet, c, specRow.rawLow, effectiveBrandTranslit))) continue;
        }
        specCandidates.push({ sku, e, rawLow });
      }
      if (!stemTargets.length) return specCandidates.map(r => r.sku);

      const matchesTokens = (r, includeSub) => {
        const { sku, e, rawLow } = r;
        const famLabels = skuFamilyIds(sku).map(id => byId.get(id)?.label || "").join(" ");
        const subLabel = includeSub ? (subgroupByDeptCode.get(`${e[1]}:${skuSubgroups[sku]}`)?.label || "") : "";
        const rawToks = rawLow.split(/[^а-яa-z0-9/-]+/).filter(Boolean);
        const expandedParts = [];
        if (e[1] === 12 && /^шт\s/i.test(rawLow)) expandedParts.push("штора");
        for (const w of rawToks) {
          if (EXTRA_ERP_ABBREV[w]) expandedParts.push(EXTRA_ERP_ABBREV[w]);
          else if (erpAbbrev[w]) expandedParts.push(erpAbbrev[w]);
          if (w.includes("-")) {
            for (const sub of w.split("-")) {
              if (EXTRA_ERP_ABBREV[sub]) expandedParts.push(EXTRA_ERP_ABBREV[sub]);
              else if (erpAbbrev[sub]) expandedParts.push(erpAbbrev[sub]);
            }
          }
        }
        const hay = new Set(stemPhrase(`${rawLow} ${expandedParts.join(" ")} ${famLabels} ${subLabel}`));
        return stemTargets.every((st, idx) => {
          const orig = semTokens[idx];
          if (/^мешок|мешк/i.test(orig)) return true;
          if (hay.has(st)) return true;
          if (wantAutoOnly && /^автомат/i.test(orig) && /авт\.?\s*выкл|автоматическ/i.test(rawLow)) return true;
          if (wantDrillDriver && /^шуруповерт/i.test(orig) && /шур/i.test(rawLow)) return true;
          if (/^розетк/i.test(orig) && /розетк|р\/к|роз\./i.test(rawLow)) return true;
          if (/^серебр/i.test(orig) && /(?:^|[^а-я])сер(?:\.|(?=\s|\(|$))/i.test(rawLow)) return true;
          if (/^светл/i.test(orig) && /с-сер/i.test(rawLow)) return true;
          return false;
        });
      };

      const strict = specCandidates.filter(r => matchesTokens(r, false)).map(r => r.sku);
      if (strict.length || !allowSubgroupFallback) return strict;
      return specCandidates.filter(r => matchesTokens(r, true)).map(r => r.sku);
    }

    function repairTypoTokens(tokList) {
      let changed = false;
      const repaired = tokList.map(w => {
        if (!w || w.length < 4 || !/^[а-я]+$/.test(w)) return w;
        const st = processTerm(w);
        if (dictExact.has(w) || catExactName.has(w)) return w;
        if (st && st.length >= 3 && (tokenExistsInIndex(w) || knownStem(st))) return w;
        const cands = findTypoCandidates(w);
        if (!cands.length) return w;
        cands.sort((a, b) => (b.src === "dict" ? 1 : 0) - (a.src === "dict" ? 1 : 0) || b.ids.length - a.ids.length);
        const top = cands[0];
        if (top && (cands.length === 1 || top.src === "dict")) {
          changed = true;
          return top.term;
        }
        return w;
      });
      return { tokens: repaired, changed };
    }

    const modelCodeExists = code => {
      const low = code.toLowerCase();
      if (entityByAlias.has(low)) return true;
      const re = new RegExp(`(?:^|[^a-z0-9])${low.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-z0-9])`, "i");
      for (const e of Object.values(exact)) {
        if (re.test(e[0])) return true;
      }
      return false;
    };

    // Backwards-compatible helper for callers that only pass rawQuery + services list
    function matchServices(rawQuery, svcList) {
      if (svcList && svcList !== services) {
        const tmp = create([], {}, {}, {}, null, null, null, lexData, svcList);
        return tmp.matchServices(rawQuery);
      }
      const p = parseQuery(rawQuery, knownBrands);
      const { strong, fuzzy } = matchServicesDetailed(p);
      return strong.length ? strong : fuzzy;
    }

    // Multi-signal ranking score for a category/subgroup item.
    function scoreCategory(c, relevance, isFull, isFamilyPreferred, queryNorm = "") {
      const genericPenalty = isGenericLabel(c.label) ? 0.8 : 0;
      const roleIsAccessory = c.role === "accessory" || c.role === "consumable" || c.role === "spare_part";
      const accessoryPenalty = isAccessoryCategory(c, queryNorm) ? 1.6 : (roleIsAccessory && !isAccessoryCategory({ label: queryNorm }, "") ? 2.6 : 0);
      const addrScore = hasConfirmedK(c)
        ? 1.8
        : hasAnyAddr(c)
          ? 1.1
          : -3.5; // Strong penalty: unlocated items never push out located ones in Top-6
      const totalCount = catCount(c);
      const inStockShare = typeof c.inStockShare === "number" ? c.inStockShare : null;
      const inStockCount = typeof c.inStockCount === "number" ? c.inStockCount : null;
      let stockScore = 0;
      if (inStockShare !== null && totalCount > 0) {
        if (inStockCount === 0) stockScore = -0.8;
        else stockScore = 0.8 * inStockShare + 0.1 * Math.log1p(inStockCount);
      }
      const coreScore = hasAnyAddr(c) && typeof c.coreShare === "number" ? 0.35 * c.coreShare : 0;
      // CRITICAL RANKING RULE: meaning & role ALWAYS come before demand.
      // Consumables/chemistry with tier 5 NEVER outrank primary products.
      const dTier = resolveDemandTier(c);
      const allowDemandBoost = hasAnyAddr(c) && (accessoryPenalty === 0 || isAccessoryCategory({ label: queryNorm }, ""));
      const demandScore = allowDemandBoost && dTier >= 1 ? (dTier - 1) * 0.18 : 0;
      const specScore = isFamilyPreferred
        ? (c.kind === "subgroup" ? -0.55 : c.kind === "scoped_family" ? 0.1 : 0.45)
        : (c.kind === "subgroup" ? 0.4 : 0.0);
      // Gentle capped assortment volume signal so core 30-100 SKU directions lead tiny 2-3 SKU niche ones
      const volumeScore = hasAnyAddr(c) ? Math.min(1.8, 0.35 * Math.log1p(totalCount)) : 0;
      // Task 4: demote 1-2 SKU lowVolume families and prefer closer raw-character head affinity on single-word typos.
      const lowVolPenalty = c.kind === "family" ? (totalCount <= 1 ? 1.8 : totalCount === 2 ? 0.5 : 0) : 0;
      let affinityBonus = 0;
      if (queryNorm && !queryNorm.includes(" ") && queryNorm.length >= 4) {
        const labelWords = norm(c.label).split(" ").filter(Boolean);
        const qStem = stemKey(queryNorm);
        if (!labelWords.some(w => stemKey(w) === qStem)) {
          let best = 0;
          for (const w of labelWords) {
            const a = rawWordAffinity(queryNorm, w);
            if (a > best) best = a;
          }
          affinityBonus = best * 0.45;
        }
      }
      let headRankBoost = 0;
      if (queryNorm && queryNorm.includes(" ")) {
        const qSubj = subjectOf(queryNorm);
        if (qSubj) {
          if (isComplement(c.label, qSubj)) headRankBoost -= 4.5;
          else if (subjectOf(c.label) === qSubj) headRankBoost += 2.5;
        }
        const nonHeadStems = [...new Set(stemPhrase(queryNorm))].filter(st => st && st !== qSubj && !GENERIC_HEAD_STOP.has(st));
        if (nonHeadStems.length) {
          const lblStems = new Set(stemPhrase(c.label));
          const hits = nonHeadStems.filter(st => lblStems.has(st)).length;
          headRankBoost += Math.min(4.4, hits * 2.2);
        }
      }
      return relevance + headRankBoost + specScore + addrScore * (isFull ? 0.65 : 1) + stockScore + coreScore + demandScore + volumeScore + affinityBonus - genericPenalty - accessoryPenalty - lowVolPenalty + (isFull ? 1.5 : 0);
    }

    function resolveDepartmentIds(term) {
      if (Object.prototype.hasOwnProperty.call(DEPT_ALIASES, term)) {
        return DEPT_ALIASES[term].filter(id => departments[id]);
      }
      const ts = stemKey(term);
      return Object.entries(departments)
        .filter(([, label]) => norm(label) === term || (ts.length >= 4 && stemKey(label) === ts))
        .map(([id]) => Number(id));
    }

    // Display names for distinct uses attested by the title and its existing subgroup.
    const titleDirections = new Map([
      ["4:415", [/^[!_\s]*брусок\s+(?:д(?:ля|\/)?\s*шлиф|абраз)/i, "Шлифовальный брусок"]],
      ["4:430", [/^мойка (?:высокого давления|huter m195-pw-pro)(?=\s|$)/i, "Мойка высокого давления"]],
      ["3:340", [/^мойка воздуха(?=\s|$)/i, "Мойка воздуха"]],
      ["1:115", [/^уголок горячекатан/i, "Горячекатаный уголок"]],
      ["14:1415", [/^\s*направляющ/i, "Навесные направляющие для шкафов"]],
      ["14:1438", [/^\s*направляющ/i, "Направляющие для систем хранения"]],
      ["3:335", [/^\s*переходник/i, "Переходник для вентиляции"]],
    ]);

    function dynamicGroupFromSkus(skuIds, queryLabel, maxGroups = 12, scoreBySku = null, subjectFamilies = null, confirmedLabel = "") {
      const byParent = new Map();
      const meaning = new Set(stemPhrase(queryLabel));
      const evidence = new Map();
      const scopeScore = id => {
        if (evidence.has(id)) return evidence.get(id);
        const c = byId.get(id);
        const words = new Set(stemPhrase([c.label, ...(c.aliases || [])].join(" ")));
        const score = [...meaning].filter(word => words.has(word)).length;
        evidence.set(id, score);
        return score;
      };
      const classifyConcept = (e, sub) => {
        if (confirmedLabel) return confirmedLabel;
        if (BuyerNaming?.classifySkuBuyerGroup) {
          const concept = BuyerNaming.classifySkuBuyerGroup(e[0], e[1], sub, erpAbbrev, knownBrands, lemmaMap);
          if (concept && !BuyerNaming.isForbiddenStub(concept)) return concept;
        }
        return BuyerNaming?.officialSubgroupLabel?.(e[1], sub) || departments[e[1]] || `Отдел ${e[1]}`;
      };
      for (const sku of skuIds) {
        const e = exact[sku];
        if (!e) continue;
        const sub = skuSubgroups[sku];
        const familyIds = skuFamilyIds(sku).filter(id =>
          subjectFamilies ? subjectFamilies.has(id) : byId.get(id)?.kind === "family");
        const familyId = familyIds.reduce((best, id) => !best || scopeScore(id) > scopeScore(best) ? id : best, null);
        let parent = byId.get(familyId) || (!subjectFamilies && restoredFamilies.get(sku)) ||
          subgroupByDeptCode.get(`${e[1]}:${sub}`);
        let bucketKey = parent ? parent.id : null;
        let conceptOverride = null;
        // For broad subgroup-only matches, missing parents, or stub labels, refine by actual SKU concept
        // and merge same-purpose SKUs across subgroups of the same department.
        const isBroadSubgroup = !parent || parent.kind === "subgroup" || BuyerNaming?.isForbiddenStub?.(parent.label);
        if (isBroadSubgroup) {
          const concept = classifyConcept(e, sub);
          const offSub = BuyerNaming?.officialSubgroupLabel?.(e[1], sub) || "";
          if (concept && concept !== offSub && !BuyerNaming?.isForbiddenStub?.(concept)) {
            const cKey = BuyerNaming?.canonicalWordformKey
              ? BuyerNaming.canonicalWordformKey(concept, stemRu)
              : norm(concept);
            bucketKey = `concept:${e[1]}:${cKey}`;
            conceptOverride = concept;
          } else if (!parent) {
            const safeLabel = offSub || departments[e[1]] || `Отдел ${e[1]}`;
            bucketKey = `sub:${e[1]}:${sub ?? "0"}`;
            parent = {
              id: bucketKey,
              kind: "subgroup",
              dept: e[1],
              department: departments[e[1]] || "",
              label: safeLabel,
              subgroups: sub !== undefined && sub !== null ? [sub] : [],
              parents: [],
            };
          }
        }
        if (!byParent.has(bucketKey)) {
          byParent.set(bucketKey, {
            parent: conceptOverride
              ? {
                  id: parent ? parent.id : `sub:${e[1]}:${sub ?? "0"}`,
                  kind: "concept",
                  dept: e[1],
                  department: departments[e[1]] || "",
                  label: conceptOverride,
                  subgroups: new Set(sub !== undefined && sub !== null ? [sub] : []),
                  parents: parent?.parents || [],
                }
              : { ...parent, subgroups: new Set(parent.subgroups || (sub !== undefined && sub !== null ? [sub] : [])) },
            labelVotes: new Map([[conceptOverride || parent.label, 0]]),
            rows: [],
          });
        }
        const entry = byParent.get(bucketKey);
        if (sub !== undefined && sub !== null) entry.parent.subgroups.add(sub);
        const voteLabel = conceptOverride || parent.label;
        entry.labelVotes.set(voteLabel, (entry.labelVotes.get(voteLabel) || 0) + 1);
        entry.rows.push({ sku, e, bm25: scoreBySku ? (scoreBySku.get(sku) || 0) : 0 });
      }
      const groups = [];
      for (const { parent, labelVotes, rows } of byParent.values()) {
        const queryTerms = [...meaning].filter(st => st.length >= 2 && !knownBrands.has(st));
        if (queryTerms.length) {
          const titleRel = r => {
            const tSet = new Set(stemPhrase(cleanTitleForIndex(r.e[0])));
            return queryTerms.reduce((acc, st) => acc + (tSet.has(st) ? 1 : 0), 0);
          };
          if (scoreBySku) {
            rows.sort((a, b) => b.bm25 - a.bm25 || titleRel(b) - titleRel(a));
          } else {
            rows.sort((a, b) => titleRel(b) - titleRel(a));
          }
        } else if (scoreBySku) {
          rows.sort((a, b) => b.bm25 - a.bm25);
        }
        let inStock = 0;
        const pCounts = new Map(), eCounts = new Map(), navs = [];
        for (const r of rows) {
          if ((skuTier(r.sku) || 0) > 0) inStock++;
          for (const pl of skuP(r.sku)) pCounts.set(pl.zone, (pCounts.get(pl.zone) || 0) + 1);
          for (const ex of skuExpo(r.sku)) {
            if (!eCounts.has(ex.key)) eCounts.set(ex.key, { ...ex, count: 0 });
            eCounts.get(ex.key).count++;
          }
          navs.push(navForSku(r.sku, r.e));
        }
        const subList = [...(parent.subgroups || [])].sort((a, b) => a - b);
        let titleLabel = BuyerNaming?.choosePreferredWordform
          ? BuyerNaming.choosePreferredWordform([...labelVotes.entries()].map(([label, count]) => ({ label, count })))
          : parent.label;
        const direction = parent.kind === "subgroup" && titleDirections.get(`${parent.dept}:${subList[0]}`);
        if (direction && rows.every(row => direction[0].test(row.e[0]))) titleLabel = direction[1];
        if (BuyerNaming?.isForbiddenStub?.(titleLabel)) {
          const sampleLabel = rows[0] && classifyConcept(rows[0].e, subList[0]);
          if (sampleLabel && !BuyerNaming.isForbiddenStub(sampleLabel)) titleLabel = sampleLabel;
        }
        // Derive role & specific label via SKU passport when parent label is bare/ambiguous
        let groupRole = parent.role || "primary";
        if (BuyerNaming?.classifySkuPassport && rows.length) {
          const pVotes = new Map();
          const rVotes = new Map();
          for (const r of rows.slice(0, 25)) {
            const pp = BuyerNaming.classifySkuPassport(r.e[0], parent.dept, subList[0] ?? skuSubgroups[r.sku], erpAbbrev, knownBrands, lemmaMap);
            if (pp?.buyerLabel && !BuyerNaming.isForbiddenStub(pp.buyerLabel)) {
              pVotes.set(pp.buyerLabel, (pVotes.get(pp.buyerLabel) || 0) + 1);
            }
            if (pp?.role) rVotes.set(pp.role, (rVotes.get(pp.role) || 0) + 1);
          }
          const topRoleEntry = [...rVotes.entries()].sort((a, b) => b[1] - a[1])[0];
          if (topRoleEntry && topRoleEntry[1] >= Math.ceil(Math.min(rows.length, 25) * 0.5)) {
            groupRole = topRoleEntry[0];
          }
          const topLblEntry = [...pVotes.entries()].sort((a, b) => b[1] - a[1])[0];
          const tlLow = String(titleLabel || "").toLowerCase().replace(/ё/g, "е").trim();
          const isBareAmbig = !tlLow.includes(" ") && BuyerNaming.AMBIGUOUS_SINGLE_WORD_HEADS?.has(tlLow);
          if (topLblEntry && topLblEntry[1] >= Math.ceil(Math.min(rows.length, 25) * 0.6) &&
              (isBareAmbig || (parent.kind === "subgroup" && topLblEntry[0] !== parent.label && topLblEntry[0].includes(" ")))) {
            titleLabel = topLblEntry[0];
          }
        }
        const aisleDist = aggregateAisleDistribution(rows.map(r => r.sku), parent.dept, titleLabel);
        const located = aisleDist.located;
        const dynPeriphery = [...pCounts].map(([zone, count]) => ({ zone, count })).sort((a, b) => b.count - a.count);
        const dynExpo = [...eCounts.values()].sort((a, b) => b.count - a.count);
        const prom = promoteDominantExpo(aisleDist.locations, aisleDist.otherLocations, dynExpo, parent.dept);
        const finalVis = prom.locations;
        const otherLocations = prom.otherLocations;
        const primary = prom.promoted ? prom.locations.length === 1 : aisleDist.primary;
        const whOnly = !finalVis.length && !dynPeriphery.length && !dynExpo.length && inStock > 0;
        const groupNav = whOnly
          ? { kind: "none", key: null, warehouseOnly: true, reason: "warehouse_only" }
          : alignNavigationWithLocations(finalVis, dynPeriphery, dynExpo, chooseGroupNavigation(navs));
        const id = `title:${parent.id}:${encodeURIComponent(norm(titleLabel))}:${encodeURIComponent(norm(queryLabel))}`;
        const c = {
          kind: "catalog_match",
          id,
          categoryId: parent.id,
          label: parent.dept === 2 && titleLabel === "Брусок" ? "Деревянный брусок" : titleLabel,
          matchedQuery: String(queryLabel).trim(),
          dept: parent.dept,
          department: parent.department,
          parents: parent.parents,
          subgroups: subList,
          role: groupRole,
          ...(whOnly ? { warehouseOnly: true } : {}),
          count: rows.length,
          located,
          inStockCount: inStock,
          inStockShare: rows.length ? +(inStock / rows.length).toFixed(4) : 0,
          locations: finalVis,
          otherLocations,
          peripheryLocations: dynPeriphery,
          expoLocations: dynExpo,
          signLocations: [],
          primary,
          navigation: groupNav,
          skuIds: rows.map(r => r.sku),
          sampleProducts: rows.slice(0, 3).map(r => makeProduct(r.sku, r.e)),
        };
        let rel;
        if (scoreBySku) {
          const topK = rows.slice(0, 3).reduce((acc, r) => acc + r.bm25, 0);
          const best = rows[0]?.bm25 || 0;
          rel = 4.0 + Math.log1p(best) * 2.2 + Math.log1p(topK) * 1.1;
        } else {
          rel = 5.0 + 0.55 * Math.log1p(rows.length);
        }
        const sc = scoreCategory(c, rel, false, false);
        groups.push({ c, score: sc });
      }
      groups.sort((a, b) => b.score - a.score || b.c.count - a.c.count || a.c.label.localeCompare(b.c.label, "ru"));
      if (trace) trace({ stage: "grouped", groups: groups.map(({ c, score }) => ({
        key: c.categoryId, label: c.label, score, skuIds: c.skuIds,
      })) });
      dynamicById.clear();
      for (const g of groups) dynamicById.set(g.c.id, g.c);
      return groups.slice(0, maxGroups).map(g => g.c);
    }

    const dynamicById = new Map();
    const skuConstraintIndex = new Map();

    // Check SKU titles matching semantic tokens AND structured constraints.
    function findSkusWithConstraints(semanticTokens, constraints, allowFuzzy = false, useOr = false, {
      subject = null, subjectFamilies = null, expandFamilies = false, requireFamily = false,
    } = {}) {
      const qStr = semanticTokens.join(" ");
      let candidates;
      if (qStr.length >= 2) {
        candidates = skuMs.search(qStr, {
          prefix: term => term.length >= 4,
          fuzzy: allowFuzzy ? term => fuzzyMaxFor(term) : false,
          combineWith: useOr ? "OR" : "AND",
        });
        if (useOr && semanticTokens.length >= 2) {
          const anchor = processTerm(leadingProductToken(semanticTokens));
          const minHits = Math.max(2, Math.ceil(semanticTokens.length * 0.5));
          candidates = candidates.filter(r => r.queryTerms.length >= minHits &&
            (r.queryTerms.includes(anchor) || r.queryTerms.length >= 3)).slice(0, 1200);
        }
      } else if (constraints.length) {
        if (constraints.length === 1 && constraints[0].kind === "code" && QueryParser.CODE_ALIASES?.[constraints[0].key]) {
          candidates = skuMs.search(QueryParser.CODE_ALIASES[constraints[0].key].join(" "), { prefix: false, fuzzy: false, combineWith: "OR" });
        } else {
          const cStr = constraints.map(c => c.raw).join(" ");
          candidates = skuMs.search(cStr, { prefix: term => term.length >= 4, fuzzy: false, combineWith: "AND" });
        }
      } else {
        return { matched: [], semanticOnly: [], scoreMap: null };
      }
      if (subject) {
        candidates = candidates.filter(row => requireFamily
          ? skuFamilyIds(row.id).some(id => subjectFamilies.has(id))
          : matchesSkuSubject(row.id, subject, subjectFamilies));
        if (expandFamilies) {
          const present = new Set(candidates.map(row => row.id));
          const modifiers = semanticTokens.map(processTerm).filter(word => word && word !== subject);
          for (const id of subjectFamilies) {
            for (const sku of familySkus.get(id) || []) {
              if (!present.has(sku) && (!modifiers.length ||
                  modifiers.every(word => stemPhrase(exact[sku][0]).includes(word)))) {
                candidates.push({ id: sku, score: 1 });
              }
              present.add(sku);
            }
          }
        }
      }
      if (!candidates.length) return { matched: [], semanticOnly: [], scoreMap: null };

      const scoreMap = new Map();
      const semanticIds = [];
      for (let i = 0; i < candidates.length; i++) {
        semanticIds.push(candidates[i].id);
        scoreMap.set(candidates[i].id, candidates[i].score);
      }
      if (!constraints.length) return { matched: semanticIds, semanticOnly: semanticIds, scoreMap };

      const matched = [];
      const maxCheck = Math.min(candidates.length, 4000);
      for (let i = 0; i < maxCheck; i++) {
        const sku = candidates[i].id;
        const e = exact[sku];
        if (!e) continue;
        let specRow = skuConstraintIndex.get(sku);
        if (!specRow) {
          const rawLow = cleanTitleForIndex(e[0]).toLowerCase().replace(/ё/g, "е");
          const specs = extractSpecs(rawLow);
          const specSet = new Set(specs.map(s => `${s.kind}:${s.key}`));
          // In these ERP bolt titles, the first number of the DIN diameter×length pair is the thread.
          if (/^болт\s+din\s*(?:931|933)\b/i.test(rawLow)) {
            const pair = specs.find(spec => spec.kind === "dim" && spec.parts.length === 2);
            if (pair) specSet.add("thread:m" + pair.parts[0]);
          }
          if (e[1] === 3 && /^(?:кабель|провод)(?:\s|$)/.test(rawLow)) {
            const pair = specs.find(spec => spec.kind === "dim" && spec.parts.length === 2);
            if (pair && /^\d+$/.test(pair.parts[0])) specSet.add("square_mm:" + pair.parts[1]);
          }
          if (e[1] === 4 && /(?:^|[^a-z0-9])sds(?:pl|max|m)(?=$|[^a-z0-9])/i.test(rawLow)) {
            specSet.add("code:sds");
          }
          if (e[1] === 13) {
            if (/(?:^|[^а-яa-z0-9])[eе]27(?=$|[^0-9])/i.test(rawLow)) specSet.add("code:e27");
            if (/(?:^|[^а-яa-z0-9])[eе]14(?=$|[^0-9])/i.test(rawLow)) specSet.add("code:e14");
            if (/(?:^|[^а-яa-z0-9])gu10(?=$|[^0-9])/i.test(rawLow)) specSet.add("code:gu10");
          }
          specRow = { rawLow, specSet };
          if (skuConstraintIndex.size >= 4096) skuConstraintIndex.delete(skuConstraintIndex.keys().next().value);
          skuConstraintIndex.set(sku, specRow);
        }
        const { rawLow, specSet } = specRow;
        const ok = constraints.every(c => skuMatchesConstraint(null, specSet, c, rawLow, effectiveBrandTranslit));
        if (ok) matched.push(sku);
      }
      return { matched, semanticOnly: semanticIds, scoreMap };
    }

    // Damerau adjacent-transposition repair for Russian typos (MiniSearch uses Levenshtein where swap=2)
    function tokenExistsInIndex(tok) {
      if (!tok) return false;
      const st = processTerm(tok);
      if (!st) return false;
      if (dictExact.has(tok) || catExactName.has(tok)) return true;
      if (categoryMs._index.has(st)) return true;
      if (skuMs._index.has(st)) return true;
      return false;
    }

    function repairTransposedTokens(tokList) {
      let changed = false;
      const repaired = tokList.map(w => {
        if (!w || w.length < 5 || !/^[а-я]+$/.test(w)) return w;
        if (tokenExistsInIndex(w)) return w;
        let best = null;
        let bestScore = 0;
        for (let i = 0; i < w.length - 1; i++) {
          if (w[i] === w[i + 1]) continue;
          const cand = w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);
          const st = processTerm(cand);
          if (!st) continue;
          let sc = 0;
          if (dictExact.has(cand) || catExactName.has(cand)) sc = 100000;
          else if (categoryMs._index.has(st)) sc = 50000;
          else if (skuMs._index.has(st)) sc = 1;
          if (sc > bestScore) {
            bestScore = sc;
            best = cand;
          }
        }
        if (best) {
          changed = true;
          return best;
        }
        return w;
      });
      return { tokens: repaired, changed };
    }

    function leadingProductToken(words) {
      const meaningful = words.filter(t => t.length >= 3 && !GENERIC_HEAD_STOP.has(t));
      const clearlyAdjectival = /(?:овый|овая|овое|овые|альный|альная|альное|альные|ельный|ельная|ельное|ельные|ческий|ческая|ческое|ческие|енный|енная|енное|енные|ной|ная|ное|ные)$/;
      return meaningful.find(t => !clearlyAdjectival.test(t) || dictExact.has(t) || catExactName.has(t)) || meaningful[0];
    }

    // The complement describes compatibility, purpose, material or a bundled part.
    // Compare the subject before the complement, including ERP's abbreviated "д/" and "с/".
    function subjectOf(text, semantic = null) {
      const left = tokens(text.split(relation, 1)[0]);
      const words = semantic
        ? left.filter(word => semantic.includes(word))
        : left.filter(word => /^[а-я]+$/.test(word));
      const word = words.find(word => word.length >= 3 && !isDescriptor(word) && !GENERIC_HEAD_STOP.has(word)) || words[0];
      return word === "свет" && !semantic ? stemRu(word) : processTerm(word);
    }

    function isDescriptor(word) {
      return /(?:ый|ая|ое|ые|ной|овой|евой|ний|кий|кие|жий|жие|ского|ному|ного|ными)$/i.test(word);
    }

    function familiesForSubject(word, subject) {
      const ids = [
        ...(catExactName.get(word) || []),
        ...(catStemName.get(subject) || []),
        ...(dictExact.get(word)?.ids || []),
      ];
      return new Set(ids.filter(id => {
        const c = byId.get(id);
        return c && c.kind !== "subgroup" && !isComplement(c.label, subject);
      }));
    }

    function isComplement(label, subject) {
      const boundary = label.search(relation);
      return boundary >= 0 && subjectOf(label) !== subject && stemPhrase(label.slice(boundary)).includes(subject);
    }

    const ACCESSORY_HEAD_STEMS = new Set([
      "гайк", "отвод", "заглушк", "держател", "адаптер", "переходник", "отражател",
      "прокладк", "кольц", "картридж", "ремкомплект", "ремонтн", "поликарбонат",
      "крепеж", "хомут", "тройник", "уголок", "крышк", "рамк", "подставк", "розет",
    ]);
    const KIT_PART_COMPOUNDS = new Set(["кран-букса", "кран букса"]);

    /**
     * Classify a SKU's semantic word role relative to the requested `subject` stem:
     *   1 = primary target product
     *   2 = special variety / core compound
     *   3 = accessory, spare part, or repair kit FOR the target product
     *   4 = fabrication material attribute (e.g. MDF toilet seat when searching "мдф")
     *   5 = brand / collection / mounting specification mention (e.g. "5 болт." on a heater)
     *   6 = another product mentioning the target product in kit/specification
     */
    function isKnownProductConcept(word) {
      const n = norm(word);
      return Boolean(n && BuyerNaming?.KNOWN_PRODUCT_CONCEPTS?.has(n));
    }

    function isMaterialProductSku(sku, materialKey) {
      const e = exact[sku];
      if (!e) return false;
      const mat = norm(materialKey);
      const expanded = BuyerNaming?.expandErpTitle
        ? BuyerNaming.expandErpTitle(e[0], e[1], erpAbbrev)
        : cleanTitleForIndex(e[0]).toLowerCase().replace(/ё/g, "е");
      const rawToks = tokens(expanded).filter(t => t.length >= 2 && !knownBrands.has(t));
      const headRaw = rawToks[0] || "";
      const headStem = processTerm(headRaw);
      const buyerLabel = BuyerNaming?.classifySkuBuyerGroup
        ? norm(BuyerNaming.classifySkuBuyerGroup(e[0], e[1], skuSubgroups[sku], erpAbbrev, knownBrands, lemmaMap))
        : "";
      const buyerHead = buyerLabel.split(/\s+/)[0] || "";
      const buyerHeadStem = processTerm(buyerHead);
      const matForms = BuyerNaming?.MATERIAL_FORM_HEADS;
      const finObjs = BuyerNaming?.FINISHED_OBJECT_HEADS;
      const matchesSet = (set, ...vals) => {
        if (!set) return false;
        return vals.some(v => v && (set.has(v) || [...set].some(k => k.length >= 3 && (v === k || v.startsWith(k)))));
      };
      // If head or classified buyer group is a finished consumer object (toilet seat, frame, mirror, plinth, etc.),
      // the material keyword is only a fabrication attribute (Role 4), NOT the primary product!
      if (matchesSet(finObjs, headRaw, headStem, buyerHead, buyerHeadStem)) return false;
      if (matchesSet(matForms, headRaw, headStem, buyerHead, buyerHeadStem)) return true;
      // Also allow explicit "стеновая панель", "панель", "плита" in first 2 tokens (e.g. "белая панель мдф")
      const secondRaw = rawToks[1] || "";
      const secondStem = processTerm(secondRaw);
      if (matchesSet(matForms, secondRaw, secondStem) && !matchesSet(finObjs, headRaw, headStem)) return true;
      // Direct material code itself as head token
      if (headRaw === mat) return true;
      return false;
    }

    function classifySkuWordRole(sku, subject, familyIds) {
      if (!subject) return 1;
      const e = exact[sku];
      if (!e) return 6;
      const rawClean = cleanTitleForIndex(e[0]).toLowerCase().replace(/ё/g, "е");
      const head = titleHeads.get(sku);
      const rawTokens = tokens(rawClean).filter(t => t.length >= 2);
      const firstRaw = rawTokens[0] || "";
      const headIsSubject = head === subject;

      // Explicit accessory / part FOR target (e.g. "гайка для сифона", "держатель для отверток", "заглушки к плинтусу")
      const forTargetRe = new RegExp(`(?:^|[^а-яa-z0-9])(?:для|д\\/|под|к|от)\\s+(?:\\S+\\s+)?\\S*${subject.slice(0, Math.max(3, Math.min(5, subject.length)))}`);
      if (!headIsSubject && forTargetRe.test(rawClean)) return 3;

      const WB = "(?:^|[^а-яa-z0-9])";
      const WE = "(?=$|[^а-яa-z0-9])";
      // Mounting / technical spec mention (Role 5), e.g. "НАГРЕВАТЕЛЬНЫЙ ЭЛЕМЕНТ 2КВТ, 5 БОЛТ."
      if (subject === processTerm("болт") && (new RegExp(`${WB}\\d+\\s+болт`).test(rawClean) || /^нагревательн\S*\s+элемент/.test(rawClean))) {
        return 5;
      }
      // Explicit "набор <subject>" fastener kits (e.g. "набор плинтуса пп 6х40")
      if (/^(?:топ\d+\s+)?(?:набор|к-т|комплект)\s+плинтус/.test(rawClean)) return 3;
      if (/^поликарбонат\s+д\/защ/.test(rawClean)) return 3;
      if (/^регулятор\s+давлен/.test(rawClean) && subject === processTerm("фильтр")) return 6;
      if (new RegExp(`^респиратор${WE}`).test(rawClean) && subject === processTerm("фильтр")) return 6;
      if (new RegExp(`^(?:ванна|перелив)${WE}`).test(rawClean) && subject === processTerm("сифон")) return 6;
      if (new RegExp(`^шпатель${WE}`).test(rawClean) && subject === processTerm("отвертка")) return 6;
      if (new RegExp(`^мультиметр${WE}`).test(rawClean) && subject === processTerm("отвертка")) return 6;
      if (/^ключ-отверт/.test(rawClean) && subject === processTerm("отвертка")) return 6;
      if (new RegExp(`^арматура${WE}`).test(rawClean) && subject === processTerm("подводка")) return 6;
      if (new RegExp(`^пакет${WE}`).test(rawClean) && subject === processTerm("замок")) return 6;
      if (/^(?:молоток|лом)-гвозд/.test(rawClean) && subject === processTerm("гвоздь")) return 6;
      // Also catch "набор ... для <subject>" / "<subject> в комплекте" patterns generally
      if (new RegExp(`${WB}с\\s+(?:\\S+\\s+)?${subject.slice(0, Math.max(3, Math.min(5, subject.length)))}`).test(rawClean) && !headIsSubject) return 6;

      // Part compound (e.g. "кран-букса" when searching "кран")
      if (KIT_PART_COMPOUNDS.has(`${rawTokens[0]} ${rawTokens[1]}`) && subject !== processTerm("букса")) {
        return 3;
      }

      // Direct head match or compound head containing the subject (e.g. "гофросифон", "отвертка-пробник")
      if (headIsSubject) return 1;
      const subjStem = subject.slice(0, Math.max(3, Math.min(6, subject.length)));
      if (firstRaw && firstRaw.includes(subjStem) && firstRaw.length >= subjStem.length + 2) {
        if (!ACCESSORY_HEAD_STEMS.has(head)) return 2;
      }

      // Check hyphenated head token in first 2 tokens (e.g. "индикаторная отвертка-пробник", "фильтр-осушитель")
      for (const tok of rawClean.split(/\s+/).slice(0, 3)) {
        if (tok.includes("-")) {
          const segs = tok.split("-").map(processTerm).filter(Boolean);
          if (segs.includes(subject) && !ACCESSORY_HEAD_STEMS.has(head)) return 2;
        }
      }

      // Family membership match when NOT an accessory head
      if (familyIds && familyIds.size && skuFamilyIds(sku).some(id => familyIds.has(id))) {
        if (ACCESSORY_HEAD_STEMS.has(head) && head !== subject) return 3;
        return 1;
      }

      // Accessory head noun mentioning subject somewhere else
      if (ACCESSORY_HEAD_STEMS.has(head) && head !== subject) return 3;

      return 6;
    }

    function classifySkuRelation(sku, subject, familyIds) {
      return classifySkuWordRole(sku, subject, familyIds);
    }

    function matchesSkuSubject(sku, subject, familyIds) {
      return classifySkuRelation(sku, subject, familyIds) <= 2;
    }

    function finalizeSemanticGroups(items) {
      if (!Array.isArray(items) || !items.length) return items;
      const mergePair = (keeper, donor) => {
        const mergedSkuIds = [...new Set([...(keeper.skuIds || []), ...(donor.skuIds || [])])];
        const useSkuDist = mergedSkuIds.length > 0 && keeper.dept === donor.dept;
        const distRes = useSkuDist ? aggregateAisleDistribution(mergedSkuIds, keeper.dept, keeper.label) : null;
        const tag = (arr, d) => (arr || []).map(l => ({ ...l, dept: l.dept ?? d }));
        const uniq = (field, idFn) => [...new Map([...tag(keeper[field], keeper.dept), ...tag(donor[field], donor.dept)].map(l => [idFn(l), l])).values()];
        const mergedLocations = distRes?.locations?.length ? tag(distRes.locations, keeper.dept) : uniq("locations", l => `${l.dept}:${l.floor}:${l.aisle}`);
        const mergedOther = distRes?.otherLocations ? tag(distRes.otherLocations, keeper.dept) : uniq("otherLocations", l => `${l.dept}:${l.floor}:${l.aisle}`);
        const mergedPeriphery = uniq("peripheryLocations", l => `${l.dept}:${l.zone}`);
        const mergedExpo = uniq("expoLocations", l => `${l.dept}:${l.key}`);
        const mergedNavs = mergedSkuIds.length ? mergedSkuIds.map(s => navForSku(s, exact[s])).filter(Boolean) : [];
        return {
          ...keeper,
          count: useSkuDist ? mergedSkuIds.length : ((keeper.count || 0) + (donor.count || 0)),
          located: distRes ? distRes.located : ((keeper.located || 0) + (donor.located || 0)),
          subgroups: [...new Set([...(keeper.subgroups || []), ...(donor.subgroups || [])])].sort((a, b) => a - b),
          locations: mergedLocations,
          otherLocations: mergedOther,
          peripheryLocations: mergedPeriphery,
          expoLocations: mergedExpo,
          skuIds: mergedSkuIds.length ? mergedSkuIds : (keeper.skuIds || undefined),
          navigation: alignNavigationWithLocations(mergedLocations, mergedPeriphery, mergedExpo, mergedNavs.length ? chooseGroupNavigation(mergedNavs) : keeper.navigation),
          sampleProducts: [...(keeper.sampleProducts || []), ...(donor.sampleProducts || [])].slice(0, 3),
          ...(keeper.dept !== donor.dept ? { extraDepts: [...new Set([...(keeper.extraDepts || []), donor.dept])] } : {}),
        };
      };
      const merged = BuyerNaming?.mergeSemanticDuplicates
        ? BuyerNaming.mergeSemanticDuplicates(items, stemRu, mergePair)
        : items;
      // Suppress redundant subgroup_fallback families when a primary family from the same (dept, subgroup) is already present.
      const primaryDeptSubs = new Set();
      for (const it of merged) {
        if (!it || it.serviceIntent || it.brandEntity) continue;
        const rawCat = byId.get(it.categoryId || it.id);
        const pass = it.passport || rawCat?.passport;
        const isFallback = Boolean(
          (pass?.confidence === "low" && Array.isArray(pass?.evidence) && pass.evidence.includes("subgroup_fallback")) ||
          ((rawCat?.kind === "family" || it.kind === "family") && Array.isArray(it.subgroups) && it.subgroups.length === 1 &&
            BuyerNaming?.officialSubgroupLabel &&
            norm(it.label || it.name) === norm(BuyerNaming.officialSubgroupLabel(it.dept, it.subgroups[0])))
        );
        const role = it.role || rawCat?.role || "primary";
        if (!isFallback && role === "primary") {
          for (const sub of (it.subgroups || [])) primaryDeptSubs.add(`${it.dept}:${sub}`);
        }
      }
      const filtered = primaryDeptSubs.size
        ? merged.filter(it => {
            if (!it || it.serviceIntent || it.brandEntity) return true;
            const rawCat = byId.get(it.categoryId || it.id);
            const pass = it.passport || rawCat?.passport;
            const isFallback = Boolean(
              (pass?.confidence === "low" && Array.isArray(pass?.evidence) && pass.evidence.includes("subgroup_fallback")) ||
              ((rawCat?.kind === "family" || it.kind === "family") && Array.isArray(it.subgroups) && it.subgroups.length === 1 &&
                BuyerNaming?.officialSubgroupLabel &&
                norm(it.label || it.name) === norm(BuyerNaming.officialSubgroupLabel(it.dept, it.subgroups[0])))
            );
            if (!isFallback) return true;
            return !(it.subgroups || []).some(sub => primaryDeptSubs.has(`${it.dept}:${sub}`));
          })
        : merged;
      // V9.8.5 (3b): collapse duplicate cards pointing to the exact same (dept, single subgroup, single primary location/podium)
      // when their labels/aliases semantically overlap (e.g. "Шар", "Декоративные шары", "Ёлочные украшения" all on 9-PM in d9:980).
      const singlePrimaryAddr = (it) => {
        const locs = it.locations || [];
        const expos = (it.expoLocations || []).filter(e => !locs.some(l => l.aisle === e.aisle && l.floor === e.floor));
        const peris = it.peripheryLocations || [];
        if (locs.length === 1 && !expos.length && !peris.length) return `K:${locs[0].floor}:${locs[0].aisle}`;
        if (expos.length === 1 && !locs.length && !peris.length) return `E:${expos[0].key}`;
        if (peris.length === 1 && !locs.length && !expos.length) return `P:${peris[0].zone}`;
        return "";
      };
      const itemTermsSet = (it) => {
        const rawCat = byId.get(it.categoryId || it.id);
        const s = new Set();
        const addWords = (txt) => {
          for (const w of norm(txt).split(/\s+/)) {
            if (w.length >= 3 && !["для", "под", "при", "или", "декор", "декоративн"].includes(w)) {
              s.add(stemRu(w));
            }
          }
        };
        addWords(it.label || it.name || "");
        for (const a of (rawCat?.aliases || it.aliases || [])) addWords(a);
        return s;
      };
      const collapsed = [];
      const usedC = new Set();
      for (let i = 0; i < filtered.length; i++) {
        if (usedC.has(i)) continue;
        let cur = filtered[i];
        if (!cur || cur.serviceIntent || cur.brandEntity || cur.kind === "direction_group" ||
            !Array.isArray(cur.subgroups) || cur.subgroups.length !== 1) {
          collapsed.push(cur);
          continue;
        }
        const curAddr = singlePrimaryAddr(cur);
        if (!curAddr) { collapsed.push(cur); continue; }
        let curTerms = itemTermsSet(cur);
        for (let j = i + 1; j < filtered.length; j++) {
          if (usedC.has(j)) continue;
          const other = filtered[j];
          if (!other || other.serviceIntent || other.brandEntity || other.kind === "direction_group" ||
              other.dept !== cur.dept || !Array.isArray(other.subgroups) || other.subgroups.length !== 1 ||
              other.subgroups[0] !== cur.subgroups[0]) continue;
          if (singlePrimaryAddr(other) !== curAddr) continue;
          const curCat = byId.get(cur.categoryId || cur.id);
          const otherCat = byId.get(other.categoryId || other.id);
          const curLbl = norm(cur.label || cur.name || "");
          const otherLbl = norm(other.label || other.name || "");
          const curAliasSet = new Set((curCat?.aliases || cur.aliases || []).map(a => norm(a)));
          const otherAliasSet = new Set((otherCat?.aliases || other.aliases || []).map(a => norm(a)));
          const directAliasOverlap = curAliasSet.has(otherLbl) || otherAliasSet.has(curLbl);
          let stemOverlap = false;
          if (curAddr.startsWith("E:") || /:PM$/i.test(curAddr)) {
            const otherTerms = itemTermsSet(other);
            for (const t of otherTerms) { if (curTerms.has(t)) { stemOverlap = true; break; } }
          }
          if (!directAliasOverlap && !stemOverlap) continue;
          const otherTerms = itemTermsSet(other);
          const curScore = (curCat?.passport?.evidence?.includes("title_rule") ? 100000 : 0) + (cur.count || 0);
          const otherScore = (otherCat?.passport?.evidence?.includes("title_rule") ? 100000 : 0) + (other.count || 0);
          const [keeper, donor] = curScore >= otherScore ? [cur, other] : [other, cur];
          cur = mergePair(keeper, donor);
          for (const t of otherTerms) curTerms.add(t);
          usedC.add(j);
        }
        collapsed.push(cur);
      }
      return BuyerNaming?.disambiguateDirections
        ? BuyerNaming.disambiguateDirections(collapsed)
        : collapsed;
    }

    function specificDirections(parsed, directCats) {
      const words = parsed.semanticTokens;
      if (words.length < 2 || parsed.constraints.length) return null;
      const subject = subjectOf(parsed.searchText, words);
      if (!subject) return null;
      const purpose = relation.test(parsed.searchText);
      const terms = [...new Set(words.map(word =>
        purpose && word === "свет" && processTerm(word) !== subject ? processTerm("света") : processTerm(word)
      ).filter(Boolean))];
      if (terms.length < 2) return null;
      const covers = (text, derived = false) => {
        const registered = stemPhrase(text);
        return terms.every(term => registered.includes(term) || (derived && term !== subject && term.length >= 3 &&
          ["н", "ев", "ов"].some(suffix => registered.includes(term + suffix))));
      };
      const subjectWord = words.find(word => processTerm(word) === subject);
      const candidates = familiesForSubject(subjectWord, subject);
      const intent = stemPhrase(parsed.searchText).join(" ");
      if (intent === stemPhrase("кнопка смыва").join(" ")) {
        const d7Btns = enrichedCats.filter(c => c.dept === 7 && c.kind === "family" && (c.count || 0) > 0 &&
          (c.subgroups || []).includes(715) && /^(?:кнопк|клавиш)/i.test(c.label));
        const d8Btns = enrichedCats.filter(c => c.dept === 8 && c.kind === "family" && (c.count || 0) > 0 &&
          (c.subgroups || []).includes(825) && /^кнопк/i.test(c.label));
        let btnItems = [...d7Btns.map(stripItem), ...d8Btns.map(stripItem)];
        if (!d8Btns.length) {
          const d8Skus = Object.keys(exact).filter(id => exact[id][1] === 8 && skuSubgroups[id] === 825 && /^кнопк/i.test(exact[id][0]));
          if (d8Skus.length) {
            const g8 = dynamicGroupFromSkus(d8Skus, parsed.raw, 2, null, new Set(), "Кнопка для бачка");
            btnItems = [...btnItems, ...g8.map(stripItem)];
          }
        }
        if (btnItems.length) return dedupItems(btnItems);
      }
      const isUnderSinkFilter = /(?:под\s+мойк|под\s+раковин|питьев)/.test(parsed.searchText) && /фильтр/.test(parsed.searchText);
      const hatch = purpose && intent === stemPhrase("люк под плитку").join(" ");
      const curtain = purpose && intent === stemPhrase("карниз для штор").join(" ");
      const wrench = !purpose && intent === stemPhrase("гаечный ключ").join(" ");
      const preferred = hatch || curtain || wrench ? enrichedCats.filter(c => c.kind === "family" && (c.count || 0) > 0 && (
        hatch && (c.dept === 6 && /^люк под плитку$/i.test(c.label) ||
          c.dept === 1 && /^люк ревизионный строительный$/i.test(c.label)) ||
        curtain && c.dept === 12 && /^карниз для штор$/i.test(c.label) ||
        wrench && c.dept === 4 && /^(?:гаечный ключ|ключ \(ручной инструмент\))$/i.test(c.label)
      )) : [];
      if (purpose && intent === stemPhrase("лопатка для перфоратора").join(" ")) {
        const chisel = /(?:^|\s)зубил[оа]\s/i;
        const sds = /(?:^|\s)sds/i;
        const flat = /лопаточ|плоск|\b40\s*[xх]|(?:^|\s)шир\./i;
        const ids = skuMs.search("зубило", { prefix: false }).map(({ id }) => id)
          .filter(id => exact[id][1] === 4 && [exact[id][0], exact[id][3]].some(title =>
            title && chisel.test(title) && sds.test(title) && flat.test(title) &&
            !/бучард|канал|канав|(?:^|\s)пик\./i.test(title)));
        const scopes = familiesForSubject("зубило", processTerm("зубило"));
        return dynamicGroupFromSkus(ids, parsed.raw, Infinity, null, scopes)
          .map(item => stripItem({ ...item, label: "Зубило лопаточное SDS" }));
      }
      for (const c of enrichedCats) {
        if (purposeAliases.has(c.label) && subjectOf(c.label) === subject) candidates.add(c.id);
      }
      const sheetMaterial = !purpose && terms.length === 2 && subject === processTerm("лист");
      const material = sheetMaterial && words.find(word => processTerm(word) !== subject);
      const sheetFamilies = new Set(material ? [...familiesForSubject(material, processTerm(material))].filter(id => {
        const c = byId.get(id);
        return c.subgroups.some(sub => subgroupByDeptCode.get(`${c.dept}:${sub}`)?.aliases
          ?.some(alias => alias.startsWith("листов")));
      }) : []);
      const narrow = new Map([...sheetFamilies].map(id => [id, byId.get(id)]));
      for (const { c, source, isFull } of directCats) {
        if (c.kind === "subgroup") continue;
        if (isUnderSinkFilter && c.dept === 4 && /высокого\s+давления/i.test(c.label)) continue;
        if (isFull && (source === "cat_exact" || source === "cat_stem") && !isComplement(c.label, subject)) narrow.set(c.id, c);
        else if (subjectOf(c.label) === subject) candidates.add(c.id);
      }
      for (const id of candidates) {
        const c = byId.get(id);
        const labels = [c.label, ...(c.aliases || []), purposeAliases.get(c.label) || ""];
        if (labels.some(label => covers(label, true))) narrow.set(c.id, c);
      }
      if (preferred.length) {
        const ordered = preferred.sort((a, b) => hatch ? b.dept - a.dept : 0);
        if (hatch) return ordered.map(stripItem);
        // Keep relevant alternatives below the evidence-backed primary product.
        const visible = new Set(ordered.map(c => c.id));
        return dedupItems([...ordered, ...directCats.filter(({ c, isFull }) => c.kind !== "subgroup" &&
          !visible.has(c.id) && (isFull && (!wrench || subjectOf(c.label) === subject) ||
            curtain && c.dept === 7 && /^карниз.*ванн/i.test(c.label))).map(({ c }) => c)].map(stripItem));
      }
      const scopes = new Set(narrow.keys());
      const hits = skuMs.search(words.join(" "), { prefix: false, fuzzy: false, combineWith: "AND" });
      const literal = hits.filter(row => {
        if (isUnderSinkFilter && exact[row.id]?.[1] === 4) return false;
        const title = cleanTitleForIndex(exact[row.id][0]);
        const head = titleHeads.get(row.id);
        const families = skuFamilyIds(row.id).map(id => byId.get(id)).filter(Boolean);
        if (head === subject && covers(title) && (!relation.test(parsed.searchText) ||
            !families.some(c => terms.includes(subjectOf(c.label)) && subjectOf(c.label) !== subject))) return true;
        if (words.length !== 2 || !terms.includes(head) || relation.test(parsed.searchText)) return false;
        // ERP may put material or model before the item form (the buyer can reverse them).
        const start = tokens(title.split(relation, 1)[0]).slice(0, 2).map(processTerm);
        return start.includes(subject) && families.some(c => subjectOf(c.label) === head);
      });
      const literalIds = new Set(literal.map(({ id }) => id));
      const scoreMap = new Map(literal.map(({ id, score }) => [id, score]));
      for (const c of narrow.values()) {
        const ids = familySkus.get(c.id) || [];
        if (!ids.length) continue;
        for (const sku of ids) literalIds.add(sku);
      }
      for (const { id } of literal) {
        for (const family of skuFamilyIds(id)) {
          const c = byId.get(family);
          if (c && (covers(c.label, true) || subjectOf(c.label) === titleHeads.get(id))) scopes.add(family);
        }
      }
      if (trace) trace({ stage: "specific_evidence", accepted: [...literalIds], scopes: [...scopes],
        excluded: hits.filter(row => !literalIds.has(row.id)).map(row => ({ sku: row.id, reason: "title_terms_or_role_unconfirmed" })) });
      if (!literalIds.size) {
        const target = parsed.searchText.match(/\s(?:для|к)\s+(.+)$/i)?.[1];
        const targetHead = target && tokens(target).some(word => !isDescriptor(word) && !word.endsWith("ней")) &&
          subjectOf(target);
        const onlyCompatibilityTargets = targetHead && hits.length && hits.every(row =>
          titleHeads.get(row.id) === targetHead || skuFamilyIds(row.id)
            .some(id => subjectOf(byId.get(id)?.label || "") === targetHead));
        return onlyCompatibilityTargets && !directCats.some(({ isFull }) => isFull) ? [] : null;
      }
      const groups = dynamicGroupFromSkus([...literalIds], parsed.raw, Infinity, scoreMap, scopes);
      const confirmed = groups.filter(group => scopes.has(group.categoryId));
      const covered = new Set(confirmed.flatMap(group => group.subgroups.map(sub => `${group.dept}:${sub}`)));
      const exactFamily = [...narrow.values()].some(c => stemKey(c.label) === stemKey(words.join(" ")));
      const synonyms = exactFamily ? [] : directCats.filter(({ source, c, isFull }) =>
        source === "dict_exact" && isFull && !isComplement(c.label, subject));
      const combined = dedupItems([
        ...confirmed.filter(group => narrow.has(group.categoryId)),
        ...confirmed.filter(group => !narrow.has(group.categoryId)), ...synonyms.map(({ c }) => c),
        ...groups.filter(group => !group.subgroups.some(sub => covered.has(`${group.dept}:${sub}`)))
          .map(group => labelTitleMatch(group, subject)),
      ].map(stripItem));
      if (trace) trace({ stage: "specific_order", beforeLimit: combined.map(item => item.id) });
      return combined;
    }

    function retrieveCategoryHeadOr(semTokens, allowFuzzy = false) {
      const meaningful = semTokens.filter(t => t.length >= 3 && !GENERIC_HEAD_STOP.has(t));
      if (!meaningful.length) return [];
      const scored = new Map();
      const upsert = (id, rel, isFull, source) => {
        const c = byId.get(id);
        if (!c || (c.count || 0) <= 0) return;
        const prev = scored.get(id);
        if (!prev || rel > prev.rel) scored.set(id, { c, rel, isFull, source });
      };
      // Check exact / stemmed / dict hits on individual non-generic nouns
      const head = leadingProductToken(meaningful);
      for (const id of catExactName.get(head) || []) upsert(id, 10.5, true, "cat_head_exact");
      const entry = dictExact.get(head);
      if (entry) entry.ids.forEach((id, i) => upsert(id, 10.2 - i * 0.1, true, "dict_head_exact"));
      const stem = stemKey(head);
      if (stem.length >= 3) {
        for (const id of catStemName.get(stem) || []) upsert(id, 9.8, true, "cat_head_stem");
        for (const id of dictStem.get(stem) || []) upsert(id, 9.4, true, "dict_head_stem");
      }
      // Also run MiniSearch category OR on the meaningful tokens
      const qStr = meaningful.join(" ");
      const msHits = categoryMs.search(qStr, {
        prefix: term => term.length >= 4,
        fuzzy: allowFuzzy ? term => fuzzyMaxFor(term) : false,
        combineWith: "OR",
      });
      for (const h of msHits.slice(0, 40)) {
        const c = byId.get(h.id);
        if (!c) continue;
        if (h.queryTerms.length >= 2 && h.queryTerms.includes(processTerm(head))) {
          const rel = Math.min(10.0, 5.2 + Math.log1p(h.score) * 2.0);
          if (rel >= 9.0) upsert(h.id, rel, false, "cat_head_or");
        }
      }
      if (!scored.size) return [];
      const list = [...scored.values()].map(x => ({
        ...x,
        score: scoreCategory(x.c, x.rel, x.isFull, true),
      }));
      list.sort((a, b) => b.score - a.score || (b.c.count || 0) - (a.c.count || 0) || a.c.label.localeCompare(b.c.label, "ru"));
      return list;
    }

    // Staged multi-word natural-language & typo BM25 retrieval over SKU index
    function searchSkusNatural(semTokens, allowFuzzy, minCoverageRatio = 0.5, preferredHead = null) {
      if (!semTokens.length) return [];
      const qToks = semTokens.filter(t => t.length >= 2);
      if (qToks.length < 2) return [];
      const qStr = qToks.join(" ");
      const anchor = preferredHead || processTerm(leadingProductToken(qToks));
      const headWord = qToks.find(word => processTerm(word) === anchor);
      const subjectFamilies = preferredHead && headWord ? familiesForSubject(headWord, preferredHead) : new Set();
      const minTerms = Math.max(2, Math.ceil(qToks.length * minCoverageRatio));
      const scoreFloor = allowFuzzy ? 4.0 : 3.2;
      const rawHits = skuMs.search(qStr, {
        prefix: term => term.length >= 4,
        fuzzy: allowFuzzy ? term => fuzzyMaxFor(term) : false,
        combineWith: "OR",
      });
      const filtered = [];
      for (let i = 0; i < rawHits.length; i++) {
        const r = rawHits[i];
        const supported = r.queryTerms.includes(anchor) || !allowFuzzy || r.queryTerms.length >= 3;
        if (supported && r.queryTerms.length >= minTerms && r.score >= scoreFloor) {
          filtered.push(r);
          if (filtered.length >= 500) break;
        }
      }
      if (!preferredHead) return filtered;
      const headConfirmed = subjectFamilies.size > 0 || categoryMs._index.has(anchor);
      if (headConfirmed) {
        const withHead = filtered.filter(row => row.queryTerms.includes(anchor));
        if (withHead.length) {
          return withHead.map(row => matchesSkuSubject(row.id, preferredHead, subjectFamilies)
            ? { ...row, score: row.score * 1.15 } : row);
        }
        if (subjectFamilies.size > 0) return [];
      }
      return filtered.map(row => matchesSkuSubject(row.id, preferredHead, subjectFamilies)
        ? { ...row, score: row.score * 1.15 } : row);
    }

    // Retrieve direct non-fuzzy category candidates (exact/stem/dictionary/MiniSearch AND).
    function retrieveCategories(qNorm, allowFuzzy = false) {
      const scored = new Map();
      const upsert = (id, rel, isFull, source) => {
        const c = byId.get(id);
        if (!c || (c.count || 0) <= 0) return;
        const prev = scored.get(id);
        if (!prev || rel > prev.rel) {
          scored.set(id, { c, rel, isFull: isFull || prev?.isFull || false, source });
        }
      };

      const qStem = stemKey(qNorm);
      // 1. Exact category label/alias match
      for (const id of catExactName.get(qNorm) || []) upsert(id, 14.0, true, "cat_exact");
      // 2. Exact dictionary match
      const dExact = dictExact.get(qNorm);
      if (dExact) {
        dExact.ids.forEach((id, idx) => upsert(id, 13.0 - idx * 0.12, true, "dict_exact"));
      }
      // 3. Stemmed category match
      if (qStem.length >= 3) {
        for (const id of catStemName.get(qStem) || []) upsert(id, 11.8, true, "cat_stem");
        for (const id of dictStem.get(qStem) || []) upsert(id, 10.8, true, "dict_stem");
      }
      // 4. MiniSearch category index (exact/prefix AND)
      const qToks = tokens(qNorm);
      if (qToks.length) {
        const msHits = categoryMs.search(qNorm, {
          prefix: term => term.length >= 4,
          fuzzy: allowFuzzy ? term => fuzzyMaxFor(term) : false,
          combineWith: "AND",
        });
        for (const h of msHits.slice(0, 60)) {
          const c = byId.get(h.id);
          if (!c) continue;
          // Guard against false matches triggered solely by internal parentLabel/deptName fields
          if (qToks.length === 1 && !allowFuzzy) {
            const matchFields = new Set(Object.values(h.match || {}).flat());
            if (matchFields.size > 0 && [...matchFields].every(f => f === "parentLabel" || f === "deptName")) {
              continue;
            }
          }
          const isFull = norm(c.label) === qNorm || (c.aliases || []).some(a => norm(a) === qNorm);
          const normScore = Math.min(10.5, 4.0 + Math.log1p(h.score) * 2.2);
          upsert(h.id, allowFuzzy ? normScore * 0.72 : normScore, isFull, allowFuzzy ? "cat_fuzzy" : "cat_ms");
        }
      }
      // 5. Prefix matching for single-word queries >= 3 chars (e.g. "плит" -> Плитка + Плита, "зати" -> Затирка + Эпоксидная/Цементная затирка)
      let hasStrongPrefix = false;
      if (!allowFuzzy && !qNorm.includes(" ") && qNorm.length >= 3) {
        // Compute homonym collision terms to block false prefix bleed (e.g. "гвозди" -/-> "Гвоздика", "роза" -/-> "Розетка")
        const qCanonKey = BuyerNaming?.canonicalWordformKey ? BuyerNaming.canonicalWordformKey(qNorm, stemRu) : qNorm;
        const collisionBlockers = [];
        for (const group of BuyerNaming?.STEM_COLLISION_GROUPS || []) {
          const groupKeys = group.map(w => BuyerNaming.canonicalWordformKey(w, stemRu));
          const myIdx = groupKeys.indexOf(qCanonKey);
          if (myIdx >= 0) {
            group.forEach((w, idx) => {
              if (idx !== myIdx) collisionBlockers.push(w.toLowerCase().replace(/ё/g, "е"));
            });
          }
        }
        const hitsCollision = normLabel =>
          collisionBlockers.length > 0 &&
          collisionBlockers.some(bw => normLabel.startsWith(bw) || normLabel.split(/\s+/).some(w => w.startsWith(bw)));
        for (const id of (dictPrefix.get(qNorm) || []).slice(0, 12)) {
          const dc = byId.get(id);
          if (dc && hitsCollision(norm(dc.label))) continue;
          upsert(id, 7.2, false, "dict_prefix");
        }
        for (const e of prefixEntries) {
          if (e.item.kind !== "family" && e.item.kind !== "scoped_family") continue;
          if (hitsCollision(e.norm)) continue;
          const startsPhrase = e.norm.startsWith(qNorm);
          const startsWord = !startsPhrase && e.words.some(w => w.startsWith(qNorm));
          if (startsPhrase) {
            const volBoost = Math.min(2.2, 0.35 * Math.log1p(e.item.located || e.item.count || 0));
            upsert(e.item.id, 11.2 + volBoost, false, "cat_prefix");
            if ((e.item.count || 0) >= 15) hasStrongPrefix = true;
          } else if (startsWord) {
            // If the prefix matches the primary subject noun after a leading adjective
            // (e.g. "Электрические розетки" for "розетка" or "розет"), score it alongside
            // phrase-start matches so core assortment beats tiny decorative groups.
            const firstTok = e.words[0] || "";
            const secondTok = e.words[1] || "";
            const isAdjHeadMatch = firstTok && secondTok && secondTok.startsWith(qNorm) &&
              Boolean(BuyerNaming?.isBareAdjective?.(firstTok)) &&
              (e.item.role !== "accessory" && e.item.role !== "consumable" && e.item.role !== "spare_part");
            if (isAdjHeadMatch) {
              const volBoost = Math.min(2.2, 0.35 * Math.log1p(e.item.located || e.item.count || 0));
              upsert(e.item.id, 11.2 + volBoost, false, "cat_prefix");
              if ((e.item.count || 0) >= 15) hasStrongPrefix = true;
            } else {
              upsert(e.item.id, 8.6, false, "cat_word_prefix");
            }
          }
        }
      }

      if (!scored.size) return [];

      // Distinct "-ка" noun root guard: prevent "плитка" from matching "плита" / "строительные плиты" / "варочная панель"
      const isTileKaQuery = /^плитк[аиуе]?$/.test(qNorm);
      if (isTileKaQuery) {
        for (const [id, entry] of [...scored.entries()]) {
          const lbl = norm(entry.c.label);
          if (/^плита\b|^плиты\b|строительн\S*\s+плит|варочн|теплоизоляц|потолки\s+и\s+перегородки|^хдф$|^мдф$|^дсп$|^двп$/.test(lbl)) {
            scored.delete(id);
          }
        }
      }

      // Suppress identically named parent subgroup when concrete family already matched cleanly
      let maxPrimaryCount = 0;
      if (!allowFuzzy && !qNorm.includes(" ")) {
        for (const x of scored.values()) {
          const isAcc = x.c.role === "accessory" || x.c.role === "consumable" || x.c.role === "spare_part";
          if (x.c.kind !== "subgroup" && !isAcc && !isComplement(x.c.label, qStem) && subjectOf(x.c.label) === qStem) {
            if ((x.c.count || 0) > maxPrimaryCount) maxPrimaryCount = x.c.count || 0;
          }
        }
      }
      const list = [...scored.values()].map(x => {
        let effRel = x.rel;
        let effIsFull = x.isFull;
        // Monotonic prefix guard: penalize stem-only homonyms (e.g. "розе"->"Роза", "смеси"->"Смесь")
        // when strong literal-prefix product families exist.
        if (hasStrongPrefix && !qNorm.includes(" ") && (x.source === "cat_stem" || x.source === "dict_stem" || x.source === "cat_ms")) {
          const lblNorm = norm(x.c.label);
          const lblStarts = lblNorm.startsWith(qNorm) || lblNorm.split(" ").some(w => w.startsWith(qNorm));
          if (!lblStarts && (x.c.count || 0) < 25) effRel -= 4.2;
        }
        // Broad single-word ranking: core primary categories (>=15 SKU) beat tiny 1-5 SKU niche cards.
        if (!allowFuzzy && !qNorm.includes(" ") && maxPrimaryCount >= 15) {
          const isAcc = x.c.role === "accessory" || x.c.role === "consumable" || x.c.role === "spare_part";
          const isOwnSubject = !isComplement(x.c.label, qStem) && subjectOf(x.c.label) === qStem;
          const cnt = x.c.count || 0;
          if (x.c.kind !== "subgroup" && !isAcc && isOwnSubject && cnt >= 15) {
            effRel = Math.max(effRel, 12.2 + Math.min(2.0, 0.35 * Math.log1p(cnt)));
          } else if (x.c.kind === "family" && cnt <= 5 && cnt * 5 <= maxPrimaryCount) {
            effRel = Math.min(effRel, 11.0);
            effIsFull = false;
          }
        }
        return {
          ...x,
          score: scoreCategory(x.c, effRel, effIsFull, true, qNorm),
        };
      });
      const famNames = new Set(
        list.filter(x => x.c.kind !== "subgroup").map(x => `${x.c.dept}|${norm(x.c.label)}`)
      );
      const famSubKeys = new Map();
      for (const x of list) {
        if (x.c.kind === "subgroup") continue;
        const hStem = BuyerNaming?.canonicalWordformKey
          ? BuyerNaming.canonicalWordformKey(x.c.label.split(/\s+/)[0] || "", stemRu)
          : norm(x.c.label).split(/\s+/)[0];
        for (const sg of x.c.subgroups || []) {
          famSubKeys.set(`${x.c.dept}:${sg}:${hStem}`, true);
        }
      }
      const filtered = list.filter(x => {
        if (x.c.kind !== "subgroup") return true;
        if (famNames.has(`${x.c.dept}|${norm(x.c.label)}`)) return false;
        const qWords = tokens(qNorm).filter(w => w.length >= 4 && !GENERIC_HEAD_STOP.has(w));
        const subStems = new Set(stemPhrase(x.c.label));
        if (qWords.some(qw => {
          const qs = processTerm(qw);
          return qs && subStems.has(qs) && !list.some(o => o.c.kind !== "subgroup" && o.c.dept === x.c.dept &&
            (o.c.subgroups || []).some(sg => (x.c.subgroups || []).includes(sg)) &&
            stemPhrase(o.c.label).includes(qs));
        })) return true;
        const sgHead = BuyerNaming?.canonicalWordformKey
          ? BuyerNaming.canonicalWordformKey(x.c.label.split(/\s+/)[0] || "", stemRu)
          : norm(x.c.label).split(/\s+/)[0];
        if ((x.c.subgroups || []).every(sg => famSubKeys.has(`${x.c.dept}:${sg}:${sgHead}`))) return false;
        return true;
      });
      filtered.sort((a, b) => b.score - a.score || (b.c.count || 0) - (a.c.count || 0) || a.c.label.localeCompare(b.c.label, "ru"));
      return filtered;
    }

    // Diversify top-6 across competing departments when a broad/single-word query spans multiple departments.
    function diversify(ranked, qNorm, limit) {
      if (ranked.length < 2 || limit < 2) return { items: ranked, ambiguous: false };
      const topScore = ranked[0].score;
      const nearBand = ranked.filter(x => x.score >= topScore - 2.8);
      const nearDepts = new Set(nearBand.map(x => x.c.dept));
      const isDictAmbig = dictExact.get(qNorm)?.kind === "ambiguous" || dictExact.get(qNorm)?.kind === "broad";
      const ambiguous = nearDepts.size >= 2 || isDictAmbig;

      const concepts = new Set(nearBand.filter(item => item.c.kind === "family" && item.isFull)
        .map(item => norm(item.c.label)));
      if (!ambiguous || tokens(qNorm).length > 2) {
        return { items: ranked, ambiguous: tokens(qNorm).length === 1 && concepts.size >= 2 };
      }

      const head = [];
      const seenDept = new Set();
      const maxAssort = Math.max(...nearBand.map(x => x.c.count || 0), 1);
      // First pass: up to 1 strongest item per competing department within nearBand,
      // preventing tiny niche groups (count < 5) from jumping ahead of core assortment (count >= 15).
      for (const x of nearBand) {
        const isTinyNiche = maxAssort >= 15 && (x.c.count || 0) > 0 && (x.c.count || 0) < 5;
        if (isTinyNiche) continue;
        if (!seenDept.has(x.c.dept) && head.length < Math.min(6, limit)) {
          head.push(x);
          seenDept.add(x.c.dept);
        }
      }
      // Second pass: fill remaining slots up to limit in score order
      for (const x of ranked) {
        if (head.length >= limit) break;
        if (!head.includes(x)) head.push(x);
      }
      return {
        items: head.concat(ranked.filter(x => !head.includes(x))),
        ambiguous: seenDept.size >= 2 || isDictAmbig,
      };
    }

    // Find competing distance-1 dictionary/category typo candidates (do NOT silently guess between tied meanings!)
    function findTypoCandidates(word) {
      if (!word || word.includes(" ") || word.length < 4 || /\d/.test(word)) return [];
      const hits = [];
      const seenTerms = new Set();
      for (let len = word.length - 1; len <= word.length + 1; len++) {
        for (const t of dictByLen.get(len) || []) {
          if (seenTerms.has(t)) continue;
          const d = dist(word, t);
          if (d === 1 && isPlausibleTypo(word, t)) {
            seenTerms.add(t);
            hits.push({ term: t, ids: [...new Set([...(dictExact.get(t)?.ids || []),
              ...(catExactName.get(t) || []), ...(catStemName.get(stemKey(t)) || []),
              ...(catWordToIds.get(t) || [])])], dist: d, src: "dict" });
          }
        }
        for (const t of catWordByLen.get(len) || []) {
          if (seenTerms.has(t)) continue;
          const d = dist(word, t);
          if (d === 1 && isPlausibleTypo(word, t)) {
            seenTerms.add(t);
            hits.push({ term: t, ids: [...new Set([...(catStemName.get(stemKey(t)) || []),
              ...(catWordToIds.get(t) || [])])], dist: d, src: "cat" });
          }
        }
      }
      return hits;
    }

    function dedupItems(items) {
      const seen = new Map();
      const out = [];
      const bowKey = (rawLabel) => {
        const toks = norm(rawLabel).split(/\s+/).filter(w => w.length >= 3 && !["для", "под", "при", "или"].includes(w));
        if (toks.length < 2) return "";
        const stems = toks.map(w => stemRu(w));
        return [...new Set(stems)].sort().join("|");
      };
      for (const item of items) {
        const rawLabel = item.label || item.name || "";
        const wfKey = !item.serviceIntent && BuyerNaming?.canonicalWordformKey
          ? BuyerNaming.canonicalWordformKey(rawLabel, stemRu)
          : norm(rawLabel);
        const key = item.serviceIntent
          ? `svc:${item.id}`
          : `${item.dept}|${wfKey}`;
        const bKey = !item.serviceIntent ? `${item.dept}|bow:${bowKey(rawLabel)}` : "";
        const matchKey = seen.has(key) ? key : (bKey && !bKey.endsWith("|bow:") && seen.has(bKey) ? bKey : null);
        if (matchKey !== null) {
          const prevIdx = seen.get(matchKey);
          const prev = out[prevIdx];
          const prevIsFam = prev && prev.kind !== "subgroup" && byId.get(prev.categoryId)?.kind !== "subgroup";
          const curIsFam = item.kind !== "subgroup" && byId.get(item.categoryId)?.kind !== "subgroup";
          if ((!prevIsFam && curIsFam) || (prevIsFam === curIsFam && (item.count || 0) > (prev.count || 0))) {
            out[prevIdx] = item;
          }
          continue;
        }
        const idx = out.length;
        seen.set(key, idx);
        if (bKey && !bKey.endsWith("|bow:")) seen.set(bKey, idx);
        out.push(item);
      }
      return out;
    }

    function stripItem(c) {
      if (c.serviceIntent) return c;
      const { id, categoryId, name, label, dept, department, parents, subgroups, locations, otherLocations, expoLocations, peripheryLocations, navigation, kind, count, located, inStockCount, inStockShare, sampleProducts, skuIds, matchedQuery, role, demandTier, warehouseOnly, lowVolume, conceptId } = c;
      return {
        id, categoryId, name, label, dept, department, parents, subgroups, locations, otherLocations, expoLocations, peripheryLocations, navigation, kind, count, located, inStockCount, inStockShare, sampleProducts, skuIds, matchedQuery,
        ...(role ? { role } : {}),
        ...(demandTier ? { demandTier } : {}),
        ...(warehouseOnly ? { warehouseOnly: true } : {}),
        ...(lowVolume ? { lowVolume: true } : {}),
        ...(conceptId ? { conceptId } : {}),
      };
    }

    function labelTitleMatch(item, subject) {
      if (byId.get(item.categoryId)?.kind !== "subgroup" || subjectOf(item.label) === subject ||
          !item.sampleProducts?.length) return item;
      // Never replace a specific multi-word passport label with a bare ambiguous single-word prefix.
      if (String(item.label || "").trim().includes(" ") && !BuyerNaming?.isForbiddenStub?.(item.label)) {
        const curLow = String(item.label || "").toLowerCase();
        if (curLow.includes("аккумулят") || curLow.includes("фонар") || curLow.includes("зеркал")) return item;
      }
      const starts = item.sampleProducts.map(product => norm(product.name).split(" ").slice(0, 3));
      const prefix = [];
      for (const [index, word] of starts[0].entries()) {
        if (!/^[а-я]+$/.test(word) || !starts.every(words => words[index] === word)) break;
        if (index === 2 && !QueryParser.STOP_WORDS.has(prefix[1])) break;
        // Skip truncated ERP abbreviations/modifiers (e.g. "мед.", "удал", "двухстор", "телескоп")
        if (index >= 1 && !QueryParser.STOP_WORDS.has(word)) {
          if (word.length < 4) break;
          const abbrRe = new RegExp(`(?:^|[^а-яa-z0-9])${word}\\.`, "i");
          if (item.sampleProducts.some(product => abbrRe.test(String(product.name || "")))) break;
          if (BuyerNaming?.isCleanModifierWord && !BuyerNaming.isCleanModifierWord(word, erpAbbrev)) break;
        }
        prefix.push(word);
      }
      if (prefix.length < 2 || processTerm(prefix[0]) !== subject || QueryParser.STOP_WORDS.has(prefix.at(-1))) return item;
      const label = prefix.join(" ");
      const candidate = label[0].toUpperCase() + label.slice(1);
      if (BuyerNaming?.isForbiddenStub?.(candidate)) return item;
      return { ...item, label: candidate };
    }

    function groupDirections(items) {
      const groups = new Map();
      const addressKeys = item => [
        ...(item.locations || []).concat(item.otherLocations || []).map(loc => `K:${loc.floor}:${loc.aisle}`),
        ...(item.peripheryLocations || []).map(loc => `P:${loc.zone}`),
        ...(item.expoLocations || []).map(loc => loc.key),
      ];
      for (const item of items) {
        const lineage = (item.categoryId || item.id).split(":").at(-1);
        if (items.some(other => other !== item && other.kind === "family" && other.id === lineage &&
            norm(other.label) === norm(item.label) && addressKeys(item).every(key => addressKeys(other).includes(key)))) continue;
        const addresses = [...(item.locations || []), ...(item.otherLocations || [])];
        const floors = new Set(addresses.map(loc => loc.floor));
        const regular = addresses.filter(loc => Number.isInteger(loc.aisle));
        const zones = new Set(regular.map(loc => {
          const key = `${loc.floor}:${item.dept}:${loc.aisle}`;
          return directionZones[key] || directionZones[`${loc.floor}:${item.dept}`] || key;
        }));
        const peripheral = item.peripheryLocations || [];
        const floor = [...floors][0];
        const zone = zones.size === 1 ? [...zones][0] : !zones.size && addresses.every(loc => loc.aisle === "C")
          ? directionZones[`${floor}:${item.dept}`] : null;
        const key = floors.size === 1 && floor && zone ? `${item.dept}:${floor}:${zone}`
          : !addresses.length && peripheral.length === 1 && !item.expoLocations?.length
            ? `${item.dept}:P:${peripheral[0].zone}` : item.id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      return [...groups].flatMap(([key, children]) => {
        if (children.length === 1) return children;
        // Preserve distinct specific multi-word equipment/purpose directions flat instead of
        // hiding them behind an opaque department-name wrapper (e.g. vacuum vs compressor filters,
        // sealant purposes, or bolts + anchor-bolts + eyebolts).
        const allSpecific = children.length <= 6 && children.every(item =>
          item.kind !== "subgroup" && String(item.label || "").trim().split(/\s+/).length >= 2
        );
        const allConcreteSameHead = children.every(item => item.kind !== "subgroup") && (() => {
          const heads = children.map(item => {
            const parts = norm(item.label || "").split(/[\s-]+/).filter(Boolean);
            return parts.map(processTerm).filter(Boolean);
          });
          return heads.every((h, idx) => idx === 0 || h.some(st => heads[0].includes(st)));
        })();
        if (allSpecific || allConcreteSameHead) return children;
        const first = children[0];
        const unique = (field, identify) => [...new Map(children.flatMap(item =>
          (item[field] || []).map(loc => [identify(loc), loc]))).values()];
        // Only recompute aisle distribution from SKUs when EVERY child carries its full skuIds list.
        // Otherwise preserve the union of precomputed child locations (never drop confirmed aisles like 33/35!).
        const allHaveSkus = children.every(item => Array.isArray(item.skuIds) && item.skuIds.length > 0);
        const skuPool = allHaveSkus ? [...new Set(children.flatMap(item => item.skuIds))] : [];
        const aisleDist = allHaveSkus ? aggregateAisleDistribution(skuPool, first.dept) : null;
        const locations = aisleDist?.locations?.length
          ? aisleDist.locations
          : unique("locations", loc => `${loc.floor}:${loc.aisle}`);
        const otherLocations = aisleDist?.otherLocations
          ? aisleDist.otherLocations
          : unique("otherLocations", loc => `${loc.floor}:${loc.aisle}`)
              .filter(loc => !locations.some(main => main.floor === loc.floor && main.aisle === loc.aisle));
        const totalCount = skuPool.length || children.reduce((sum, c) => sum + (c.count || 0), 0);
        const totalLocated = aisleDist ? aisleDist.located : children.reduce((sum, c) => sum + (c.located || 0), 0);
        const deptTitle = departments[first.dept] || first.department || "";
        const dominant = children.find(ch => ch.kind !== "subgroup" && !isGenericLabel(ch.label))
          || children.find(ch => ch.kind !== "subgroup")
          || children[0];
        const headingLabel = (dominant && dominant.kind !== "subgroup" && dominant.label)
          ? dominant.label
          : (deptTitle || first.label);
        return [{
          id: `direction:${key}`,
          kind: "direction_group",
          dept: first.dept,
          department: deptTitle,
          label: headingLabel,
          count: totalCount,
          located: totalLocated,
          subgroups: [...new Set(children.flatMap(item => item.subgroups || []))],
          locations,
          otherLocations,
          expoLocations: unique("expoLocations", loc => loc.key),
          peripheryLocations: unique("peripheryLocations", loc => loc.zone),
          directionOptions: children,
        }];
      });
    }

    function listSubgroups(dept = null) {
      return enrichedCats
        .filter(c => c.kind === "subgroup" && (c.count || 0) > 0 && (dept === null || c.dept === dept))
        .sort((a, b) =>
          Number(isAccessoryCategory(a)) - Number(isAccessoryCategory(b)) ||
          Number(hasAnyAddr(b)) - Number(hasAnyAddr(a)) ||
          (b.inStockCount || 0) - (a.inStockCount || 0) ||
          (b.count || 0) - (a.count || 0)
        );
    }

    // Stems of every known catalog/dictionary word: a query with a known stem is a word form, not a typo.
    let knownStems = null;
    function knownStem(stem) {
      if (!knownStems) {
        knownStems = new Set();
        for (const map of [dictByLen, catWordByLen]) for (const words of map.values()) for (const w of words) knownStems.add(processTerm(w));
      }
      return knownStems.has(stem);
    }

    function typoResult(qNorm, svcMatch, limit) {
      // Typo recovery: check competing dist-1 dictionary/category candidates FIRST
      const typoQuery = !qNorm.includes(" ") ? qNorm : null;
      if (typoQuery) {
        const typoHits = findTypoCandidates(typoQuery);
        if (typoHits.length) {
          const uniqueTargets = new Map();
          for (const h of typoHits) {
            for (const id of h.ids) {
              if (!uniqueTargets.has(id) && byId.has(id)) uniqueTargets.set(id, { id, term: h.term });
            }
          }
          const targetDepts = new Set([...uniqueTargets.keys()].map(id => byId.get(id).dept));
          const ranked = [...uniqueTargets.values()].map(({ id, term }) => {
            const c = byId.get(id);
            const termSubj = processTerm(term);
            const ownSubject = subjectOf(c.label) === termSubj;
            const comp = isComplement(c.label, termSubj);
            const score = scoreCategory(c, ownSubject && !comp ? 10 : comp ? 2 : 5, false, ownSubject && !comp);
            return { c, score, ownSubject, comp };
          }).sort((a, b) => b.score - a.score);
          const hasPrimary = ranked.some(r => r.ownSubject && !r.comp);
          const filteredRanked = hasPrimary
            ? ranked.filter(r => !r.comp && (r.ownSubject || !/\sдля\s/i.test(r.c.label)))
            : ranked;
          const items = dedupItems(diversify(filteredRanked, qNorm, limit).items.map(({ c }) => c)).map(stripItem);
          if (items.length) {
            const multiTerms = [...new Set(typoHits.map(h => h.term))];
            const isAmbiguousTypo = multiTerms.length >= 2 && targetDepts.size >= 2;
            // Whenever a store service alias AND a catalog term are equidistant (edit distance 1),
            // e.g. "каса" <-> service "касса" and product "каска", NEVER silently guess — show BOTH!
            if (svcMatch.fuzzy.length > 0) {
              const svcNames = [...new Set(svcMatch.fuzzy.map(s => s.name))];
              const mixed = dedupItems([
                ...svcMatch.fuzzy.slice(0, 2).map(s => ({ ...s, serviceIntent: true })),
                ...items.slice(0, 4),
              ]);
              return {
                type: "suggestions",
                total: mixed.length,
                items: mixed.slice(0, limit),
                ambiguous: true,
                notice: `Уточните запрос — похожие варианты: ${[...svcNames.slice(0, 2), ...multiTerms.slice(0, 2)].map(t => `«${t}»`).join(", ")}`,
                matchTier: "typo_disambiguate",
              };
            }
            return {
              type: "suggestions",
              total: items.length,
              items: items.slice(0, limit),
              corrected: isAmbiguousTypo ? null : multiTerms[0],
              ambiguous: isAmbiguousTypo,
              notice: isAmbiguousTypo
                ? `Уточните запрос — похожие варианты: ${multiTerms.slice(0, 3).map(t => `«${t}»`).join(", ")}`
                : `Показаны результаты для «${multiTerms[0]}»`,
              matchTier: isAmbiguousTypo ? "typo_disambiguate" : "typo_dict",
            };
          }
        }
      }

      return null;
    }

    const confirmedProductPhrases = new Map([
      ["затирку для кафеля", "Затирка для плитки"],
      ["кухонная столешница", "Столешница для кухни"],
      ["кухонные стеновые панели", "Стеновая панель для кухни"],
      ["электрический выключатель", "Выключатель света"],
    ].map(([phrase, label]) => [stemPhrase(phrase).join(" "), productPhrases.get(stemKey(label)) || []]));
    const guardedProductPhrases = [
      [/^(?:линейн\S*\s+светильник\S*|светильник\S*\s+линейн\S*)(?:\s|$)/, "Светильник линейный"],
      [/^(?:душев\S*\s+лейк\S*|лейк\S*\s+для\s+душа)\s+.*лахта(?:\s|$)/, "Душевая лейка", /(?:^|\s)лахта(?:\s|$)/i],
      [/^штор\S*\s+(?:для\s+ванн\S*\s+)?.*телларо(?:\s|$)/, "Штора для ванной", /(?:^|\s)(?:телларо|tellaro)(?:\s|$)/i],
    ].map(([pattern, label, model]) => ({ pattern, ids: new Set(productPhrases.get(stemKey(label)) || []), model }));
    // Apply alternate ERP names to explicit product intents, where subgroup aliases alone are too broad.
    const scopedTitlePhrases = [
      [/^(?:сверло по бетону|сверло бетон)$/, 4, 435, "Сверло по бетону", /^сверл[оа]\s.*(?:п\/бет|по\s+бетон)/i],
      [/^(?:сверло по металлу|сверло металл)$/, 4, 435, "Сверло по металлу", /^сверл[оа]\s.*(?:п\/мет|по\s+металл)/i],
      [/^(?:алмазное сверло|сверло алмазное)$/, 4, 435, "Сверло алмазное", /^сверл[оа]\s.*(?:алм(?:азн|[.\s]|$))|^алмазн\S*\s+сверл[оа]/i],
      [/^фальшпанел[ьи](?: для кухни)?$/, 15, 1520, "Фальшпанели для кухни", /^ф(?:\/пан|альшпанел)/i],
      [/^саморез(?:ы)? (?:knauf tn|кнауф тн)$/, 10, 1020, "Саморезы Knauf TN", /^(?:шсгм|саморез)\S*\s.*\bknauf\s+tn(?:\s|$)/i],
      [/^(?:система )?джокер$/, 10, 1025, "Трубы и крепления системы Джокер",
        /^(?:труба\s+(?:d\s*)?25\s*[xх]|(?:держатель|соединитель|фланец|крепление)\s+.*труб.*(?:^|\D)25\s*мм)/i],
    ];

    const productIntents = (lexData?.productIntents || []).map(([query, dept, subgroup, label, title]) =>
      [new RegExp(`^(?:${query})$`), dept, subgroup, label, new RegExp(title)]);

    function productDirection(parsed, limit, dept, subgroup, label, pattern) {
      const ids = Object.keys(exact).filter(id => exact[id][1] === dept && skuSubgroups[id] === subgroup &&
        [exact[id][0], exact[id][3]].some(title => title && pattern.test(cleanTitleForIndex(title).toLowerCase().replace(/ё/g, "е"))));
      const constraints = parsed.constraints.filter(c => !["ппр", "пнд"].includes(c.key));
      const verified = constraints.length ? filterBrandSkus(ids, [], constraints) : ids;
      const groups = dynamicGroupFromSkus(verified.length ? verified : ids, parsed.raw, limit, null, new Set(), label);
      if (groups.length) {
        const items = groups.map(group => stripItem({ ...group, label }));
        return { type: "suggestions", total: items.length, items, matchTier: "catalog_title_evidence",
          ...(constraints.length && !verified.length ? { notice: "Сверьте параметры товара." } : {}) };
      }
      const category = subgroupByDeptCode.get(`${dept}:${subgroup}`);
      const item = stripItem(category?.count ? category : {
        id: `product-direction:${dept}:${subgroup}`, kind: "subgroup", dept, department: departments[dept],
        label, subgroups: [subgroup], count: 0, located: 0, locations: [],
        navigation: { kind: "none", key: null },
      });
      return { type: "suggestions", total: 1, items: [item].slice(0, limit), matchTier: "catalog_product_direction",
        notice: "Товар в каталоге не подтверждён. Уточните наличие в отделе." };
    }

    function search(rawQuery, limit = 12, retryTranslit = true) {
      const parsed = parseQuery(rawQuery, knownBrands);
      if (!parsed.isSku && !parsed.isOutOfScope) {
        if (/(?:^|\s)комнат\S*\s+матер\S*(?:\s+и\s+ребен\S*)?(?:\s|$)/.test(parsed.intentNorm)) {
          return { type: "suggestions", total: 0, items: [], matchTier: "service_unconfirmed",
            notice: "Место не подтверждено, уточните на инфостойке." };
        }
        if (!parsed.embeddedSkus?.length) {
          const intent = productIntents.find(([query]) => query.test(parsed.intentNorm));
          if (intent) return productDirection(parsed, limit, ...intent.slice(1));
          if (/^лампочк[аиуе](?:\s|$)/.test(parsed.intentNorm)) {
            const result = searchCatalog(parsed, limit, retryTranslit);
            const bulbs = result.items.filter(item => item.dept === 13 && (item.sku
              ? skuSubgroups[item.sku] === 1351 : item.subgroups?.length === 1 && item.subgroups[0] === 1351));
            if (bulbs.length) return { ...result, items: bulbs, total: bulbs.length };
            if (subgroupByDeptCode.get("13:1351")?.count) {
              return productDirection(parsed, limit, 13, 1351, "Лампочки", /./);
            }
            return result;
          }
          const titleScope = scopedTitlePhrases.find(([pattern]) => pattern.test(norm(parsed.raw)));
          if (titleScope) {
            const [, dept, subgroup, label, pattern] = titleScope;
            const ids = Object.keys(exact).filter(id => exact[id][1] === dept && skuSubgroups[id] === subgroup &&
              pattern.test(BuyerNaming.cleanErpTitle(exact[id][0])));
            const groups = dynamicGroupFromSkus(ids, parsed.raw, limit, null, new Set(), label);
            if (groups.length) {
              const items = groups.map(stripItem);
              return { type: "suggestions", total: items.length, items, matchTier: "catalog_title_evidence" };
            }
          }
          const familyIds = !parsed.constraints.length && confirmedProductPhrases.get(stemPhrase(parsed.searchNorm).join(" "));
          if (familyIds?.length) {
            const items = familyIds.map(id => stripItem(byId.get(id)));
            return { type: "suggestions", total: items.length, items: items.slice(0, limit), matchTier: "confirmed_product_phrase" };
          }
          const scope = guardedProductPhrases.find(({ pattern }) => pattern.test(parsed.searchNorm));
          if (scope) {
            if (/вместо\s+плитк/i.test(parsed.raw)) {
              return { type: "suggestions", total: 0, items: [], matchTier: "product_unconfirmed",
                notice: "Точное совпадение не подтверждено. Уточните модель или введите артикул." };
            }
            const result = searchCatalog(parsed, limit, retryTranslit);
            const inFamily = item => scope.ids.has(item.categoryId || item.id) ||
              (item.sku && skuFamilyIds(item.sku).some(id => scope.ids.has(id))) ||
              (item.dept === 13 && /светильник линейный/i.test(item.label || "")) ||
              (item.dept === 7 && /штора для ванной/i.test(item.label || "") && scope.pattern.source.includes("штор"));
            const uncertain = result.matchTier === "catalog_head_or" || result.matchTier === "constrained_relaxed";
            const items = uncertain ? [] : (result.items || []).filter(item => inFamily(item) && (!scope.model ||
              (item.sku ? [item] : item.sampleProducts || []).some(product => scope.model.test(norm(product.name)))));
            if (items.length) return { ...result, items, total: items.length };
            // Direct SKU check for exact guarded model/attribute queries (S069, S129) where catalog group title differs
            const directHits = findSkusWithConstraints(parsed.semanticTokens, parsed.constraints, false, false).matched;
            const scopedSkus = directHits.filter(sku => {
              const title = norm(exact[sku]?.[0] || "");
              const inScopeFam = skuFamilyIds(sku).some(id => scope.ids.has(id) ||
                (byId.get(id)?.dept === 13 && /светильник линейный/i.test(byId.get(id)?.label || "")) ||
                (byId.get(id)?.dept === 7 && /штора для ванной/i.test(byId.get(id)?.label || "") && scope.pattern.source.includes("штор")));
              return inScopeFam && (!scope.model || scope.model.test(title));
            });
            if (scopedSkus.length) {
              const groups = dynamicGroupFromSkus(scopedSkus, parsed.raw, limit);
              if (groups.length) return { type: "suggestions", total: groups.length, matchedSkuCount: scopedSkus.length, items: groups.map(stripItem), matchTier: "guarded_scoped" };
            }
            return { type: "suggestions", total: 0, items: [], matchTier: "product_unconfirmed",
              notice: "Точное совпадение не подтверждено. Уточните модель или введите артикул." };
          }
        }
      }
      return searchCatalog(parsed, limit, retryTranslit);
    }

    function searchCatalog(parsed, limit, retryTranslit) {
      if (trace) {
        const subject = subjectOf(parsed.searchText, parsed.semanticTokens);
        const word = parsed.semanticTokens.find(token => processTerm(token) === subject);
        const families = familiesForSubject(word, subject);
        trace({ stage: "parsed", ...parsed, subject,
          complement: parsed.searchText.split(relation).slice(1), families: [...families] });
        trace({ stage: "title_and", candidates: skuMs.search(parsed.semanticTokens.join(" "), {
          prefix: false, fuzzy: false, combineWith: "AND",
        }).map(row => ({
          sku: row.id, title: exact[row.id][0], head: titleHeads.get(row.id), match: row.match,
          families: skuFamilyIds(row.id), subgroup: skuSubgroups[row.id], score: row.score,
          role: matchesSkuSubject(row.id, subject, families) ? "primary" : "subject_mismatch",
        })) });
      }
      if (!parsed.raw) return { type: "suggestions", total: 0, items: [] };

      // TIER 1: Exact SKU lookup (unchanged contract for all 47,474 SKUs)
      if (parsed.isSku && (parsed.skuCandidate.length >= 5 || Object.prototype.hasOwnProperty.call(exact, parsed.skuCandidate))) {
        if (Object.prototype.hasOwnProperty.call(exact, parsed.skuCandidate)) {
          return { type: "exact", ...makeProduct(parsed.skuCandidate, exact[parsed.skuCandidate]), total: 1 };
        }
        return {
          type: "exact-not-found",
          sku: parsed.skuCandidate,
          total: 0,
          notice: "Товар с таким артикулом не найден в текущем ассортименте магазина",
          detail: "Возможно, товар доступен только онлайн или сейчас отсутствует в ассортименте магазина",
        };
      }

      // TIER 1B: Short numeric typing hint (1-4 digits without exact SKU)
      if (parsed.isSku) {
        return {
          type: "suggestions", total: 0, items: [], matchTier: "typing_hint", typingHint: true,
          notice: "Продолжите ввод артикула или названия товара",
        };
      }

      // TIER 1C: Embedded SKU combined with product name or prefix ("арт 99001234", "Штукатурка 99001234")
      if (parsed.embeddedSkus?.length) {
        const foundSkus = parsed.embeddedSkus.filter(s => Object.prototype.hasOwnProperty.call(exact, s));
        if (foundSkus.length === 1) {
          const sku = foundSkus[0];
          const e = exact[sku];
          const leftover = parsed.allTokens.filter(t =>
            t !== sku && !/^(?:арт|артикул|sku|код|номер|где|подскажите|покажите|найдите|ищу)$/.test(t) && !/^\d+$/.test(t)
          );
          if (!leftover.length) {
            return { type: "exact", ...makeProduct(sku, e), total: 1 };
          }
          const famLabels = skuFamilyIds(sku).map(id => byId.get(id)?.label || "").join(" ");
          const subLabel = subgroupByDeptCode.get(`${e[1]}:${skuSubgroups[sku]}`)?.label || "";
          const deptLabel = departments[e[1]] || "";
          const aliasExtra = entityList.filter(en => en.skuSet.has(sku)).flatMap(en => en.aliases).join(" ");
          const haySet = new Set(stemPhrase(`${cleanTitleForIndex(e[0])} ${famLabels} ${subLabel} ${deptLabel} ${aliasExtra}`));
          const compatible = leftover.some(w => haySet.has(processTerm(w)));
          if (compatible) {
            return { type: "exact", ...makeProduct(sku, e), total: 1 };
          }
          return {
            type: "products", total: 1, items: [makeProduct(sku, e)],
            matchTier: "sku_name_mismatch",
            notice: `Найден артикул ${sku}, но название отличается от запроса. Сверьте товар перед выбором.`,
          };
        }
        if (parsed.explicitEmbeddedSku && !foundSkus.length) {
          return {
            type: "exact-not-found",
            sku: parsed.embeddedSkus[0],
            total: 0,
            notice: "Товар с таким артикулом не найден в текущем ассортименте магазина",
            detail: "Возможно, товар доступен только онлайн или сейчас отсутствует в ассортименте магазина",
          };
        }
      }

      const qNorm = parsed.normalized;
      const qSearch = parsed.searchNorm || qNorm;
      if (!qNorm) return { type: "suggestions", total: 0, items: [] };

      // TIER 1D: 1-character typing hint (never show premature "Ничего не найдено" or garbage fuzzy)
      if (qNorm.length === 1) {
        return {
          type: "suggestions", total: 0, items: [], matchTier: "typing_hint", typingHint: true,
          notice: "Введите ещё букву, чтобы увидеть подсказки",
        };
      }

      // Pre-evaluate services (STRONG vs FUZZY)
      const svcMatch = matchServicesDetailed(parsed);
      if (parsed.isOutOfScope) {
        svcMatch.strong = svcMatch.strong.filter(s => s._svcVia === "onsite_question" ||
          (parsed.hasServicePrefix && ["exact", "stem"].includes(s._svcVia)));
        if (!svcMatch.strong.length) {
          if (!qSearch.includes(" ") && qSearch.length >= 2) {
            const strictPref = prefixSuggestions(qSearch, limit, { strictPrefixOnly: true, catalogOnly: true });
            if (strictPref.length) {
              return {
                type: "suggestions",
                total: strictPref.length,
                items: strictPref,
                matchTier: "prefix_suggest",
              };
            }
          }
          return { type: "suggestions", total: 0, items: [], matchTier: "out_of_scope" };
        }
      }

      // TIER 1E: Explicit model/connector code guard (including short alphanumeric codes like HR2470, D-05234, PF1010, HHY-C64DVB)
      if (parsed.modelCodes?.length && !svcMatch.strong.length) {
        const missingCode = parsed.modelCodes.find(code => !modelCodeExists(code));
        if (missingCode) {
          return {
            type: "suggestions", total: 0, items: [], matchTier: "model_unconfirmed",
            notice: "Модель или разъём не подтверждены в каталоге. Уточните название или артикул.",
          };
        }
        const modelSkus = [];
        for (const [sku, e] of Object.entries(exact)) {
          const ok = parsed.modelCodes.every(code => {
            const re = new RegExp(`(?:^|[^a-z0-9])${code.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-z0-9])`, "i");
            return re.test(e[0]);
          });
          if (ok) modelSkus.push(sku);
        }
        if (modelSkus.length) {
          const codeSet = new Set(parsed.modelCodes.flatMap(c => norm(c).split(" ")));
          const brandDetM = detectBrandEntities(parsed);
          const brandSkip = new Set(brandDetM.entities.flatMap(en => en.aliases.flatMap(a => a.split(" "))));
          const semForModel = parsed.semanticTokens.filter(t => !codeSet.has(t) && !brandSkip.has(t) && !BRAND_CUE_WORDS.has(t));
          const nonBrandForModel = parsed.constraints.filter(c => c.kind !== "brand");
          const filteredModel = filterBrandSkus(modelSkus, semForModel, nonBrandForModel, { allowSubgroupFallback: false });
          if (filteredModel.length > 0) {
            if (filteredModel.length <= 3) {
              const prods = filteredModel.map(sku => makeProduct(sku, exact[sku]));
              return { type: "products", total: prods.length, items: prods.slice(0, limit), matchTier: "model_exact" };
            }
            const groups = dynamicGroupFromSkus(filteredModel, parsed.raw, Math.max(limit, 12));
            if (groups.length) {
              return {
                type: "suggestions", total: groups.length, matchedSkuCount: filteredModel.length,
                items: groups.slice(0, limit).map(stripItem), matchTier: "model_grouped",
              };
            }
          }
          // Try relaxing secondary modifiers on existing model SKUs while still enforcing ALL non-brand constraints
          // AND verifying the primary product head noun matches the actual model product (blocks HR2470 шуруповёрт, PF1010 вытяжка, etc.)
          const specFilteredModel = nonBrandForModel.length
            ? filterBrandSkus(modelSkus, [], nonBrandForModel, { allowSubgroupFallback: true })
            : modelSkus;
          if (specFilteredModel.length > 0 && semForModel.length > 0) {
            const headM = subjectOf(parsed.searchText, semForModel);
            const headWordM = semForModel.find(w => processTerm(w) === headM) || semForModel[0];
            const headOk = filterBrandSkus(specFilteredModel, [headWordM], [], { allowSubgroupFallback: true });
            if (headOk.length > 0) {
              if (headOk.length <= 3) {
                const prods = headOk.map(sku => makeProduct(sku, exact[sku]));
                return { type: "products", total: prods.length, items: prods.slice(0, limit), matchTier: "model_exact" };
              }
              const groups = dynamicGroupFromSkus(headOk, parsed.raw, Math.max(limit, 12));
              if (groups.length) {
                return {
                  type: "suggestions", total: groups.length, matchedSkuCount: headOk.length,
                  items: groups.slice(0, limit).map(stripItem), matchTier: "model_grouped",
                };
              }
            }
          }
          if (semForModel.length || nonBrandForModel.length) {
            return {
              type: "suggestions", total: 0, items: [], matchTier: "model_unconfirmed",
              notice: `Модель «${parsed.modelCodes.join(", ").toUpperCase()}» найдена, но товар с запрошенным типом или параметрами не подтверждён.`,
            };
          }
        }
      }

      // TIER 2A: Explicit conversational service request ("где туалет", "как пройти к кассе", "оформить доставку")
      if ((parsed.hasServicePrefix || parsed.serviceQuestion) && svcMatch.strong.length && !parsed.hasProductModifier) {
        const items = svcMatch.strong.map(s => ({ ...s, serviceIntent: true }));
        return { type: "suggestions", total: items.length, items: items.slice(0, limit), matchTier: "service_explicit" };
      }

      // TIER 3: Exact department / map-block query
      const deptIds = resolveDepartmentIds(qSearch);
      if (deptIds.length && !parsed.constraints.length) {
        const subItems = deptIds.flatMap(id => listSubgroups(id));
        const items = dedupItems(subItems).map(stripItem);
        return {
          type: "suggestions",
          total: items.length,
          items: items.slice(0, limit),
          matchTier: "department",
          departmentIds: deptIds,
        };
      }

      // TIER 3B: Curated UX-13 brand, product-line & model handling (live-verified from `exact`)
      const brandDet = !parsed.hasServicePrefix && !svcMatch.strong.length ? detectBrandEntities(parsed) : { entities: [] };
      if (brandDet.entities.length >= 1) {
        const negOrEmpty = brandDet.entities.find(en => en.policy === "negative" || !en.skus.length);
        if (negOrEmpty) {
          return {
            type: "suggestions", total: 0, items: [], matchTier: "brand_unconfirmed",
            notice: `В этой версии каталога товары марки «${negOrEmpty.canonical}» не подтверждены.`,
          };
        }
        const [firstEnt, ...restEnts] = brandDet.entities;
        const commonSkus = restEnts.length
          ? firstEnt.skus.filter(sku => restEnts.every(en => en.skuSet.has(sku)))
          : firstEnt.skus;
        const entityLabel = brandDet.entities.map(en => en.canonical).join(" ");
        if (!commonSkus.length) {
          return {
            type: "suggestions", total: 0, items: [], matchTier: "brand_unconfirmed",
            notice: `Сочетание «${entityLabel}» не подтверждено в каталоге.`,
          };
        }
        const nonBrandConstraints = parsed.constraints.filter(c => c.kind !== "brand");
        const isPureBrand = !brandDet.remainingTokens.length && !nonBrandConstraints.length;
        if (isPureBrand) {
          const deptCards = buildBrandDepartmentCards(firstEnt, commonSkus);
          if (deptCards.length) {
            return {
              type: "suggestions",
              total: deptCards.length,
              matchedSkuCount: commonSkus.length,
              items: deptCards.slice(0, limit),
              matchTier: "brand_departments",
              ambiguous: deptCards.length > 1,
              notice: deptCards.length > 1 ? `Выберите отдел с товарами ${entityLabel}` : null,
            };
          }
        } else if (firstEnt.kind !== "model" || restEnts.length) {
          let filtered = filterBrandSkus(commonSkus, brandDet.remainingTokens, nonBrandConstraints);
          if (!filtered.length && brandDet.remainingTokens.length) {
            const rep = repairTypoTokens(brandDet.remainingTokens);
            if (rep.changed) filtered = filterBrandSkus(commonSkus, rep.tokens, nonBrandConstraints);
          }
          const last = parsed.allTokens.at(-1);
          const brandAt = parsed.allTokens.findIndex(word => firstEnt.aliases.includes(word));
          const typeWords = brandDet.remainingTokens.filter(word => word !== last);
          if (!filtered.length && !restEnts.length && firstEnt.kind === "brand" && brandAt === parsed.allTokens.length - 2 &&
              /^[a-z]{4,}$/.test(last) && brandDet.remainingTokens.includes(last) && !tokenExistsInIndex(last) &&
              typeWords.length && typeWords.every(word => /^[а-я]+$/.test(word)) &&
              !parsed.allTokens.some(word => BRAND_CUE_WORDS.has(word))) {
            const subject = subjectOf(typeWords.join(" "), typeWords);
            const families = familiesForSubject(typeWords.find(word => processTerm(word) === subject), subject);
            filtered = filterBrandSkus(commonSkus, typeWords, nonBrandConstraints, { allowSubgroupFallback: false })
              .filter(sku => matchesSkuSubject(sku, subject, families));
            if (filtered.length) {
              const items = dynamicGroupFromSkus(filtered, typeWords.join(" "), limit).map(stripItem);
              return { type: "suggestions", total: items.length, items, matchTier: "brand_refined_grouped",
                notice: `Серия «${last}» не подтверждена. Показаны товары марки ${firstEnt.canonical}.` };
            }
          }
          if (filtered.length > 0) {
            if (filtered.length <= 3) {
              const prods = filtered.map(sku => makeProduct(sku, exact[sku]));
              return { type: "products", total: prods.length, items: prods.slice(0, limit), matchTier: "brand_refined_exact" };
            }
            const groups = dynamicGroupFromSkus(filtered, parsed.raw, Math.max(limit, 12));
            if (groups.length) {
              return {
                type: "suggestions", total: groups.length, matchedSkuCount: filtered.length,
                items: groups.slice(0, limit).map(stripItem), matchTier: "brand_refined_grouped",
              };
            }
          }
          // Fall through to TIER 4 constrained SKU search with every matched entity enforced as a brand constraint
          // (so fuzzy/ERP/synonym matches inside the same brand still work, while TIER 4 blocks dropping the brand!).
          for (const en of brandDet.entities) {
            if (en.kind === "model" || en.policy === "contextual") continue;
            const hasC = parsed.constraints.some(c => c.kind === "brand" && en.aliases.includes(c.key));
            if (!hasC) {
              const bKey = en.aliases.find(a => !a.includes(" ")) || en.id;
              parsed.constraints.push({ kind: "brand", key: bKey, raw: en.canonical });
              for (const tok of en.aliases.flatMap(a => a.split(" "))) {
                const idx = parsed.semanticTokens.indexOf(tok);
                if (idx >= 0) parsed.semanticTokens.splice(idx, 1);
              }
            }
          }
        }
      }

      // Unknown Latin brand guard (e.g. "есть у вас лобзик фирмы Festool"): never silently drop an absent brand!
      if (!svcMatch.strong.length && /[а-яё]/i.test(parsed.searchNorm)) {
        const hasCue = parsed.allTokens.some(w => BRAND_CUE_WORDS.has(w));
        const unknownLatin = parsed.allTokens.find(w =>
          /^[a-z]{4,}$/.test(w) &&
          !QueryParser.TECH_LATIN.has(w) &&
          !entityByAlias.has(w) &&
          !serviceTranslit.has(w) &&
          !translit.has(w) &&
          !tokenExistsInIndex(w) &&
          !modelCodeExists(w)
        );
        if (unknownLatin && (hasCue || !parsed.constraints.some(c => c.kind === "code" && c.key === unknownLatin))) {
          return {
            type: "suggestions", total: 0, items: [], matchTier: "brand_unconfirmed",
            notice: `В этой версии каталога товары марки «${unknownLatin}» не подтверждены.`,
          };
        }
      }

      // TIER 3C: Short 2-3 character prefix suggestions (MUX-01: no premature "Ничего не найдено" / garbage sku_fuzzy)
      if (!qSearch.includes(" ") && qSearch.length >= 2 && qSearch.length <= 3 && !parsed.constraints.length && !svcMatch.strong.length) {
        const isExactCanonicalWord = enrichedCats.some(c =>
          norm(c.label) === qSearch ||
          (c.kind === "family" && norm(c.label).split(" ")[0] === qSearch && (c.count || 0) >= 3)
        ) || dictExact.has(qSearch);
        if (!isExactCanonicalWord) {
          let prefItems = prefixSuggestions(qSearch, limit);
          let viaLayout = null;
          if (!prefItems.length && parsed.layoutNorm && parsed.layoutNorm !== qSearch) {
            prefItems = prefixSuggestions(parsed.layoutNorm, limit);
            if (prefItems.length) viaLayout = parsed.layoutCandidate;
          }
          if (prefItems.length) {
            return {
              type: "suggestions", total: prefItems.length, items: prefItems,
              matchTier: viaLayout ? "layout_prefix_suggest" : "prefix_suggest",
              ...(viaLayout ? { corrected: viaLayout, notice: `Показаны подсказки для «${viaLayout}»` } : {}),
            };
          }
          return {
            type: "suggestions", total: 0, items: [], matchTier: "typing_hint", typingHint: true,
            notice: "Продолжите ввод, чтобы уточнить запрос",
          };
        }
      }

      const task = !svcMatch.strong.length && taskCategories(parsed);
      if (task?.length) return {
        type: "suggestions", total: task.length, items: task.slice(0, limit).map(stripItem),
        matchTier: "catalog_task", ambiguous: task.length > 1,
        notice: "Подходящие категории по назначению. Сверьте характеристики перед выбором.",
      };

      // TIER 4: Constrained queries (dimensions, threads, fractions, units, codes, brands)
      if (parsed.constraints.length > 0 && !svcMatch.strong.length) {
        const bareMaterialCode = parsed.constraints.length === 1 &&
          parsed.constraints[0].kind === "code" &&
          BuyerNaming?.MATERIAL_CODES?.has(parsed.constraints[0].key) &&
          parsed.semanticTokens.every(t => norm(t) === parsed.constraints[0].key)
          ? parsed.constraints[0].key
          : null;
        if (parsed.constraints.every(c => c.kind === "code")) {
          const official = (catExactName.get(qSearch) || []).map(id => byId.get(id))
            .filter(c => norm(c.label) === qSearch);
          const officialTotal = official.reduce((s, c) => s + (c.count || 0), 0);
          // Don't short-circuit a bare material query (e.g. "мдф") on a tiny legacy stub category
          if (official.length && (!bareMaterialCode || officialTotal >= 10)) return {
            type: "suggestions",
            total: official.length,
            items: official.slice(0, limit).map(stripItem),
            matchTier: "catalog_label",
          };
        }
        const subject = subjectOf(parsed.searchText, parsed.semanticTokens);
        const subjectWord = parsed.semanticTokens.find(word => processTerm(word) === subject);
        const subjectFamilies = subject ? familiesForSubject(subjectWord, subject) : new Set();
        const exactScope = new Set(parsed.semanticTokens.length > 1 ? (catStemName.get(stemKey(parsed.semanticTokens.join(" "))) || [])
          .filter(id => byId.get(id)?.kind === "family" && subjectOf(byId.get(id).label) === subject) : []);
        const activeScope = exactScope.size ? exactScope : subjectFamilies;
        const strictSubject = !bareMaterialCode && (exactScope.size > 0 || subjectFamilies.size > 0 && (parsed.semanticTokens.length === 1 ||
          parsed.semanticTokens.filter(word => processTerm(word) !== subject).every(word => isDescriptor(word) || GENERIC_HEAD_STOP.has(word))));
        const searchConstrained = (words, fuzzy = false, or = false) => findSkusWithConstraints(
          bareMaterialCode ? [] : words, parsed.constraints, fuzzy, or, {
            subject: strictSubject ? subject : null,
            subjectFamilies: activeScope,
            expandFamilies: strictSubject && !fuzzy && !or,
            requireFamily: exactScope.size > 0 && (words.length === 1 || fuzzy || or),
          });
        let { matched, semanticOnly, scoreMap } = searchConstrained(parsed.semanticTokens);
        let tierHit = "constrained_sku";
        // Stage C1: If strict AND returned 0, try transposition repair + fuzzy AND (still enforcing ALL constraints!)
        const repC = matched.length ? { changed: false } : repairTransposedTokens(parsed.semanticTokens);
        const semForC = repC.changed ? repC.tokens : parsed.semanticTokens;
        if (!matched.length && semForC.length) {
          if (repC.changed) {
            const rRep = searchConstrained(semForC);
            if (rRep.matched.length) {
              matched = rRep.matched;
              semanticOnly = rRep.semanticOnly;
              scoreMap = rRep.scoreMap;
              tierHit = "constrained_sku_transposed";
            }
          }
          if (!matched.length) {
            const rFuzz = searchConstrained(semForC, true);
            if (rFuzz.matched.length) {
              matched = rFuzz.matched;
              semanticOnly = rFuzz.semanticOnly;
              scoreMap = rFuzz.scoreMap;
              tierHit = "constrained_sku_fuzzy";
            }
          }
        }
        // Stage C2: If still 0 on multi-word semanticTokens, try high-coverage OR (still enforcing ALL constraints!)
        if (!matched.length && semForC.length >= 2) {
            const rOr = searchConstrained(semForC, true, true);
          if (rOr.matched.length) {
            matched = rOr.matched;
            semanticOnly = rOr.semanticOnly;
            scoreMap = rOr.scoreMap;
            tierHit = "constrained_sku_or";
          }
        }
        if (!matched.length && strictSubject && semForC.length > 1) {
          const bySubject = searchConstrained([subjectWord]);
          if (bySubject.matched.length) {
            matched = bySubject.matched;
            scoreMap = bySubject.scoreMap;
            tierHit = "constrained_sku_head";
          }
        }
        if (!matched.length && parsed.semanticTokens.length > 1) {
          const confirmed = retrieveCategories(parsed.semanticTokens.join(" "), false)
            .filter(({ c, isFull }) => isFull && c.kind !== "subgroup" &&
              (!strictSubject || subjectFamilies.has(c.id)));
          if (confirmed.length) {
            const ids = new Set(confirmed.map(({ c }) => c.id));
            const byFamily = findSkusWithConstraints(parsed.semanticTokens, parsed.constraints, false, false, {
              subject, subjectFamilies: ids, expandFamilies: true,
            });
            if (byFamily.matched.length) {
              matched = byFamily.matched;
              scoreMap = byFamily.scoreMap;
              for (const id of ids) subjectFamilies.add(id);
              tierHit = "constrained_sku_head";
            }
          }
        }
        if (!matched.length && !exactScope.size && parsed.purposeHeadTokens.length === 1 && semForC.length >= 2) {
          const rHead = findSkusWithConstraints(parsed.purposeHeadTokens, parsed.constraints);
          if (rHead.matched.length) {
            matched = rHead.matched;
            scoreMap = rHead.scoreMap;
            tierHit = "constrained_sku_head";
          }
        }
        if (matched.length > 0) {
          if (subject === processTerm("лампочка")) {
            const bulbs = matched.filter(sku => exact[sku]?.[1] === 13 && skuSubgroups[sku] === 1351);
            if (bulbs.length > 0) matched = bulbs;
          }
          // For bare material code queries (e.g. "мдф", "дсп", "пвх"), prioritize direct material/sheet/panel
          // products over finished goods where the material is only a fabrication attribute (e.g. MDF toilet seat).
          if (bareMaterialCode) {
            const directMat = matched.filter(sku => isMaterialProductSku(sku, bareMaterialCode));
            if (directMat.length > 0) matched = directMat;
          }
          const omitted = exactScope.size ? [] : parsed.semanticTokens.filter(word => word !== subjectWord);
          const compatibility = parsed.searchText.match(/\s(?:под|для)\s+(.+)$/i)?.[1];
          const measurements = new Set(["dim", "dim_mm", "unit", "thread", "thread_length", "frac", "square_mm"]);
          const scoped = compatibility && extractSpecs(compatibility).some(spec => measurements.has(spec.kind)) ||
            matched.some(sku => {
              const title = skuConstraintIndex.get(sku)?.rawLow || "";
              const boundary = title.search(/\s(?:под|для|д(?=\/))(?=\s|\/)/i);
              if (boundary < 0) return false;
              const ownTitle = title.slice(0, boundary);
              const ownSpecs = new Set(extractSpecs(ownTitle).map(spec => `${spec.kind}:${spec.key}`));
              return parsed.constraints.some(spec => measurements.has(spec.kind) &&
                !skuMatchesConstraint(null, ownSpecs, spec, ownTitle, effectiveBrandTranslit));
            });
          const partial = scoped ? {
            notice: "Сверьте, к какому изделию относится размер в названии.",
            relaxed: { dropped: [], kept: parsed.searchText, reason: "attribute_scope_unverified" },
          } : tierHit === "constrained_sku_head" && omitted.length
            ? {
              notice: `Параметры совпали. Уточните ${omitted.map(word => `«${word}»`).join(", ")} перед выбором.`,
              relaxed: { dropped: omitted, kept: subjectWord, reason: "unverified_modifier" },
            }
            : {};
          if (matched.length <= 3) {
            const semStems = parsed.semanticTokens.map(processTerm).filter(Boolean);
            const rawSemWords = new Set(parsed.semanticTokens.map(norm));
            const rankedMatched = [...matched].sort((a, b) => {
              const ta = String(exact[a]?.[0] || "");
              const tb = String(exact[b]?.[0] || "");
              const ha = new Set(stemPhrase(ta));
              const hb = new Set(stemPhrase(tb));
              const wa = new Set(norm(ta).split(" ").filter(Boolean));
              const wb = new Set(norm(tb).split(" ").filter(Boolean));
              const weight = st => COLOR_FINISH_STEMS.has(st) ? 3 : 1;
              const scoreFor = (hSet, wSet) => {
                let s = semStems.reduce((sum, st) => sum + (hSet.has(st) ? weight(st) : 0), 0);
                // Prefer exact un-abbreviated color tokens (e.g. "белый" over "бел")
                for (const st of COLOR_FINISH_STEMS) {
                  if (semStems.includes(st) && [...wSet].some(w => processTerm(w) === st && w.length > st.length && !rawSemWords.has(st))) {
                    s += 0.5;
                  }
                }
                // Penalize unrequested decorative variants (e.g. "звезд бел" vs plain "белый")
                for (const dst of DECOR_MODIFIER_STEMS) {
                  if (hSet.has(dst) && !semStems.includes(dst)) s -= 2;
                }
                return s;
              };
              const sa = scoreFor(ha, wa);
              const sb = scoreFor(hb, wb);
              return sb - sa || (scoreMap?.get(b) || 0) - (scoreMap?.get(a) || 0);
            });
            const prods = rankedMatched.map(sku => makeProduct(sku, exact[sku]));
            return {
              type: "products",
              total: prods.length,
              items: prods.slice(0, limit),
              matchTier: tierHit + "_exact",
              ...partial,
            };
          }
          const groups = dynamicGroupFromSkus(matched, parsed.raw, Math.max(limit, 12), scoreMap, bareMaterialCode ? null : activeScope);
          const semItems = finalizeSemanticGroups(groups.map(stripItem)).slice(0, limit);
          return {
            type: "suggestions",
            total: semItems.length,
            matchedSkuCount: matched.length,
            items: semItems,
            matchTier: tierHit + "_grouped",
            ...partial,
          };
        }
        // ZERO SKUs matched ALL constraints!
        // NEVER silently drop size/attribute — relax explicitly with user-facing notice!
        const nonBrandRelax = parsed.constraints.filter(c => c.kind !== "brand");
        const brandOnlyConstraints = parsed.constraints.filter(c => c.kind === "brand");
        const codeSemantic = parsed.constraints.filter(c => c.kind === "code").map(c => c.raw);
        const relaxSemanticTokens = parsed.semanticTokens.length ? parsed.semanticTokens : codeSemantic;
        const semanticStr = relaxSemanticTokens.join(" ");
        if (brandOnlyConstraints.length) {
          // Never silently drop an explicit brand constraint when no SKU matched all constraints!
          // Allow relaxing secondary adjectives ONLY when the product head noun matches inside the SAME brand.
          const hasHardMeasure = nonBrandRelax.some(c =>
            ["dim", "dim_mm", "unit", "thread", "thread_length", "frac", "square_mm"].includes(c.kind) ||
            (c.kind === "num" && Number(c.num) >= 10)
          );
          if (relaxSemanticTokens.length) {
            const brandFallback = findSkusWithConstraints(relaxSemanticTokens, brandOnlyConstraints, false, true);
            const brandPool = brandFallback.matched.length
              ? brandFallback.matched
              : findSkusWithConstraints([], brandOnlyConstraints, false, false).matched;
            if (brandPool.length) {
              const headWord = subjectWord || relaxSemanticTokens[0];
              const headMatches = headWord ? filterBrandSkus(brandPool, [headWord], [], { allowSubgroupFallback: true }) : [];
              // If all non-brand constraints are satisfied on headMatches (or there are none), return them!
              const specHead = nonBrandRelax.length
                ? filterBrandSkus(headMatches, [], nonBrandRelax, { allowSubgroupFallback: true })
                : headMatches;
              if (specHead.length) {
                if (specHead.length <= 3) {
                  const prods = specHead.map(sku => makeProduct(sku, exact[sku]));
                  return {
                    type: "products", total: prods.length, items: prods.slice(0, limit), matchTier: "brand_refined_exact",
                    notice: "Показаны товары марки по основному типу и параметрам. Сверьте детали перед выбором.",
                  };
                }
                const groups = dynamicGroupFromSkus(specHead, parsed.raw, Math.max(limit, 12), brandFallback.scoreMap);
                if (groups.length) {
                  return {
                    type: "suggestions", total: groups.length, matchedSkuCount: specHead.length,
                    items: groups.slice(0, limit).map(stripItem), matchTier: "brand_refined_grouped",
                    notice: "Показаны товары марки по основному типу и параметрам. Сверьте детали перед выбором.",
                  };
                }
              }
              // Only relax a non-matching measure when there's NO contradiction (head matched and no hard measure)
              if (!hasHardMeasure && headMatches.length && nonBrandRelax.length) {
                const groups = dynamicGroupFromSkus(headMatches, parsed.raw, Math.max(limit, 12), brandFallback.scoreMap);
                if (groups.length) {
                  const dropped = nonBrandRelax.map(c => c.raw);
                  return {
                    type: "suggestions", total: groups.length, matchedSkuCount: headMatches.length,
                    items: groups.slice(0, limit).map(stripItem), matchTier: "constrained_relaxed",
                    relaxed: { dropped, kept: headWord, reason: "no_exact_attribute_match" },
                    notice: `По параметрам «${dropped.join(", ")}» точных совпадений нет — показаны ближайшие товары марки по «${headWord}»`,
                  };
                }
              }
            }
          }
          return {
            type: "suggestions", total: 0, items: [], matchTier: "brand_product_unconfirmed",
            notice: "Точного совпадения по марке и параметрам в каталоге не найдено. Уточните название или артикул.",
          };
        }
        if (semanticStr.length >= 3) {
          const droppedConstraints = parsed.semanticTokens.length
            ? parsed.constraints
            : parsed.constraints.filter(c => c.kind !== "code");
          const droppedLabels = droppedConstraints.map(c => c.raw);
          if (droppedLabels.length) {
            const relCats = retrieveCategories(semanticStr, false);
            const subjectCats = exactScope.size ? [...exactScope].map(id => ({ c: byId.get(id) })) :
              strictSubject ? retrieveCategories(subjectWord, false).filter(({ c }) =>
                subjectFamilies.has(c.id) || subjectOf(c.label) === subject) : relCats;
            let relItems = subjectCats.map(x => stripItem(x.c));
            if (!relItems.length && semanticOnly.length) {
              relItems = dynamicGroupFromSkus(semanticOnly, semanticStr, Math.max(limit, 12), scoreMap).map(stripItem);
            }
            if (!relItems.length && !strictSubject) {
              const fbSkus = skuMs.search(semanticStr, { prefix: term => term.length >= 4, fuzzy: false, combineWith: "AND" }).slice(0, 600);
              if (fbSkus.length) {
                relItems = dynamicGroupFromSkus(fbSkus.map(r => r.id), semanticStr, Math.max(limit, 12)).map(stripItem);
              }
            }
            if (!relItems.length && relaxSemanticTokens.length >= 2) {
              const fbNat = searchSkusNatural(relaxSemanticTokens, true, 0.5);
              if (fbNat.length) {
                const sm = new Map(fbNat.map(r => [r.id, r.score]));
                relItems = dynamicGroupFromSkus(fbNat.map(r => r.id), semanticStr, Math.max(limit, 12), sm).map(stripItem);
              }
            }
            if (relItems.length) {
              const items = dedupItems(relItems);
              return {
                type: "suggestions",
                total: items.length,
                items: items.slice(0, limit),
                matchTier: "constrained_relaxed",
                relaxed: { dropped: droppedLabels, kept: semanticStr, reason: "no_exact_attribute_match" },
                notice: `По параметрам «${droppedLabels.join(", ")}» точных совпадений нет — показаны ближайшие группы по «${semanticStr}»`,
              };
            }
          }
        }
      }

      // TIER 5A: Direct non-fuzzy catalog retrieval (categories + dictionary + exact/stem)
      let directCats = retrieveCategories(qSearch, false);
      if (trace) trace({ stage: "categories", candidates: directCats.map(({ c, source, score, isFull }) =>
        ({ id: c.id, label: c.label, source, score, isFull })) });
      if (!directCats.length && parsed.wrapperStripped && parsed.semanticTokens.length) {
        const semStr = parsed.semanticTokens.join(" ");
        if (semStr !== qSearch) directCats = retrieveCategories(semStr, false);
      }
      const phraseCategories = directCats;
      if (!directCats.some(row => row.isFull) && !svcMatch.strong.length) {
        const embedded = embeddedDirections(parsed);
        if (embedded.length) return {
          type: "suggestions", total: embedded.length, items: embedded.slice(0, limit).map(stripItem),
          matchTier: "explicit_product_phrase", ambiguous: embedded.length > 1,
        };
      }
      if (directCats.length && parsed.semanticTokens.length > 1 && relation.test(parsed.searchText)) {
        const head = subjectOf(parsed.searchText, parsed.semanticTokens);
        const word = parsed.semanticTokens.find(token => processTerm(token) === head);
        const families = word ? familiesForSubject(word, head) : new Set();
        const compatibility = parsed.searchText.match(/\s(?:для|к)\s+(.+)$/i)?.[1];
        const objects = compatibility ? new Set(stemPhrase(compatibility)) : new Set();
        const scoped = directCats.filter(({ c }) => subjectOf(c.label) === head || !objects.has(subjectOf(c.label)));
        const supported = scoped.filter(({ c }) => families.has(c.id) || subjectOf(c.label) === head);
        const unrelated = scoped.filter(({ c, isFull }) => isFull && !isComplement(c.label, head));
        // A full phrase synonym may use a different name. Partial title context alone cannot change subjects.
        if (supported.length) directCats = supported.concat(unrelated.filter(row => !supported.includes(row)));
        else if (!unrelated.length && families.size) directCats = [];
        else directCats = scoped;
      }

      // TIER 2B: Strong service match resolution (anti-hijack & honest product+service disambiguation)
      if (svcMatch.strong.length && !parsed.hasProductModifier) {
        const isDictOverlap = Boolean(dictExact.get(qNorm)?.serviceOverlap);
        const exactProdHit = directCats.some(x => x.isFull || x.source === "cat_exact" || x.source === "dict_exact");
        if (isDictOverlap && directCats.length) {
          // Explicit overlap term (e.g. "колер", "лифт", "подиум"): show BOTH product & service!
          const mixed = dedupItems([
            ...directCats.slice(0, 3).map(x => stripItem(x.c)),
            ...svcMatch.strong.slice(0, 2).map(s => ({ ...s, serviceIntent: true })),
            ...directCats.slice(3, 6).map(x => stripItem(x.c)),
          ]);
          return {
            type: "suggestions",
            total: mixed.length,
            items: mixed.slice(0, limit),
            matchTier: "disambiguate_service_product",
            ambiguous: true,
            notice: "Уточните: ищете товар в отделе или сервис магазина?",
          };
        }
        if (exactProdHit && directCats.length && svcMatch.strong[0]._svcVia !== "exact") {
          const mixed = dedupItems([
            ...svcMatch.strong.slice(0, 2).map(s => ({ ...s, serviceIntent: true })),
            ...directCats.slice(0, 4).map(x => stripItem(x.c)),
          ]);
          return {
            type: "suggestions",
            total: mixed.length,
            items: mixed.slice(0, limit),
            matchTier: "disambiguate_service_product",
            ambiguous: true,
            notice: "Уточните: сервис магазина или товар в отделе?",
          };
        }
        // Exact non-overlap service alias (e.g., "колеровка", "туалет", "касса", "доставка"):
        // service leads first; if related product category also exists, offer it below.
        const items = dedupItems([
          ...svcMatch.strong.map(s => ({ ...s, serviceIntent: true })),
          ...(directCats.filter(x => x.isFull || ["cat_exact", "dict_exact", "cat_stem", "dict_stem"].includes(x.source) ||
              tokens(qNorm).every(w => tokens(norm(x.c.label)).some(l => processTerm(l) === processTerm(w))))
            .slice(0, 2).map(x => stripItem(x.c))),
        ]);
        return { type: "suggestions", total: items.length, items: items.slice(0, limit), matchTier: "service_exact" };
      }

      const specific = !svcMatch.strong.length && specificDirections(parsed, phraseCategories);
      if (specific) {
        const mergedSpecific = finalizeSemanticGroups(specific);
        return {
          type: "suggestions", total: mergedSpecific.length, items: mergedSpecific.slice(0, limit),
          matchTier: mergedSpecific.length ? "catalog_title_evidence" : "compatibility_unconfirmed",
          ambiguous: mergedSpecific.length > 1,
          ...(!mergedSpecific.length ? { notice: "Уточните тип или модель изделия." } : {}),
        };
      }

      if (directCats.length) {
        const words = parsed.semanticTokens;
        const subject = subjectOf(parsed.searchText, words);
        const subjectWord = words.find(word => processTerm(word) === subject);
        const families = subjectWord ? familiesForSubject(subjectWord, subject) : new Set();
        const single = words.length === 1 && !parsed.constraints.length;
        const isTileKa = single && /^плитк[аиуе]?$/.test(qNorm);
        const isPlita = single && /^плит[аыуе]$/.test(qNorm);
        // Never allow "плитка" to mix with construction boards or cooktops
        if (isTileKa) {
          directCats = directCats.filter(({ c }) => !/^плита\b|^плиты\b|строительн\S*\s+плит|варочн|теплоизоляц|потолки\s+и\s+перегородки|^хдф$|^мдф$|^дсп$|^двп$/i.test(c.label || ""));
        }
        const broad = single && dictExact.get(qNorm)?.kind === "broad";
        if (broad) {
          const items = groupDirections(dictExact.get(qNorm).ids.map(id => stripItem(byId.get(id))));
          return {
            type: "suggestions", total: items.length, items: items.slice(0, limit),
            matchTier: "catalog_direct", ambiguous: true, notice: "Уточните, какой товар вы ищете",
          };
        }
        const full = directCats.some(item => item.isFull);
        const literalFamily = single && directCats.some(({ c }) => c.kind === "family" && norm(c.label) === subjectWord);
        const strictTitles = subject
          ? skuMs.search(words.join(" "), { prefix: false, fuzzy: false, combineWith: "AND" })
            .filter(row => literalFamily
              ? (titleHeads.get(row.id) === subject && classifySkuRelation(row.id, subject, families) <= 2)
              : matchesSkuSubject(row.id, subject, families))
          : [];
        // A single unknown word that only prefix-matches a stem is more likely a typo of a dictionary word.
        if (single && !full && !strictTitles.length && words[0].length >= 5 && directCats.length < 3 && directCats.every(row => row.source === "cat_ms") && !knownStem(processTerm(words[0]))) {
          const typo = typoResult(qNorm, svcMatch, limit);
          if (typo) return typo;
        }
        const primary = single ? directCats.filter(({ c, isFull, source }) =>
          !isComplement(c.label, subject) && (subjectOf(c.label) === subject ||
            (!literalFamily && (isFull || source === "cat_prefix" || source === "cat_word_prefix")))) : directCats;
        const ranked = primary.length ? primary : directCats;
        // A primary title match is required for a title-only direction. A confirmed family
        // may already represent those SKUs; keep the family card and its established addresses.
        const covered = new Set(ranked.flatMap(({ c }) => [c.id, ...(c.kind === "family"
          ? c.subgroups.map(sub => `subgroup-${c.dept}-${sub}:${c.id}`) : [])]));
        const titles = dynamicGroupFromSkus(strictTitles.map(row => row.id), parsed.raw, Infinity,
          new Map(strictTitles.map(row => [row.id, row.score])), families.size ? families : null)
          .filter(c => {
            if (covered.has(c.categoryId)) return false;
            const subgroupOnly = byId.get(c.categoryId)?.kind === "subgroup";
            if (!subgroupOnly) return true;
            if (single && c.count < 2 && c.label === byId.get(c.categoryId).label) return false;
            return !ranked.some(({ c: other }) => other.dept === c.dept &&
              (other.subgroups || []).some(sub => c.subgroups.includes(sub)));
          });
        const categories = diversify(ranked, qNorm, limit).items.map(({ c }) => {
          const item = stripItem(c);
          if (item.dept === 2 && item.label === "Брусок") item.label = "Деревянный брусок";
          return item;
        });
        const titleItems = titles.map(group => stripItem(single ? labelTitleMatch(group, subject) : group));
        const supportedCategory = primary.length > 0 && single;
        const primaryIds = new Set(ranked.filter(({ c, isFull, source }) => subjectOf(c.label) === subject ||
          (isFull && source !== "dict_exact" && source !== "dict_stem") ||
          !titles.length || dictExact.get(qNorm)?.kind === "ambiguous").map(({ c }) => c.id));
        const narrow = categories.filter(item => item.kind !== "subgroup" && primaryIds.has(item.id));
        const remaining = categories.filter(item => !narrow.includes(item) &&
          !(item.kind === "subgroup" && narrow.some(c => c.dept === item.dept &&
            item.subgroups.every(sub => c.subgroups.includes(sub)))));
        const first = new Map();
        for (const item of titleItems) {
          if (!narrow.some(category => category.dept === item.dept) && !first.has(item.dept)) first.set(item.dept, item);
        }
        const additions = [...first.values()];
        // For ambiguous "плита"/"плиты", surface confirmed dept 15 cooktops ("Варочные панели") prominently
        let cooktopEntry = null;
        if (isPlita && !narrow.some(x => x.dept === 15)) {
          const cooktopSkus = Object.keys(exact).filter(sku => {
            const e = exact[sku];
            return e && e[1] === 15 && /вар\.?\s*пов|варочн/i.test(e[0]);
          });
          if (cooktopSkus.length >= 2) {
            const dist15 = aggregateAisleDistribution(cooktopSkus, 15);
            cooktopEntry = {
              id: "derived:15:cooktops",
              kind: "catalog_match",
              dept: 15,
              department: departments[15] || "Кухни",
              label: "Варочные панели",
              count: cooktopSkus.length,
              located: dist15.located,
              locations: dist15.locations,
              otherLocations: dist15.otherLocations,
              expoLocations: [],
              peripheryLocations: [],
              primary: dist15.primary,
              skuIds: cooktopSkus,
              sampleProducts: cooktopSkus.slice(0, 3).map(sku => makeProduct(sku, exact[sku])),
            };
          }
        }
        // Monotonic prefix guard: literal-prefix families with substantial assortment (count >= 15)
        // must precede tiny stem-only homonyms (e.g. "розе"->"Роза"(4), "смеси"->"Смесь"(4), "плит"->"Потолки"(5)).
        const prefixFamilies = single && !literalFamily
          ? remaining.filter(item =>
              item.kind !== "subgroup" &&
              (item.count || 0) >= 15 &&
              (norm(item.label).startsWith(qNorm) || norm(item.label).split(" ").some(w => w.startsWith(qNorm)))
            )
          : [];
        const restRemaining = prefixFamilies.length
          ? remaining.filter(item => !prefixFamilies.includes(item))
          : remaining;
        const filteredAdditions = prefixFamilies.length
          ? additions.filter(item => {
              const ln = norm(item.label);
              return ln.startsWith(qNorm) || (item.count || 0) >= 15;
            })
          : additions;
        const orderedAdditions = cooktopEntry
          ? [cooktopEntry, ...filteredAdditions.filter(x => x.dept !== 15)]
          : filteredAdditions;
        const reserved = Math.max(0, Math.min(2, 6 - narrow.length));
        const ordered = supportedCategory
          ? (isPlita && cooktopEntry
              ? [cooktopEntry, ...narrow, ...restRemaining.filter(x => x.dept === 2), ...filteredAdditions.filter(x => x.dept !== 15).slice(0, 2), ...prefixFamilies, ...restRemaining, ...titleItems]
              : [...narrow, ...prefixFamilies, ...orderedAdditions.slice(0, reserved), ...restRemaining, ...titleItems])
          : full ? [...categories, ...titleItems] : [...titleItems, ...categories];
        // A verified literal cement family outranks longer prefixes (tile collections and grout).
        if (single && qNorm === "цемент") {
          ordered.sort((a, b) => Number(b.dept === 1 && norm(b.label) === qNorm) -
            Number(a.dept === 1 && norm(a.label) === qNorm));
        }
        const cleanOrdered = isTileKa
          ? ordered.filter(it => !/^плита\b|^плиты\b|строительн\S*\s+плит|варочн|теплоизоляц|потолки\s+и\s+перегородки|^хдф$|^мдф$|^дсп$|^двп$/i.test(it.label || ""))
          : ordered;
        const dedupedBeforeGroup = dedupItems([...new Map(cleanOrdered.map(item => [item.id, item])).values()]);
        // Merge generic+specific semantic duplicates BEFORE groupDirections so they don't wrap into a dept header
        const mergedBeforeGroup = finalizeSemanticGroups(dedupedBeforeGroup);
        // Demote non-primary (accessory/consumable/spare_part) items below primary items ONLY when the query
        // is not asking for accessories AND the item does not directly match the query's head stem `subject`.
        const qIsAcc = isAccessoryCategory({ label: qNorm }, "");
        const isDemotedRole = it => {
          if (!["accessory", "consumable", "spare_part"].includes(it.role || "")) return false;
          if (subject && subjectOf(it.label) === subject) return false;
          return true;
        };
        const hasPrimary = mergedBeforeGroup.some(it => !isDemotedRole(it));
        const roleOrdered = (!qIsAcc && hasPrimary)
          ? [
              ...mergedBeforeGroup.filter(it => !isDemotedRole(it)),
              ...mergedBeforeGroup.filter(it => isDemotedRole(it)),
            ]
          : mergedBeforeGroup;
        const combined = single ? groupDirections(roleOrdered) : roleOrdered;
        const shown = finalizeSemanticGroups(combined).slice(0, limit);
        if (trace) trace({ stage: "catalog_direct_order", beforeLimit: combined.map(item => item.id),
          excluded: directCats.filter(({ c }) => !combined.some(item => item.id === c.id || item.categoryId === c.id))
            .map(({ c }) => ({ id: c.id, reason: "role_filter_or_merge" })) });
        const ambiguous = shown.length > 1 && (single || new Set(shown.map(item => item.dept)).size > 1);
        if (single && ambiguous) {
          for (const item of shown) item.catalogDirection = true;
        }
        return {
          type: "suggestions", total: combined.length, items: shown, matchTier: "catalog_direct",
          ...(ambiguous ? { ambiguous: true, notice: "Уточните, какой товар вы ищете" } : {}),
        };
      }

      // Check SKU titles directly (non-fuzzy) before attempting layout/typo/fuzzy service!
      const repSem = repairTransposedTokens(parsed.semanticTokens);
      const effSemTokens = repSem.changed ? repSem.tokens : parsed.semanticTokens;
      const effSearch = repSem.changed ? effSemTokens.join(" ") : qSearch;
      const explicitToolPurpose = /\s(?:для|к)\s+перфоратор\S*(?:\s|$)/i.test(parsed.searchText);

      if (parsed.allTokens.length && qSearch.length >= 3) {
        const semStr = parsed.semanticTokens.join(" ");
        let skuHits = skuMs.search(qSearch, { prefix: term => term.length >= 4, fuzzy: false, combineWith: "AND" }).slice(0, 1200);
        if (!skuHits.length && semStr.length >= 3 && semStr !== qSearch) {
          skuHits = skuMs.search(semStr, { prefix: term => term.length >= 4, fuzzy: false, combineWith: "AND" }).slice(0, 1200);
        }
        if (!skuHits.length && repSem.changed) {
          const typo = typoResult(qNorm, svcMatch, limit);
          if (typo) return typo;
        }
        // If transposition repair fixed a typo, try exact AND on repaired tokens before OR/fuzzy
        if (!skuHits.length && repSem.changed && effSemTokens.length) {
          skuHits = skuMs.search(effSemTokens.join(" "), { prefix: term => term.length >= 4, fuzzy: false, combineWith: "AND" }).slice(0, 1200);
        }
        if (skuHits.length > 0) {
          const subject = subjectOf(parsed.searchText, parsed.semanticTokens);
          const subjectWord = parsed.semanticTokens.find(word => processTerm(word) === subject);
          const subjectFamilies = subjectWord ? familiesForSubject(subjectWord, subject) : new Set();
          const related = relation.test(parsed.searchText) && subject
            ? skuHits.filter(row => matchesSkuSubject(row.id, subject, subjectFamilies)) : [];
          if (related.length) {
            skuHits = related;
          } else if (parsed.semanticTokens.length === 1 && subject && !ACCESSORY_HEAD_STEMS.has(subject)) {
            if (BuyerNaming?.MATERIAL_CODES?.has(norm(parsed.semanticTokens[0]))) {
              const directMat = skuHits.filter(row => isMaterialProductSku(row.id, parsed.semanticTokens[0]));
              if (directMat.length) skuHits = directMat;
            }
            // 6-role filtering for single-word queries: keep direct products & varieties (Role 1/2),
            // exclude accessories FOR product (Role 3), material attrs (Role 4), specs (Role 5) & kit mentions (Role 6).
            const rel12 = skuHits.filter(row => classifySkuRelation(row.id, subject, subjectFamilies) <= 2);
            if (rel12.length) skuHits = rel12;
          }
          // Separate core cooktop query from garden grill when dept 15 has confirmed cooktops
          if (/варочн/i.test(qSearch)) {
            const d15 = skuHits.filter(r => exact[r.id]?.[1] === 15);
            if (d15.length) skuHits = d15;
          }
          const isSingleWord = parsed.allTokens.length === 1;
          const exactWordInTitles = !isSingleWord || skuHits.slice(0, 10).some(r =>
            tokens(cleanTitleForIndex(exact[r.id]?.[0] || "")).includes(qNorm)
          );
          // When query has a purpose preposition (e.g. "плитка для ванной"), never surface
          // a sku_direct hit whose primary subject is a different product (e.g. paint FOR tile).
          if (relation.test(parsed.searchText) && subject) {
            const subjOnly = skuHits.filter(r => titleHeads.get(r.id) === subject || classifySkuRelation(r.id, subject, subjectFamilies) <= 2);
            if (!subjOnly.length) skuHits = [];
            else skuHits = subjOnly;
          }
          if (skuHits.length > 0 && !(isSingleWord && skuHits.length <= 3 && !exactWordInTitles && svcMatch.fuzzy.length)) {
            if (skuHits.length <= 3) {
              let rankedHits = skuHits;
              if (effSemTokens.length === 1 && skuHits.length > 1) {
                const qTok = effSemTokens[0];
                const headFreq = new Map();
                const hitHead = r => (norm(cleanTitleForIndex(exact[r.id]?.[0] || "")).split(" ")[0] || "");
                for (const r of skuHits) { const h = hitHead(r); headFreq.set(h, (headFreq.get(h) || 0) + 1); }
                rankedHits = [...skuHits].sort((a, b) => {
                  const sa = rawWordAffinity(qTok, hitHead(a)) + 0.15 * Math.log1p(headFreq.get(hitHead(a)) || 0);
                  const sb = rawWordAffinity(qTok, hitHead(b)) + 0.15 * Math.log1p(headFreq.get(hitHead(b)) || 0);
                  return sb - sa;
                });
              }
              const prods = rankedHits.map(r => makeProduct(r.id, exact[r.id]));
              return { type: "products", total: prods.length, items: prods.slice(0, limit), matchTier: repSem.changed ? "sku_transposed_direct" : "sku_direct" };
            }
            const scoreMap = new Map(skuHits.map(r => [r.id, r.score]));
            const groups = dynamicGroupFromSkus(skuHits.map(r => r.id), parsed.raw, Math.max(limit, 12), scoreMap,
              related.length ? subjectFamilies : null);
            if (groups.length) {
              const items = finalizeSemanticGroups(groups.map(stripItem)).slice(0, limit);
              return {
                type: "suggestions",
                total: items.length,
                matchedSkuCount: skuHits.length,
                items,
                matchTier: repSem.changed ? "sku_transposed_grouped" : "sku_grouped",
              };
            }
          }
        }
        const siteHits = siteTitleMs?.search(effSemTokens.join(" "), {
          prefix: false, fuzzy: false, combineWith: "AND",
        });
        if (siteHits?.length) {
          const subject = subjectOf(parsed.searchText, effSemTokens);
          const scoped = relation.test(parsed.searchText) && subject
            ? siteHits.filter(({ id }) => subjectOf(cleanTitleForIndex(exact[id][3])) === subject)
            : siteHits;
          const groups = dynamicGroupFromSkus(scoped.slice(0, 600).map(({ id }) => id), parsed.raw,
            Math.max(limit, 12), new Map(scoped.map(({ id, score }) => [id, score])));
          if (groups.length) return {
            type: "suggestions", total: groups.length, items: groups.slice(0, limit).map(stripItem),
            matchTier: "site_title_evidence",
          };
        }
        // Stage A: Multi-word semantic BM25 OR (non-fuzzy — fixes overstrict AND on natural buyer queries!)
        if (effSemTokens.length >= 2 && !explicitToolPurpose) {
          const orHits = searchSkusNatural(effSemTokens, false, 0.5, subjectOf(parsed.searchText, effSemTokens));
          if (orHits.length) {
            const scoreMap = new Map(orHits.map(r => [r.id, r.score]));
            const groups = dynamicGroupFromSkus(orHits.map(r => r.id), parsed.raw, Math.max(limit, 12), scoreMap);
            if (groups.length) {
              return {
                type: "suggestions",
                total: groups.length,
                matchedSkuCount: orHits.length,
                items: groups.slice(0, limit).map(stripItem),
                matchTier: "sku_partial_grouped",
                notice: `Показаны ближайшие совпадения по части запроса «${parsed.raw}»`,
              };
            }
          }
        }
      }

      // Stage A2: Guarded Category-Head OR fallback (for short descriptive phrases like "тяпка для работы на грядках", "плиткорез для кафеля")
      if (!parsed.isOutOfScope && effSemTokens.length >= 2 && effSemTokens.length <= 5) {
        const candidates = retrieveCategoryHeadOr(effSemTokens, false);
        const subject = subjectOf(parsed.searchText, effSemTokens);
        const named = relation.test(parsed.searchText) ? candidates.filter(({ c }) =>
          c.kind !== "subgroup" && stemKey(c.label) === subject) : [];
        const headCats = named.length ? named : candidates;
        // Guard against dropping critical semantic modifiers / idioms in head-OR fallback
        const criticalGuard =
          /(?:^|\s)жидк\S*\s+гвозд/i.test(parsed.searchText) ||
          /(?:^|\s)варочн\S*\s+(?:поверхност|панел)/i.test(parsed.searchText) ||
          /(?:^|\s)плитк\S*\s+для\s+ванн/i.test(parsed.searchText) ||
          explicitToolPurpose;
        const guardedHeadCats = criticalGuard ? [] : (
          /телевиз|\btv\b|\bтв\b/i.test(parsed.searchText) && /розетк/i.test(parsed.searchText)
            ? (() => {
                const tvExact = headCats.filter(({ c }) => /(?:^|[^а-яa-z0-9])(?:тв|tv)(?=$|[^а-яa-z0-9])|телевиз/i.test(c.label || ""));
                return tvExact.length ? tvExact : headCats.filter(({ c }) => /интернет/i.test(c.label || ""));
              })()
            : headCats
        );
        if (guardedHeadCats.length) {
          const items = dedupItems(guardedHeadCats.map(x => stripItem(x.c)));
          return {
            type: "suggestions",
            total: items.length,
            items: items.slice(0, limit),
            notice: `Показаны подходящие категории по «${parsed.raw}»`,
            matchTier: "catalog_head_or",
          };
        }
      }

      // Layout swap recovery (EN -> RU) if original was pure Latin and yielded NO catalog match
      if (parsed.layoutNorm && parsed.layoutNorm !== qNorm) {
        const altDeptIds = resolveDepartmentIds(parsed.layoutNorm);
        if (altDeptIds.length) {
          const items = dedupItems(altDeptIds.flatMap(id => listSubgroups(id))).map(stripItem);
          return {
            type: "suggestions",
            total: items.length,
            items: items.slice(0, limit),
            corrected: parsed.layoutCandidate,
            notice: `Показаны результаты для «${parsed.layoutCandidate}»`,
            matchTier: "layout_department",
          };
        }
        const altDirect = retrieveCategories(parsed.layoutNorm, false);
        if (altDirect.length) {
          const items = dedupItems(altDirect.map(x => stripItem(x.c)));
          return {
            type: "suggestions",
            total: items.length,
            items: items.slice(0, limit),
            corrected: parsed.layoutCandidate,
            notice: `Показаны результаты для «${parsed.layoutCandidate}»`,
            matchTier: "layout_catalog",
          };
        }
        const altSku = skuMs.search(parsed.layoutNorm, { prefix: true, fuzzy: false, combineWith: "AND" }).slice(0, 600);
        if (altSku.length) {
          const groups = dynamicGroupFromSkus(altSku.map(r => r.id), parsed.layoutCandidate, Math.max(limit, 12));
          if (groups.length) {
            return {
              type: "suggestions",
              total: groups.length,
              items: groups.slice(0, limit).map(stripItem),
              corrected: parsed.layoutCandidate,
              notice: `Показаны результаты для «${parsed.layoutCandidate}»`,
              matchTier: "layout_sku",
            };
          }
        }
        // Check layout-swapped typo recovery on categories/dictionary before service fuzzy
        const altTypo = findTypoCandidates(parsed.layoutNorm);
        if (altTypo.length) {
          const altIds = [...new Set(altTypo.flatMap(h => h.ids))];
          const items = dedupItems(altIds.map(id => byId.get(id)).filter(Boolean)).map(stripItem);
          if (items.length) {
            return {
              type: "suggestions",
              total: items.length,
              items: items.slice(0, limit),
              corrected: altTypo[0].term,
              notice: `Показаны результаты для «${altTypo[0].term}»`,
              matchTier: "layout_typo",
            };
          }
        }
      }

      // Known-concept anti-hijack guard: if a single-word query is a known standalone product concept
      // (e.g. "ацетон", "керосин", "скипидар") and had ZERO direct/dictionary/SKU matches, return an
      // honest empty result instead of hijacking with unrelated fuzzy collection names like "Абетоне".
      const singleKnownConcept = effSemTokens.length === 1 && !parsed.constraints.length && isKnownProductConcept(effSemTokens[0]);
      if (singleKnownConcept) {
        return { type: "suggestions", total: 0, items: [], matchTier: "none" };
      }

      const typo = typoResult(qNorm, svcMatch, limit);
      if (typo) return typo;

      // Fuzzy SERVICE fallback ONLY when NO exact/stem/dict/SKU/typo catalog match exists!
      // (e.g., "каса" -> Кассы, "туолет" -> Туалет, "даставка" -> Доставка, "ливт" -> Лифт)
      if (svcMatch.fuzzy.length && !parsed.hasProductModifier) {
        const items = svcMatch.fuzzy.map(s => ({ ...s, serviceIntent: true }));
        return {
          type: "suggestions",
          total: items.length,
          items: items.slice(0, limit),
          corrected: items[0].name,
          notice: `Показан сервис «${items[0].name}»`,
          matchTier: "service_fuzzy",
        };
      }

      // Stage B1: Fuzzy category retrieval
      let fuzzyCats = retrieveCategories(effSearch, true);
      if (!fuzzyCats.length && effSemTokens.length >= 2) {
        fuzzyCats = retrieveCategoryHeadOr(effSemTokens, true);
      }
      if (fuzzyCats.length) {
        const items = dedupItems(fuzzyCats.map(x => stripItem(x.c)));
        return {
          type: "suggestions",
          total: items.length,
          items: items.slice(0, limit),
          corrected: items[0].label,
          notice: `Показаны ближайшие категории для «${parsed.raw}»`,
          matchTier: "catalog_fuzzy",
        };
      }
      // For long single-word 2-char typos (len >= 8), also scan dictionary & category words at dist <= 2
      if (!qNorm.includes(" ") && qNorm.length >= 8) {
        const d2Hits = [];
        for (let len = qNorm.length - 2; len <= qNorm.length + 2; len++) {
          for (const t of catWordByLen.get(len) || []) {
            if (dist(qNorm, t) <= 2) d2Hits.push({ term: t, ids: catWordToIds.get(t) || [] });
          }
          for (const t of dictByLen.get(len) || []) {
            if (dist(qNorm, t) <= 2) d2Hits.push({ term: t, ids: dictExact.get(t)?.ids || [] });
          }
        }
        if (d2Hits.length) {
          const ids = [...new Set(d2Hits.flatMap(h => h.ids))];
          const items = dedupItems(ids.map(id => byId.get(id)).filter(Boolean)).map(stripItem);
          if (items.length) {
            return {
              type: "suggestions",
              total: items.length,
              items: items.slice(0, limit),
              corrected: d2Hits[0].term,
              notice: `Показаны результаты для «${d2Hits[0].term}»`,
              matchTier: "typo_dist2",
            };
          }
        }
      }

      // If multi-word query had no direct category or SKU hit, try repairing dist-1 typo tokens
      if (!parsed.constraints.length && parsed.semanticTokens.length >= 2) {
        const typoRep = repairTypoTokens(parsed.semanticTokens);
        if (typoRep.changed) {
          const repStr = typoRep.tokens.join(" ");
          const repDirect = retrieveCategories(repStr, false);
          if (repDirect.length) {
            const items = dedupItems(repDirect.map(x => stripItem(x.c)));
            return {
              type: "suggestions", total: items.length, items: items.slice(0, limit),
              corrected: repStr, notice: `Показаны результаты для «${repStr}»`, matchTier: "typo_multi_catalog",
            };
          }
          const repSkus = skuMs.search(repStr, { prefix: term => term.length >= 4, fuzzy: false, combineWith: "AND" }).slice(0, 600);
          if (repSkus.length) {
            const sm = new Map(repSkus.map(r => [r.id, r.score]));
            const groups = dynamicGroupFromSkus(repSkus.map(r => r.id), repStr, Math.max(limit, 12), sm);
            if (groups.length) {
              return {
                type: "suggestions", total: groups.length, matchedSkuCount: repSkus.length,
                items: groups.slice(0, limit).map(stripItem),
                corrected: repStr, notice: `Показаны результаты для «${repStr}»`, matchTier: "typo_multi_sku",
              };
            }
          }
          const repHead = retrieveCategoryHeadOr(typoRep.tokens, false);
          if (repHead.length) {
            const items = dedupItems(repHead.map(x => stripItem(x.c)));
            return {
              type: "suggestions", total: items.length, items: items.slice(0, limit),
              corrected: repStr, notice: `Показаны результаты для «${repStr}»`, matchTier: "typo_multi_head",
            };
          }
          const repOr = searchSkusNatural(typoRep.tokens, false, 0.5, subjectOf(repStr, typoRep.tokens));
          if (repOr.length) {
            const sm = new Map(repOr.map(r => [r.id, r.score]));
            const groups = dynamicGroupFromSkus(repOr.map(r => r.id), repStr, Math.max(limit, 12), sm);
            if (groups.length) {
              return {
                type: "suggestions", total: groups.length, matchedSkuCount: repOr.length,
                items: groups.slice(0, limit).map(stripItem),
                corrected: repStr, notice: `Показаны результаты для «${repStr}»`, matchTier: "typo_multi_partial",
              };
            }
          }
        }
      }

      // Stage B2: Fuzzy SKU AND (strictly gated against unrelated consonant swaps & collection names)
      let fuzzySkus = skuMs.search(effSearch, {
        prefix: term => term.length >= 4,
        fuzzy: term => fuzzyMaxFor(term),
        combineWith: "AND",
      }).slice(0, 600);
      if (effSemTokens.length === 1 && fuzzySkus.length) {
        const fq = norm(effSemTokens[0]);
        fuzzySkus = fuzzySkus.filter(r => {
          const e = exact[r.id];
          if (!e) return false;
          const expanded = BuyerNaming?.expandErpTitle
            ? BuyerNaming.expandErpTitle(e[0], e[1], erpAbbrev)
            : cleanTitleForIndex(e[0]).toLowerCase().replace(/ё/g, "е");
          const rawToks = expanded.split(/[\s,;()]+/).filter(Boolean);
          // Require plausible typo match inside first 2 non-brand/non-code tokens (not behind model code like L805)
          let checked = 0;
          for (const rawTok of rawToks) {
            const ct = norm(rawTok);
            if (!ct || ct.length < 3 || QueryParser.STOP_WORDS.has(ct) || knownBrands.has(ct)) continue;
            // Alphanumeric model/collection prefix (e.g. "l805") means following token is a decor/collection name
            if (/[a-z]\d|\d[a-z]/i.test(rawTok)) return false;
            if (checked >= 2) return false;
            checked++;
            if (isPlausibleTypo(fq, ct)) return true;
          }
          return false;
        });
      }
      if (fuzzySkus.length) {
        const scoreMap = new Map(fuzzySkus.map(r => [r.id, r.score]));
        const groups = dynamicGroupFromSkus(fuzzySkus.map(r => r.id), parsed.raw, Math.max(limit, 12), scoreMap);
        if (groups.length) {
          const items = finalizeSemanticGroups(groups.map(stripItem)).slice(0, limit);
          return {
            type: "suggestions",
            total: items.length,
            items,
            notice: `Показаны ближайшие совпадения для «${parsed.raw}»`,
            matchTier: "sku_fuzzy",
          };
        }
      }

      // Stage B3: Multi-word fuzzy BM25 OR (fixes natural descriptive queries with typos!)
      if (effSemTokens.length >= 2) {
        const natHead = subjectOf(parsed.searchText, effSemTokens);
        const natHeadWord = effSemTokens.find(w => processTerm(w) === natHead);
        const natKnownHead = natHeadWord && (tokenExistsInIndex(natHeadWord) || knownStem(natHead));
        const fuzzyNat = natKnownHead ? searchSkusNatural(effSemTokens, true, 0.5, natHead) : [];
        if (fuzzyNat.length) {
          const scoreMap = new Map(fuzzyNat.map(r => [r.id, r.score]));
          const groups = dynamicGroupFromSkus(fuzzyNat.map(r => r.id), parsed.raw, Math.max(limit, 12), scoreMap);
          if (groups.length) {
            return {
              type: "suggestions",
              total: groups.length,
              matchedSkuCount: fuzzyNat.length,
              items: groups.slice(0, limit).map(stripItem),
              notice: `Показаны ближайшие совпадения для «${parsed.raw}»`,
              matchTier: "sku_fuzzy_natural",
            };
          }
        }
      }

      if (!parsed.constraints.length && parsed.purposeHeadTokens.length === 1) {
        const head = parsed.purposeHeadTokens[0];
        const hits = skuMs.search(head, { prefix: false, fuzzy: false }).slice(0, 500);
        const titleHits = hits.filter(r => tokens(cleanTitleForIndex(exact[r.id]?.[0])).slice(0, 2)
          .some(t => processTerm(t) === processTerm(head)));
        if (titleHits.length) {
          const scores = new Map(titleHits.map(r => [r.id, r.score]));
          const groups = dynamicGroupFromSkus(titleHits.map(r => r.id), parsed.raw, limit, scores);
          if (groups.length) return {
            type: "suggestions",
            total: groups.length,
            items: groups.map(stripItem),
            notice: "Найдены совпадения по названию. Уточните назначение перед выбором.",
            matchTier: "sku_purpose_head",
          };
        }
      }

      if (retryTranslit) {
        let changed = false;
        const alternative = parsed.mixedFixed.replace(/\b[a-z]{3,}\b/gi, word => {
          const lower = word.toLowerCase();
          const match = !knownBrands.has(lower) && translit.get(lower);
          if (match) changed = true;
          return match || word;
        });
        if (changed) {
          const corrected = search(alternative, limit, false);
          if (corrected.items?.length) return {
            ...corrected, corrected: alternative, matchTier: "translit_" + corrected.matchTier,
            notice: corrected.notice || `Показаны результаты для «${alternative}»`,
          };
        }
      }

      // Partial recovery requires a confirmed noun in the catalog or in the primary title.
      // Keep parameter/purpose relaxation visible and leave truly unsupported queries empty.
      if (parsed.semanticTokens.length >= 2 && !parsed.constraints.some(spec => spec.kind === "brand")) {
        // Never fall back from an idiom ("жидкие гвозди") to unrelated literal head ("гвозди строительные").
        if (/(?:^|\s)жидк\S*\s+гвозд/i.test(parsed.searchText)) {
          const glueCats = enrichedCats.filter(c => (c.count || 0) > 0 && c.dept === 11 &&
            /клей\s+монтажный|клей\s+универсальный|^клеи$/i.test(c.label || ""));
          if (glueCats.length) {
            const items = dedupItems(glueCats.map(stripItem)).slice(0, limit);
            return { type: "suggestions", total: items.length, items, matchTier: "catalog_direct" };
          }
          return { type: "suggestions", total: 0, items: [], matchTier: "none",
            notice: "Уточните запрос: монтажный клей («жидкие гвозди») находится в отделе «Краски»." };
        }
        const head = subjectOf(parsed.searchText, parsed.semanticTokens);
        const word = parsed.semanticTokens.find(token => processTerm(token) === head);
        const subjectFamilies = word ? familiesForSubject(word, head) : new Set();
        const context = parsed.semanticTokens.filter(token => token !== word && !isDescriptor(token));
        const corroboratedContext = !context.length || context.some(token => tokenExistsInIndex(token));
        const supported = word && !isDescriptor(word) && !GENERIC_HEAD_STOP.has(word) && corroboratedContext
          ? skuMs.search(word, { prefix: false, fuzzy: false }).filter(row => {
            if (!matchesSkuSubject(row.id, head, subjectFamilies)) return false;
            if (!context.length) return true;
            const evidence = new Set(stemPhrase(exact[row.id][0]));
            return context.some(token => evidence.has(processTerm(token)));
          }).slice(0, 120) : [];
        if (supported.length) {
          const candidates = dynamicGroupFromSkus(supported.map(row => row.id), parsed.raw, limit,
            new Map(supported.map(row => [row.id, row.score])), subjectFamilies.size ? subjectFamilies : null);
          if (candidates.length) return {
            type: "suggestions", total: candidates.length, items: candidates.map(stripItem),
            matchTier: "subject_partial", notice: `Показаны совпадения по «${word}». Уточните назначение и параметры.`,
            ...(parsed.constraints.length ? { relaxed: { dropped: parsed.constraints.map(spec => spec.raw), kept: word } } : {}),
          };
        }
      }

      // If the full description has no answer, find the primary item by its own title.
      // Any omitted purpose or attribute is visible in the result.
      if (parsed.semanticTokens.length >= 2 && !parsed.constraints.length) {
        const alternatives = {
          омывайка: "стеклоомывающая жидкость", "ложка для обуви": "рожок для обуви",
          кисточка: "кисть", эпоксидка: "эпоксидная затирка", скотч: "клейкая лента",
        };
        const replacement = parsed.searchText.replace(/ложка для обуви|[а-я]+/gi, word => alternatives[norm(word)] || word);
        if (replacement !== parsed.searchText) {
          const alternative = search(replacement, limit, false);
          if (alternative.items?.length && !alternative.items.some(item => item.serviceIntent)) return alternative;
        }
        const subject = subjectOf(parsed.searchText, parsed.semanticTokens);
        const word = parsed.semanticTokens.find(token => processTerm(token) === subject);
        const skipVerb = parsed.semanticTokens.length === 2 && /(?:ать|ить|еть)$/i.test(word) && !tokenExistsInIndex(word);
        const heads = skipVerb
          ? [parsed.semanticTokens[1]] : [word];
        for (const head of heads) {
          if (!head || isDescriptor(head) || GENERIC_HEAD_STOP.has(head)) continue;
          const anchor = processTerm(head);
          const qualifiers = parsed.semanticTokens.filter(token => token !== head && !isDescriptor(token) &&
            !GENERIC_HEAD_STOP.has(token)).map(processTerm).filter(Boolean);
          const hits = skuMs.search(head, { prefix: false, fuzzy: false }).filter(row => {
            if (titleHeads.get(row.id) !== anchor) return false;
            if (skipVerb) return true;
            const subgroup = subgroupByDeptCode.get(`${exact[row.id][1]}:${skuSubgroups[row.id]}`);
            const context = new Set(stemPhrase(`${exact[row.id][0]} ${subgroup?.label || ""}`));
            return qualifiers.length ? qualifiers.some(term => term.length >= 3 && context.has(term)) :
              parsed.semanticTokens.some(token => GENERIC_HEAD_STOP.has(token));
          });
          if (!hits.length) continue;
          const groups = dynamicGroupFromSkus(hits.map(row => row.id), parsed.raw, limit,
            new Map(hits.map(row => [row.id, row.score])), familiesForSubject(head, anchor));
          if (groups.length) return {
            type: "suggestions", total: groups.length, items: groups.map(stripItem),
            matchTier: "confirmed_subject", notice: `Найдены товары по «${head}». Уточните назначение и параметры.`,
          };
        }
      }

      return { type: "suggestions", total: 0, items: [], matchTier: "none" };
    }

    function select(id) {
      return byId.get(id) || dynamicById.get(id) || splitOriginals.get(id) || null;
    }

    function findProducts(query, limit = 8, dept = null, subgroup = null) {
      const parsed = parseQuery(query, knownBrands);
      const { matched } = findSkusWithConstraints(parsed.semanticTokens, parsed.constraints, false);
      const filtered = matched.filter(sku => {
        const e = exact[sku];
        if (!e) return false;
        if (dept !== null && e[1] !== dept) return false;
        if (subgroup !== null && skuSubgroups[sku] !== subgroup) return false;
        return true;
      });
      return { type: "products", total: filtered.length, items: filtered.slice(0, limit).map(sku => makeProduct(sku, exact[sku])) };
    }

    function findCatalogGroups(query, limit = 8) {
      const parsed = parseQuery(query, knownBrands);
      const { matched } = findSkusWithConstraints(parsed.semanticTokens, parsed.constraints, false);
      const groups = dynamicGroupFromSkus(matched, parsed.raw, limit);
      return { type: "catalog_groups", total: groups.length, matchedSkuCount: matched.length, items: groups };
    }

    function getPeripheryAreas(dept) {
      return periphery?.departmentAreas?.[dept] || [];
    }

    return {
      search,
      traceSearch,
      matchServices,
      setServices,
      select,
      findProducts,
      findCatalogGroups,
      listSubgroups,
      getPeripheryAreas,
      _debug: {
        skuMs, categoryMs, processTerm, byId, dictExact, catExactName,
        categoryCount: categoryMs.documentCount,
        skuCount: skuMs.documentCount,
        dictTermCount: dictExact.size,
        brandCount: knownBrands.size,
        lemmaMapCount: Object.keys(lemmaMap).length,
        erpAbbrevCount: Object.keys(erpAbbrev).length,
        brandTranslitCount: Object.keys(brandTranslit).length,
        searchFamilyEnrichedCount: restoredFamilies.size,
      },
    };
  }

  return { create, norm, tokens, dist, chooseNavigation, chooseGroupNavigation };
});
