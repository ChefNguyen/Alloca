/** Read each page once for summaries computed from a complete, filtered result. */
export async function collectPages<T>(
  read: (page: number) => Promise<{ items: T[]; page: { totalPages: number } }>,
  isCurrent: () => boolean = () => true,
): Promise<T[]> {
  const first = await read(0);
  const items = [...first.items];
  for (let page = 1; page < first.page.totalPages && isCurrent(); page++) {
    const next = await read(page);
    items.push(...next.items);
  }
  return items;
}
