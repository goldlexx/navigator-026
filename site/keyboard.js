'use strict';

const touchKeyboard = (() => {
  const LAYOUTS = {
    ru: [
      ['й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ъ'],
      ['ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'э', 'ё'],
      ['я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю', {act: 'back', label: '⌫', wide: 1.7}],
      [
        {act: 'mode', target: 'num', label: '123', wide: 1.4},
        {act: 'mode', target: 'en', label: 'ABC', wide: 1.4},
        {act: 'space', label: 'Пробел', wide: 4.5},
        {act: 'clear', label: 'Очистить', wide: 1.8},
        {act: 'submit', label: 'Найти', accent: true, wide: 2.1},
      ],
    ],
    en: [
      ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
      ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '-'],
      ['z', 'x', 'c', 'v', 'b', 'n', 'm', '.', {act: 'back', label: '⌫', wide: 1.8}],
      [
        {act: 'mode', target: 'ru', label: 'АБВ', wide: 1.5},
        {act: 'mode', target: 'num', label: '123', wide: 1.4},
        {act: 'space', label: 'Пробел', wide: 4.0},
        {act: 'clear', label: 'Очистить', wide: 1.7},
        {act: 'submit', label: 'Найти', accent: true, wide: 2.1},
      ],
    ],
    num: [
      ['1', '2', '3', '4', '5'],
      ['6', '7', '8', '9', '0'],
      ['/', '-', '.', {act: 'clear', label: 'Очистить', wide: 1.4}, {act: 'back', label: '⌫', wide: 1.4}],
      [
        {act: 'mode', target: 'ru', label: 'АБВ', wide: 1.4},
        {act: 'mode', target: 'en', label: 'ABC', wide: 1.4},
        {act: 'space', label: 'Пробел', wide: 2.0},
        {act: 'submit', label: 'Найти артикул', accent: true, wide: 2.4},
      ],
    ],
  };

  let container = null;
  let input = null;
  let onSubmit = null;
  let onActivity = null;
  let onHide = null;
  let mode = 'ru';

  function insertText(txt) {
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const next = input.value.slice(0, start) + txt + input.value.slice(end);
    input.value = next.slice(0, input.maxLength);
    const pos = Math.min(input.value.length, start + txt.length);
    input.focus({preventScroll: true});
    input.setSelectionRange(pos, pos);
    input.dispatchEvent(new Event('input', {bubbles: true}));
  }

  function backspace() {
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    if (start === 0 && end === 0) return;
    const from = start === end ? Math.max(0, start - 1) : start;
    input.value = input.value.slice(0, from) + input.value.slice(end);
    input.focus({preventScroll: true});
    input.setSelectionRange(from, from);
    input.dispatchEvent(new Event('input', {bubbles: true}));
  }

  function clearInput() {
    if (!input) return;
    input.value = '';
    input.focus({preventScroll: true});
    input.dispatchEvent(new Event('input', {bubbles: true}));
  }

  function triggerKey(key) {
    onActivity?.();
    if (key.char) insertText(key.char);
    else if (key.act === 'space') insertText(' ');
    else if (key.act === 'back') backspace();
    else if (key.act === 'clear') clearInput();
    else if (key.act === 'mode') {
      mode = key.target;
      render();
      container.querySelector(".kb-key")?.focus({ preventScroll: true });
    } else if (key.act === 'submit') {
      hide();
      onSubmit?.();
    }
  }

  function render() {
    if (!container) return;
    container.replaceChildren();

    const header = document.createElement('div');
    header.className = 'kb-head';
    const title = document.createElement('span');
    title.className = 'kb-title';
    title.textContent = mode === 'num' ? 'Цифровая клавиатура (артикулы и размеры)' : 'Экранная клавиатура';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'kb-close';
    closeBtn.textContent = 'Скрыть ✕';
    closeBtn.addEventListener('click', () => { hide(); input.focus(); });
    header.append(title, closeBtn);
    container.append(header);

    const grid = document.createElement('div');
    grid.className = 'kb-rows' + (mode === 'num' ? ' kb-num' : '');

    for (const row of LAYOUTS[mode]) {
      const rEl = document.createElement('div');
      rEl.className = 'kb-row';
      for (const item of row) {
        const key = typeof item === 'string' ? {char: item, label: item} : item;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'kb-key' + (key.accent ? ' kb-key-accent' : key.act ? ' kb-key-fn' : '');
        if (key.wide) btn.style.flexGrow = String(key.wide);
        btn.textContent = key.label;
        if (key.act === 'back') btn.setAttribute('aria-label', 'Удалить символ');
        btn.addEventListener('mousedown', event => event.preventDefault());
        btn.addEventListener('click', () => triggerKey(key));
        rEl.append(btn);
      }
      grid.append(rEl);
    }
    container.append(grid);
  }

  function show() {
    if (!container) return;
    render();
    container.hidden = false;
    onActivity?.();
  }

  function hide() {
    if (!container) return;
    container.hidden = true;
    onHide?.();
  }

  function toggle() {
    if (!container) return;
    if (container.hidden) show();
    else hide();
  }

  function isOpen() {
    return Boolean(container && !container.hidden);
  }

  return {
    init(el, inputEl, submitFn, activityFn, hideFn) {
      container = el;
      input = inputEl;
      onSubmit = submitFn;
      onActivity = activityFn;
      onHide = hideFn;
      render();
    },
    show,
    hide,
    reset() {
      mode = 'ru';
      hide();
    },
    toggle,
    isOpen,
  };
})();
