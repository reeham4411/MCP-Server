import { isObject, type Parameter } from '@specbench/core';
import { isForm, isJson, type GeneratedTool } from './build-tools.ts';

export interface ApiRequest {
  method: string;
  url: URL;
  headers: Headers;
  body?: string;
}

/** Puts each tool input where the API expects it: path, query, header, cookie or body. */
export function buildRequest(tool: GeneratedTool, baseUrl: string, args: Record<string, unknown>): ApiRequest {
  let path = tool.operation.path;
  const query: string[] = [];
  const cookies: string[] = [];
  const headers = new Headers({ accept: 'application/json, */*;q=0.5' });
  const fields: Record<string, unknown> = {};
  let wholeBody: unknown;

  for (const [name, target] of Object.entries(tool.inputs)) {
    const value = args[name];
    if (value === undefined) continue;
    if (target.kind === 'whole-body') wholeBody = value;
    else if (target.kind === 'body-field') fields[target.field] = value;
    else {
      const { parameter } = target;
      if (parameter.location === 'path') path = path.replaceAll(`{${parameter.name}}`, () => pathValue(parameter, value));
      else if (parameter.location === 'query') query.push(...pairs(parameter, value));
      else if (parameter.location === 'cookie') cookies.push(...pairs(parameter, value));
      else headers.set(parameter.name, plain(parameter, value));
    }
  }

  // Encoding does not protect against these: a URL treats "/pets/.." as "/", which is a different endpoint.
  if (path.split('/').some((part) => part === '.' || part === '..')) {
    throw new Error('A path input cannot be "." or "..".');
  }

  // Joined as text because new URL('/pets', 'https://example.com/v1') would drop the "/v1".
  const url = new URL(baseUrl.replace(/\/+$/, '') + path);
  if (query.length > 0) url.search = query.join('&');
  if (cookies.length > 0) headers.set('cookie', cookies.join('; '));

  const request: ApiRequest = { method: tool.operation.method.toUpperCase(), url, headers };
  if (tool.body) {
    const { mediaType, required } = tool.body;
    const content = wholeBody ?? (required || Object.keys(fields).length > 0 ? fields : undefined);
    if (content !== undefined) {
      headers.set('content-type', mediaType);
      request.body = encodeBody(mediaType, content);
    }
  }
  return request;
}

function encodeBody(mediaType: string, content: unknown): string {
  if (isJson(mediaType)) return JSON.stringify(content);
  if (isForm(mediaType) && isObject(content)) {
    const form = new URLSearchParams();
    for (const [name, value] of Object.entries(content)) {
      for (const item of Array.isArray(value) ? value : [value]) form.append(name, scalar(item));
    }
    return form.toString();
  }
  return scalar(content);
}

function pathValue(parameter: Parameter, value: unknown): string {
  const text = plain(parameter, value, encodeURIComponent);
  if (text === '') throw new Error(`"${parameter.name}" cannot be empty.`);
  return text;
}

/** The comma-separated form used in paths and headers. */
function plain({ mediaType, explode }: Parameter, value: unknown, encode = (text: string) => text): string {
  if (mediaType) return encode(JSON.stringify(value));
  if (Array.isArray(value)) return value.map((item) => encode(scalar(item))).join(',');
  if (isObject(value)) {
    return Object.entries(value).map(([key, item]) => encode(key) + (explode ? '=' : ',') + encode(scalar(item))).join(',');
  }
  return encode(scalar(value));
}

const SEPARATORS: Record<string, string> = { spaceDelimited: '%20', pipeDelimited: '%7C' };

/** The name=value form used in queries and cookies. */
function pairs(parameter: Parameter, value: unknown): string[] {
  const { name, style, explode, mediaType } = parameter;
  const pair = (key: string, item: string) => `${encodeURIComponent(key)}=${item}`;
  const encoded = (item: unknown) => encodeURIComponent(scalar(item));

  if (mediaType) return [pair(name, encodeURIComponent(JSON.stringify(value)))];
  if (Array.isArray(value)) {
    if (explode) return value.map((item) => pair(name, encoded(item)));
    return value.length === 0 ? [] : [pair(name, value.map(encoded).join(SEPARATORS[style] ?? ','))];
  }
  if (isObject(value)) {
    const entries = Object.entries(value);
    if (style === 'deepObject') return entries.map(([key, item]) => pair(`${name}[${key}]`, encoded(item)));
    if (explode) return entries.map(([key, item]) => pair(key, encoded(item)));
    return [pair(name, entries.flatMap(([key, item]) => [encoded(key), encoded(item)]).join(','))];
  }
  return [pair(name, encoded(value))];
}

function scalar(value: unknown): string {
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}
