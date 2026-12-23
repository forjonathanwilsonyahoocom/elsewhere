import { Vec3, Quat } from './WorldModel';

export interface Occupies {
  kind: 'occupies';
  subject: string; // entity id that occupies
  object: string; // entity id being occupied
  position?: Vec3;
  rotation?: Quat;
}

export function isOccupies(value: unknown): value is Occupies {
  if (typeof value !== 'object' || value === null) return false;
  const o = value as { kind?: unknown; subject?: unknown; object?: unknown; position?: unknown; rotation?: unknown };
  return (
    o.kind === 'occupies' &&
    typeof o.subject === 'string' &&
    typeof o.object === 'string'
  );
}


export function occupancyKey(o: Occupies): string {
  return `occupies:${o.subject}:${o.object}`;
}
