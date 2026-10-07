/** Invalidates earlier responses when a selection or request changes. */
export function createLatestRequest() {
 let version = 0;
 let selected = '';
 return {
  select(id: string) { selected = id; version++; },
  begin(id: string) { selected = id; const requestVersion = ++version; return () => requestVersion === version && id === selected; },
  invalidate() { version++; },
 };
}
