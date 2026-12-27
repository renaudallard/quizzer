/* Brings a draft together with the set it started from, when another tab has
   changed that set meanwhile. */

/* The fields of draft, among those named, that differ from base. */
export function changes(base, draft, fields) {
  return Object.fromEntries(fields
    .filter((field) => JSON.stringify(draft[field]) !== JSON.stringify(base[field]))
    .map((field) => [field, draft[field]]));
}

/* mine and theirs are two lists changed from base, whose items are known by
   their id. An item added or removed on either side is added or removed. One
   changed on both takes each field of mine that changed over theirs, and one
   removed there stays if it was changed here. The order is mine if it was
   changed here, or else theirs, and what only the other list holds follows
   the item it came after there. within(old, here, there) gives the fields
   of an item held by the three that are brought together deeper. */
export function mergeLists(base, mine, theirs, fields, within = () => ({})) {
  const byId = (list) => new Map(list.map((item) => [item.id, item]));
  const before = byId(base);
  const here = byId(mine);
  const there = byId(theirs);

  const kept = new Map();
  for (const item of mine) {
    const old = before.get(item.id);
    const other = there.get(item.id);
    if (!old) {
      kept.set(item.id, item);
      continue;
    }
    const changed = changes(old, item, fields);
    if (other) kept.set(item.id, { ...other, ...changed, ...within(old, item, other) });
    else if (Object.keys(changed).length) kept.set(item.id, item);
  }
  for (const item of theirs) if (!before.has(item.id) && !kept.has(item.id)) kept.set(item.id, item);

  const shared = (list) => list.map(({ id }) => id).filter((id) => before.has(id) && here.has(id)).join();
  const [first, second] = shared(mine) === shared(base) ? [theirs, mine] : [mine, theirs];
  const placed = new Set(first.map(({ id }) => id).filter((id) => kept.has(id)));
  const after = new Map();
  let last = '';
  for (const { id } of second) {
    if (placed.has(id)) last = id;
    else if (kept.has(id)) {
      if (!after.has(last)) after.set(last, []);
      after.get(last).push(id);
    }
  }
  return ['', ...placed].flatMap((id) => [id, ...(after.get(id) || [])])
    .filter(Boolean).map((id) => kept.get(id));
}
