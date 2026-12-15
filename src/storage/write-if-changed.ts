/**
 * Writes only when the stored value differs. Storage writes are billed by size, and the poll
 * runs every five minutes over mostly unchanged data, so unchanged writes are skipped.
 */
export async function writeIfChanged<T>(
  read: () => Promise<T | undefined>,
  write: (v: T) => Promise<unknown>,
  value: T,
): Promise<boolean> {
  const current = await read();
  if (current !== undefined && JSON.stringify(current) === JSON.stringify(value)) return false;
  await write(value);
  return true;
}
