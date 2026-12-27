import { isObject, resolveRef, type ApiModel, type JsonObject, type Operation, type Parameter } from '@specbench/core';
import { SchemaConverter, uniqueName } from './input-schema.ts';

/** A tool made from one operation. */
export interface GeneratedTool {
  name: string;
  description: string;
  inputSchema: JsonObject;
  operation: Operation;
  /** Where each tool input goes in the request. */
  inputs: Record<string, InputTarget>;
  body?: BodyPlan;
}

export type InputTarget =
  | { kind: 'parameter'; parameter: Parameter }
  | { kind: 'body-field'; field: string }
  | { kind: 'whole-body' };

export interface BodyPlan {
  mediaType: string;
  required: boolean;
}

export interface SkippedOperation {
  operation: Operation;
  reason: string;
}

const MAX_NAME_LENGTH = 64; // the longest tool name that common AI clients accept

/** Makes one tool per operation. Operations it cannot call yet are listed in `skipped`, not hidden. */
export function buildTools(api: ApiModel): { tools: GeneratedTool[]; skipped: SkippedOperation[] } {
  const tools: GeneratedTool[] = [];
  const skipped: SkippedOperation[] = [];
  const names = new Set<string>();

  for (const operation of api.operations) {
    const bodyTypes = Object.keys(operation.requestBody?.content ?? {});
    const mediaType = pickMediaType(bodyTypes);
    if (bodyTypes.length > 0 && !mediaType) {
      skipped.push({ operation, reason: `cannot send a ${bodyTypes.join(' or ')} body yet` });
      continue;
    }
    const name = uniqueName(baseName(operation), (taken) => names.has(taken), MAX_NAME_LENGTH);
    names.add(name);
    tools.push({ name, description: describe(operation), operation, ...buildInputs(api, operation, mediaType) });
  }
  return { tools, skipped };
}

function baseName({ operationId, method, path }: Operation): string {
  const clean = (text: string) => text.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return clean(operationId ?? '') || clean(method + path);
}

function describe({ summary, description, method, path, deprecated }: Operation): string {
  const parts = [summary, description === summary ? undefined : description].filter(Boolean);
  const text = parts.join('\n\n') || `${method.toUpperCase()} ${path}`;
  return deprecated ? `Deprecated. ${text}` : text;
}

export const isJson = (mediaType: string) => /^application\/([\w.-]+\+)?json\b/i.test(mediaType);
export const isForm = (mediaType: string) => /^application\/x-www-form-urlencoded\b/i.test(mediaType);

function pickMediaType(types: string[]): string | undefined {
  return types.find(isJson) ?? types.find(isForm) ?? types.find((type) => /^text\//i.test(type));
}

/** Merges path, query, header and body inputs into the single flat object an agent fills in. */
function buildInputs(api: ApiModel, operation: Operation, mediaType: string | undefined) {
  const converter = new SchemaConverter(api);
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  const inputs: Record<string, InputTarget> = {};

  function add(name: string, prefix: string, schema: unknown, isRequired: boolean, target: InputTarget) {
    // Two places can use the same name, such as an id in both the path and the body.
    const wanted = Object.hasOwn(inputs, name) ? `${prefix}_${name}` : name;
    const key = uniqueName(wanted, (taken) => Object.hasOwn(inputs, taken));
    properties[key] = schema;
    inputs[key] = target;
    if (isRequired) required.push(key);
  }

  for (const parameter of operation.parameters) {
    const schema = withDescription(converter.convert(parameter.schema), parameter.description);
    add(parameter.name, parameter.location, schema, parameter.required, { kind: 'parameter', parameter });
  }

  let body: BodyPlan | undefined;
  if (operation.requestBody && mediaType) {
    const { required: bodyRequired, description, content } = operation.requestBody;
    const raw = content[mediaType] ?? {};
    body = { mediaType, required: bodyRequired };
    const fields = flatFields(resolveRef(api.document, raw), bodyRequired);
    if (fields) {
      for (const [field, schema, isRequired] of fields) {
        add(field, 'body', converter.convert(schema), isRequired, { kind: 'body-field', field });
      }
    } else {
      add('body', 'request', withDescription(converter.convert(raw), description), bodyRequired, { kind: 'whole-body' });
    }
  }

  const inputSchema: JsonObject = {
    type: 'object',
    properties,
    ...(required.length > 0 && { required }),
    additionalProperties: false, // so an input the agent made up is reported, not silently ignored
    ...(Object.keys(converter.defs).length > 0 && { $defs: converter.defs }),
  };
  return { inputSchema, inputs, body };
}

const FLAT_KEYS = new Set(['type', 'properties', 'required', 'title', 'description', 'example', 'examples', 'externalDocs', 'xml']);

/**
 * The body's fields, when they can sit next to the other inputs without changing the rules.
 * Anything with extra rules (oneOf, extra fields allowed, and so on) stays whole as one "body" input.
 */
function flatFields(schema: JsonObject, bodyRequired: boolean): [name: string, schema: unknown, required: boolean][] | undefined {
  if (!isObject(schema.properties)) return undefined;
  const hasExtraRules = Object.entries(schema).some(
    ([key, value]) => !FLAT_KEYS.has(key) && !key.startsWith('x-') && !(key === 'additionalProperties' && value === false),
  );
  if (hasExtraRules) return undefined;
  const required = Array.isArray(schema.required) ? schema.required : [];
  if (required.length > 0 && !bodyRequired) return undefined; // "all of these or nothing" cannot be said in a flat list
  return Object.entries(schema.properties)
    .filter(([, field]) => !(isObject(field) && field.readOnly === true)) // set by the API, never sent
    .map(([name, field]) => [name, field, required.includes(name)]);
}

function withDescription(schema: unknown, description: string | undefined): unknown {
  return description && isObject(schema) ? { ...schema, description } : schema;
}
