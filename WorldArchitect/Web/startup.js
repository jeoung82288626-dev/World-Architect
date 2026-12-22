import { openLibrary } from './store.js';
import { canWarmMap, warmMap } from './map-image.js';

// This small entry point runs before the rest of the editor's module graph.
// Start the normal IndexedDB read once and overlap it with loading the tools.
async function readShelf() {
  const worlds=await openLibrary();
  let first;
  for (const w of worlds) {
    if (!w.deleted && !w.readIssue && (!first || w.updated>first.updated)) first=w;
  }
  if (canWarmMap(first?.map)) warmMap(first.map);
  return worlds;
}

let startup=readShelf();
// The app consumes the original rejection and offers its normal retry button.
startup.catch(()=>{});

export function initialShelf() {
  const first=startup;
  startup=null;
  return first || readShelf();
}
