import { resolveRef, type ApiModel, type JsonObject, type Operation } from '@specbench/core';
import { buildTools } from '@specbench/generator';

/** The parts of an API the page shows, in plain words. */
export interface ApiSummary {
  title: string;
  actions: Action[];
  tools: ToolSummary[];
  /** Actions no tool could be made for yet. */
  skipped: string[];
}

/** A tool our code made from one action. */
export interface ToolSummary {
  name: string;
  description: string;
  request: string;
  inputs: Input[];
}

export interface Action {
  title: string;
  method: string;
  path: string;
  group: string;
  inputs: Input[];
}

export interface Input {
  name: string;
  required: boolean;
  kind: string;
  description?: string;
}

export function summarize(api: ApiModel): ApiSummary {
  const { tools, skipped } = buildTools(api);
  return {
    title: api.title,
    actions: api.operations.map((operation) => ({
      title: operation.summary ?? operation.operationId ?? `${operation.method} ${operation.path}`,
      method: operation.method.toUpperCase(),
      path: operation.path,
      group: operation.tags[0] ?? 'other',
      inputs: [
        ...operation.parameters.map(({ name, required, description, schema }) => ({
          name,
          required,
          description,
          kind: kindOf(api.document, schema),
        })),
        ...bodyInputs(api, operation),
      ],
    })),
    tools: tools.map(({ name, description, operation, inputSchema }) => ({
      name,
      description,
      request: `${operation.method.toUpperCase()} ${operation.path}`,
      inputs: toolInputs(inputSchema),
    })),
    skipped: skipped.map(({ operation, reason }) => `${operation.summary ?? operation.path}: ${reason}`),
  };
}

function toolInputs(inputSchema: JsonObject): Input[] {
  const required = Array.isArray(inputSchema.required) ? inputSchema.required : [];
  return Object.entries(inputSchema.properties as Record<string, JsonObject>).map(([name, schema]) => ({
    name,
    required: required.includes(name),
    description: typeof schema.description === 'string' ? schema.description : undefined,
    kind: kindOf(inputSchema, schema),
  }));
}

/** Shows the fields of the request body, or one "body" entry when it is not a plain object. */
function bodyInputs(api: ApiModel, { requestBody }: Operation): Input[] {
  const raw = requestBody?.content['application/json'] ?? Object.values(requestBody?.content ?? {})[0];
  if (!requestBody || !raw) return [];
  const schema = resolveRef(api.document, raw);
  const fields = Object.entries((schema.properties ?? {}) as JsonObject);
  if (fields.length === 0) {
    return [{ name: 'body', required: requestBody.required, description: requestBody.description, kind: kindOf(api.document, raw) }];
  }
  const required = Array.isArray(schema.required) ? schema.required : [];
  return fields.map(([name, value]) => {
    const field = resolveRef(api.document, value);
    return {
      name,
      required: requestBody.required && required.includes(name),
      description: typeof field.description === 'string' ? field.description : undefined,
      kind: kindOf(api.document, field),
    };
  });
}

const KINDS: Record<string, string> = {
  string: 'text',
  integer: 'whole number',
  number: 'number',
  boolean: 'yes or no',
  array: 'list',
  object: 'group of fields',
};

function kindOf(document: JsonObject, raw: JsonObject): string {
  const schema = resolveRef(document, raw);
  if (Array.isArray(schema.enum)) return `one of: ${schema.enum.join(', ')}`;
  const types = [schema.type].flat().filter((type) => type !== 'null');
  return types.map((type) => KINDS[String(type)] ?? 'any value').join(' or ');
}
