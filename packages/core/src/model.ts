/** Any JSON object from the spec, such as a JSON Schema. It may contain `$ref`s into `ApiModel.document`. */
export type JsonObject = Record<string, unknown>;

export type HttpMethod = 'get' | 'put' | 'post' | 'delete' | 'options' | 'head' | 'patch' | 'trace';
export type ParameterLocation = 'path' | 'query' | 'header' | 'cookie';

/** Everything the rest of the project needs to know about an API. */
export interface ApiModel {
  title: string;
  version: string;
  openapiVersion: string;
  /** Base URLs as written in the spec. They can be relative. */
  servers: string[];
  operations: Operation[];
  securitySchemes: Record<string, JsonObject>;
  /** The whole spec in one object. Schemas keep their `$ref`s, which point in here; see `resolveRef`. */
  document: JsonObject;
}

/** One thing the API can do, such as "GET /pets/{petId}". */
export interface Operation {
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary?: string;
  description?: string;
  tags: string[];
  deprecated: boolean;
  parameters: Parameter[];
  requestBody?: RequestBody;
  /** Alternatives: satisfying any one entry is enough. Empty means no auth is declared. */
  security: SecurityRequirement[];
  servers: string[];
}

export interface Parameter {
  name: string;
  location: ParameterLocation;
  required: boolean;
  description?: string;
  schema: JsonObject;
  /** How lists and objects are written into the request, for example "form" or "deepObject". */
  style: string;
  /** Whether each list item or object field is written separately, as in "tag=a&tag=b". */
  explode: boolean;
  /** Set when the value is sent as a document of this type, such as "application/json". */
  mediaType?: string;
}

export interface RequestBody {
  required: boolean;
  description?: string;
  /** Schema per media type, for example "application/json". */
  content: Record<string, JsonObject>;
}

/** Scheme names that must all be used together, each with its OAuth scopes. */
export type SecurityRequirement = Record<string, string[]>;
