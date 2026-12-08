import { packIds } from './manifest';
import { workbenches } from './workbenches';
import { modules } from './registry';
export function route() {
  const [hash, query] = location.hash.slice(1).split('?'),
    [prefix, id, mod] = hash.split('/');
  if (workbenches.has(prefix)) return { legacy: prefix };
  return {
    id: packIds.includes(id) ? id : packIds[0],
    mod: modules[mod] ? mod : 'structure-explorer',
    part: new URLSearchParams(query).get('part'),
    autoPlay: new URLSearchParams(query).get('play') === '1',
  };
}
export function href(id, mod, part) {
  return '#robot/' + encodeURIComponent(id) + '/' + mod + (part ? '?' + new URLSearchParams({ part }) : '');
}
