/** Prisma's unique-constraint violation (P2002), e.g. a name already taken. */
export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002';
}

/** Prisma's foreign-key violation (P2003), e.g. archiving a session whose quiz was deleted. */
export function isForeignKeyViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2003';
}
