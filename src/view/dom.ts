const cache = new Map<string, HTMLElement>();

export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  let el = cache.get(id);
  if (!el) {
    el = document.getElementById(id) ?? undefined;
    if (!el) throw new Error(`#${id} がありません`);
    cache.set(id, el);
  }
  return el as T;
}

/** 変わったときだけ書き換える */
export function setText(id: string, text: string): void {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}
