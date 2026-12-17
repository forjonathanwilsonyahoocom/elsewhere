/**
 * Relationship types between entities.
 *
 * These give the semantic world model its meaning. They are distinct from the
 * Three.js scene graph: a relationship is a *statement about meaning* (e.g.
 * "the lantern is visible from the garden"), not a rendered connection.
 */

export type Relationship =
  | { kind: 'contains'; subject: string; object: string }
  | { kind: 'adjacentTo'; subject: string; object: string }
  | { kind: 'connectedTo'; subject: string; object: string }
  | { kind: 'visibleFrom'; subject: string; object: string }
  | { kind: 'supports'; subject: string; object: string }
  | { kind: 'interactsWith'; subject: string; object: string };

export const RELATIONSHIP_KINDS = [
  'contains',
  'adjacentTo',
  'connectedTo',
  'visibleFrom',
  'supports',
  'interactsWith',
] as const;

export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

export function isRelationship(value: unknown): value is Relationship {
  if (typeof value !== 'object' || value === null) return false;
  const rel = value as { kind: unknown; subject: unknown; object: unknown };
  return (
    typeof rel.kind === 'string' &&
    (RELATIONSHIP_KINDS as readonly string[]).includes(rel.kind) &&
    typeof rel.subject === 'string' &&
    typeof rel.object === 'string'
  );
}

/**
 * Return a canonical, order-independent key for a relationship so that two
 * relationships that differ only in the order of subject/object are treated as
 * the same edge. This keeps lookups stable regardless of registration order.
 */
export function relationshipKey(rel: Relationship): string {
  const a = rel.subject;
  const b = rel.object;
  // For symmetric kinds (e.g., 'adjacentTo'), ensure order independence by sorting subjects/objects
  if (rel.kind === 'adjacentTo') {
    const sortedSubjects = [a, b].sort();
    return `${rel.kind}:${sortedSubjects[0]}:${sortedSubjects[1]}`;
  }
  return rel.kind === 'contains' || rel.kind === 'supports'
    ? `${rel.kind}:${a}->${b}`
    : `${rel.kind}:${a}:${b}`;
}
