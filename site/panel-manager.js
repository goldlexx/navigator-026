/* Centralized interactive UI panel state manager for Navigator 026.
 * Prevents overlapping panels (suggestions, services, result card, keyboard, dialogs)
 * across mobile, desktop, and kiosk modes.
 */
export function createPanelManager(refs) {
  const {
    list,
    servicesMenu,
    panel,
    photoDialog,
    isMobile,
    getSheetState,
    setSheetState,
    closeChoices,
    hideKeyboard,
    onStateChange,
  } = refs;

  let activeSurface = "map"; // "map" | "suggestions" | "services" | "result" | "dialog"
  let resultAutoCollapsedBy = null; // "services" | "suggestions" | null

  function setActiveSurface(next) {
    activeSurface = next;
    document.body.dataset.activeSurface = next;
    onStateChange?.(next);
  }

  function collapseResultIfNeeded(reason) {
    if (!panel || panel.hidden) return;
    if (isMobile() && getSheetState() !== "collapsed") {
      resultAutoCollapsedBy = reason;
      setSheetState("collapsed");
    }
  }

  function restoreResultIfNeeded(reason) {
    if (resultAutoCollapsedBy !== reason) return;
    resultAutoCollapsedBy = null;
    if (panel && !panel.hidden && getSheetState() === "collapsed") {
      setSheetState("medium");
    }
  }

  function openServices() {
    if (list && !list.hidden) closeChoices();
    hideKeyboard?.();
    collapseResultIfNeeded("services");
    setActiveSurface("services");
  }

  function closeServices() {
    if (servicesMenu?.open) servicesMenu.open = false;
    restoreResultIfNeeded("services");
    if (panel && !panel.hidden) setActiveSurface("result");
    else setActiveSurface("map");
  }

  function openSuggestions() {
    if (servicesMenu?.open) servicesMenu.open = false;
    collapseResultIfNeeded("suggestions");
    setActiveSurface("suggestions");
  }

  function closeSuggestions() {
    restoreResultIfNeeded("suggestions");
    if (servicesMenu?.open) setActiveSurface("services");
    else if (panel && !panel.hidden) setActiveSurface("result");
    else setActiveSurface("map");
  }

  function openResult() {
    if (servicesMenu?.open) servicesMenu.open = false;
    if (list && !list.hidden) closeChoices();
    if (isMobile()) hideKeyboard?.();
    resultAutoCollapsedBy = null;
    setActiveSurface("result");
  }

  function closeResult() {
    resultAutoCollapsedBy = null;
    if (servicesMenu?.open) setActiveSurface("services");
    else if (list && !list.hidden) setActiveSurface("suggestions");
    else setActiveSurface("map");
  }

  function openDialog() {
    if (servicesMenu?.open) servicesMenu.open = false;
    if (list && !list.hidden) closeChoices();
    setActiveSurface("dialog");
  }

  function closeDialog() {
    if (panel && !panel.hidden) setActiveSurface("result");
    else setActiveSurface("map");
  }

  function getActiveSurface() {
    return activeSurface;
  }

  function reset() {
    resultAutoCollapsedBy = null;
    if (servicesMenu?.open) servicesMenu.open = false;
    if (photoDialog?.open) photoDialog.close();
    setActiveSurface("map");
  }

  return {
    openServices,
    closeServices,
    openSuggestions,
    closeSuggestions,
    openResult,
    closeResult,
    openDialog,
    closeDialog,
    getActiveSurface,
    reset,
  };
}
