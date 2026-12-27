import { bundle } from '@apidevtools/json-schema-ref-parser';
import type {
  ApiModel,
  HttpMethod,
  JsonObject,
  Operation,
  Parameter,
  ParameterLocation,
  RequestBody,
  SecurityRequirement,
} from './model.ts';
import { isObject, resolveRef } from './resolve-ref.ts';

const METHODS: HttpMethod[] = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

/** Reads an OpenAPI 3.0 or 3.1 file (YAML or JSON, by path or URL) and lists what the API can do. */
export async function loadSpec(source: string): Promise<ApiModel> {
  // bundle() pulls any other files the spec refers to into one document.
  const document: unknown = await bundle(source);
  if (!isObject(document)) throw new Error(`${source} is not an OpenAPI document`);

  const openapiVersion = String(document.openapi ?? '');
  if (!/^3\.[01]\./.test(openapiVersion)) {
    const found = document.openapi ?? document.swagger ?? 'no version';
    throw new Error(`${source}: only OpenAPI 3.0 and 3.1 are supported, found ${String(found)}`);
  }

  const info = isObject(document.info) ? document.info : {};
  const components = isObject(document.components) ? document.components : {};
  const securitySchemes = isObject(components.securitySchemes) ? components.securitySchemes : {};

  return {
    title: text(info.title) ?? 'Untitled API',
    version: String(info.version ?? ''),
    openapiVersion,
    servers: serverUrls(document.servers) ?? ['/'],
    operations: readOperations(document),
    securitySchemes: Object.fromEntries(
      Object.entries(securitySchemes).map(([name, scheme]) => [name, resolveRef(document, scheme)]),
    ),
    document,
  };
}

function readOperations(document: JsonObject): Operation[] {
  const operations: Operation[] = [];
  const paths = isObject(document.paths) ? document.paths : {};

  for (const [path, rawPathItem] of Object.entries(paths)) {
    if (!path.startsWith('/')) continue; // "x-..." extensions
    const pathItem = resolveRef(document, rawPathItem);

    for (const method of METHODS) {
      const operation = pathItem[method];
      if (!isObject(operation)) continue;
      try {
        operations.push(readOperation(document, path, method, pathItem, operation));
      } catch (error) {
        throw new Error(`${method.toUpperCase()} ${path}: ${(error as Error).message}`, { cause: error });
      }
    }
  }
  return operations;
}

function readOperation(
  document: JsonObject,
  path: string,
  method: HttpMethod,
  pathItem: JsonObject,
  operation: JsonObject,
): Operation {
  return {
    method,
    path,
    operationId: text(operation.operationId),
    summary: text(operation.summary) ?? text(pathItem.summary),
    description: text(operation.description) ?? text(pathItem.description),
    tags: list(operation.tags).map(String),
    deprecated: operation.deprecated === true,
    parameters: readParameters(document, path, pathItem, operation),
    requestBody: operation.requestBody === undefined ? undefined : readRequestBody(document, operation.requestBody),
    // An operation's own list replaces the API-wide one, even when it is empty ("no auth here").
    security: list(operation.security ?? document.security) as SecurityRequirement[],
    servers: serverUrls(operation.servers) ?? serverUrls(pathItem.servers) ?? serverUrls(document.servers) ?? ['/'],
  };
}

/** Parameters can be shared by a whole path. An operation's own version of the same one wins. */
function readParameters(document: JsonObject, path: string, pathItem: JsonObject, operation: JsonObject): Parameter[] {
  const parameters = new Map<string, Parameter>();
  const pathNames = [...path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1] as string);
  for (const raw of [...list(pathItem.parameters), ...list(operation.parameters)]) {
    const parameter = resolveRef(document, raw);
    const name = String(parameter.name);
    const location = parameter.in as ParameterLocation;
    // OpenAPI says to ignore these: they come from the body, the response types and the security settings.
    if (location === 'header' && /^(accept|content-type|authorization)$/i.test(name)) continue;
    // Declared for the path, but the path has no place for it, so it could never be sent.
    if (location === 'path' && !pathNames.includes(name)) continue;
    const content = Object.entries(readContent(parameter.content))[0];
    const style = text(parameter.style) ?? (location === 'query' || location === 'cookie' ? 'form' : 'simple');
    parameters.set(`${location}:${name}`, {
      name,
      location,
      required: location === 'path' || parameter.required === true,
      // OpenAPI 3.1 lets the place that uses a $ref give its own description.
      description: (isObject(raw) ? text(raw.description) : undefined) ?? text(parameter.description),
      schema: schemaOf(parameter) ?? content?.[1] ?? {},
      style,
      explode: typeof parameter.explode === 'boolean' ? parameter.explode : style === 'form',
      mediaType: content?.[0],
    });
  }

  // Real specs sometimes use a path input without declaring it. The path cannot be called without it.
  for (const name of pathNames) {
    const key = `path:${name}`;
    if (parameters.has(key)) continue;
    parameters.set(key, { name, location: 'path', required: true, schema: { type: 'string' }, style: 'simple', explode: false });
  }
  return [...parameters.values()];
}

function readRequestBody(document: JsonObject, raw: unknown): RequestBody {
  const body = resolveRef(document, raw);
  return {
    required: body.required === true,
    description: (isObject(raw) ? text(raw.description) : undefined) ?? text(body.description),
    content: readContent(body.content),
  };
}

function readContent(content: unknown): Record<string, JsonObject> {
  if (!isObject(content)) return {};
  return Object.fromEntries(Object.entries(content).map(([type, media]) => [type, schemaOf(media) ?? {}]));
}

function schemaOf(holder: unknown): JsonObject | undefined {
  return isObject(holder) && isObject(holder.schema) ? holder.schema : undefined;
}

function serverUrls(servers: unknown): string[] | undefined {
  const urls = list(servers).flatMap((server) => (isObject(server) && typeof server.url === 'string' ? [server.url] : []));
  return urls.length > 0 ? urls : undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The string, or undefined when it is missing or blank. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}
