const modes = new Set(['walk', 'learn', 'guide', 'structure', 'hardware', 'motion']);

export function readViewerLink() {
  const [name, query] = window.location.hash.slice(1).split('?');
  return { mode: modes.has(name) ? name : 'walk', params: new URLSearchParams(query) };
}

export function writeViewerLink(mode, fields = {}, push = false) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value != null && value !== '') params.set(key, value);
  }
  const hash = '#' + mode + (params.size ? '?' + params : '');
  if (window.location.hash !== hash) history[push ? 'pushState' : 'replaceState'](null, '', hash);
}
