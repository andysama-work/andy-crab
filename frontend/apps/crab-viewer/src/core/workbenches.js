import { lazy } from 'react';
const packs = import.meta.glob('../packs/*/workbench.js', { eager: true });
export const workbenches = new Map();
for (const pack of Object.values(packs)) {
  const screen = lazy(pack.load);
  for (const name of pack.routes) workbenches.set(name, screen);
}
