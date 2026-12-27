import { isObject, resolveRef, type ApiModel, type JsonObject } from '@specbench/core';

// JSON Schema keywords grouped by what they hold.
const ONE_SCHEMA = new Set(['items', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains', 'propertyNames', 'unevaluatedProperties', 'unevaluatedItems']);
const SCHEMA_LIST = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
const SCHEMA_MAP = new Set(['properties', 'patternProperties', 'dependentSchemas']);
// OpenAPI extras that mean nothing to a JSON Schema validator and only cost the agent tokens.
const DROPPED = new Set(['nullable', 'example', 'xml', 'externalDocs', 'discriminator']);

/**
 * Turns schemas from the spec into standard JSON Schema for one tool.
 * Shared schemas are copied into `defs` once and pointed to, so self-referencing ones work.
 */
export class SchemaConverter {
  readonly defs: Record<string, unknown> = {};
  private readonly defNames = new Map<string, string>();
  private readonly document: JsonObject;
  private readonly is30: boolean;

  constructor(api: ApiModel) {
    this.document = api.document;
    this.is30 = api.openapiVersion.startsWith('3.0');
  }

  convert(schema: unknown): unknown {
    if (!isObject(schema)) return schema; // 3.1 allows true and false as schemas
    if (typeof schema.$ref === 'string') {
      const { $ref, ...siblings } = schema;
      const pointer = { $ref: this.define($ref as string) };
      // 3.0 ignores anything written next to a $ref. A description is still worth showing to the agent.
      if (!this.is30) return { ...(this.convert(siblings) as JsonObject), ...pointer };
      return typeof siblings.description === 'string' ? { description: siblings.description, ...pointer } : pointer;
    }

    const result: JsonObject = {};
    for (const [key, value] of Object.entries(schema)) {
      if (DROPPED.has(key) || key.startsWith('x-')) continue;
      if (ONE_SCHEMA.has(key)) result[key] = this.convert(value);
      else if (SCHEMA_LIST.has(key) && Array.isArray(value)) result[key] = value.map((item) => this.convert(item));
      else if (SCHEMA_MAP.has(key) && isObject(value)) {
        result[key] = Object.fromEntries(Object.entries(value).map(([name, item]) => [name, this.convert(item)]));
      } else result[key] = value;
    }
    return this.is30 ? modernize(result, schema.nullable === true) : result;
  }

  private define(ref: string): string {
    let name = this.defNames.get(ref);
    if (!name) {
      name = uniqueName((ref.split('/').at(-1) ?? 'schema').replace(/[^\w.-]/g, '_'), (taken) => taken in this.defs);
      this.defNames.set(ref, name);
      this.defs[name] = {}; // reserved before converting, in case the schema refers to itself
      this.defs[name] = this.convert(resolveOne(this.document, ref));
    }
    return `#/$defs/${name}`;
  }
}

function resolveOne(document: JsonObject, ref: string): JsonObject {
  return resolveRef(document, { $ref: ref });
}

/** Rewrites the two things OpenAPI 3.0 spells differently from JSON Schema. */
function modernize(schema: JsonObject, nullable: boolean): JsonObject {
  for (const [exclusive, limit] of [['exclusiveMinimum', 'minimum'], ['exclusiveMaximum', 'maximum']] as const) {
    if (schema[exclusive] === true && limit in schema) {
      schema[exclusive] = schema[limit];
      delete schema[limit];
    } else if (typeof schema[exclusive] === 'boolean') delete schema[exclusive];
  }
  if (!nullable) return schema;
  const { description, ...rest } = schema;
  const eitherOr = { anyOf: [rest, { type: 'null' }] };
  if (typeof schema.type !== 'string') return description === undefined ? eitherOr : { description, ...eitherOr };
  if (Array.isArray(schema.enum) && !schema.enum.includes(null)) schema.enum = [...schema.enum, null];
  return { ...schema, type: [schema.type, 'null'] };
}

/** Adds _2, _3 and so on until the name is free. */
export function uniqueName(name: string, isTaken: (name: string) => boolean, maxLength = Infinity): string {
  let candidate = name.slice(0, maxLength);
  for (let count = 2; isTaken(candidate); count++) {
    const suffix = `_${count}`;
    candidate = name.slice(0, maxLength - suffix.length) + suffix;
  }
  return candidate;
}
