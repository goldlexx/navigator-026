/* Presentation of the catalog engine. The original search contract stays available
   for the regression panel and stable category identifiers. */
self.BuyerSearch = {
  run(engine, query, departments) {
    const base = engine.search(query, 200);
    if (base.type.startsWith("exact")) return base;
    const term = NavigatorSearch.norm(query);
    const departmentIds = Object.entries(departments).filter(([, label]) =>
      NavigatorSearch.norm(label) === term).map(([id]) => Number(id));
    const semantic = base.type === "products" ? [] : base.items || [];
    const classified = term.length >= 3 && !departmentIds.length
      ? engine.findCatalogGroups(query, 150).items : [];
    const byDepartment = departmentIds.length
      ? departmentIds.flatMap(id => engine.listSubgroups(id)) : [];
    const candidates = departmentIds.length
      ? [...semantic.filter(item => departmentIds.includes(item.dept)), ...byDepartment]
      : [...semantic, ...classified, ...(semantic.length || classified.length ? [] : base.items || [])];
    const unique = new Map();
    for (const item of candidates) {
      const key = item.dept + "|" + NavigatorSearch.norm(item.label || item.name);
      if (!unique.has(key)) unique.set(key, item);
    }

    const groups = [...unique.values()];
    if (NavigatorSearch.tokens(term).length === 1 && semantic.length > 6 && !departmentIds.length) {
      const represented = new Set(groups.slice(0, 6).map(item => item.dept));
      const diverseIndex = groups.findIndex((item, index) => index >= 6 && index < semantic.length &&
        !represented.has(item.dept));
      if (diverseIndex !== -1) groups.splice(5, 0, ...groups.splice(diverseIndex, 1));
    }

    const items = groups.map(({id, name, label, dept, department, locations, otherLocations,
      expoLocations, peripheryLocations, navigation, kind}) => ({
      id, name, label, dept, department, locations, otherLocations, expoLocations,
      peripheryLocations, navigation, kind,
    }));
    return { type: "suggestions", total: items.length, items };
  },
};
