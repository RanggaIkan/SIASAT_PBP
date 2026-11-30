const CONTROL_KEYS = new Set([
  'Backspace',
  'Delete',
  'Tab',
  'Enter',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

export function preventInvalidNumericKey(event, { allowDecimal = false } = {}) {
  if (event.ctrlKey || event.metaKey || event.altKey || CONTROL_KEYS.has(event.key)) return;

  const isDigit = /^[0-9]$/.test(event.key);
  const isDecimal = allowDecimal && event.key === '.' && !event.currentTarget.value.includes('.');
  if (!isDigit && !isDecimal) event.preventDefault();
}

export function preventInvalidNumericPaste(event, { allowDecimal = false } = {}) {
  const pasted = event.clipboardData?.getData('text') ?? '';
  const pattern = allowDecimal ? /^\d*(?:\.\d*)?$/ : /^\d*$/;

  if (!pattern.test(pasted)) event.preventDefault();
}
