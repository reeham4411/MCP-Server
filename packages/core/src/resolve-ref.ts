import type { JsonObject } from './model.ts';

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Follows `$ref`s until it reaches a real object, for example
 * `{ $ref: '#/components/schemas/Pet' }` becomes the Pet schema.
 *
 * Only the outer object is resolved. `$ref`s nested inside stay as they are, because
 * a schema can refer to itself and expanding it fully would never end.
 */
export function resolveRef(document: JsonObject, value: unknown): JsonObject {
  const seen = new Set<string>();
  let current = value;
  while (isObject(current) && typeof current.$ref === 'string') {
    const ref = current.$ref;
    if (seen.has(ref)) throw new Error(`$ref points back to itself: ${ref}`);
    seen.add(ref);
    current = lookUp(document, ref);
  }
  if (!isObject(current)) {
    throw new Error(`Expected an object in the spec${seen.size ? ` at ${[...seen].at(-1)}` : ''}, got ${JSON.stringify(current)}`);
  }
  return current;
}

/** Finds what a pointer such as `#/components/schemas/Pet` points to. */
function lookUp(document: JsonObject, ref: string): unknown {
  if (ref !== '#' && !ref.startsWith('#/')) throw new Error(`Unsupported $ref: ${ref}`);
  let current: unknown = document;
  for (const part of ref.split('/').slice(1)) {
    // In a pointer, "/" inside a name is written "~1" and "~" is written "~0".
    const key = decodeURIComponent(part).replaceAll('~1', '/').replaceAll('~0', '~');
    const found = typeof current === 'object' && current !== null && Object.hasOwn(current, key);
    if (!found) throw new Error(`$ref points to something that does not exist: ${ref}`);
    current = (current as JsonObject)[key];
  }
  return current;
}
