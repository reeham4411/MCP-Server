import type { ApiModel, JsonObject, Operation } from '@specbench/core';

export interface Credentials {
  apiKey?: string;
  /** Also used as the access token for OAuth2 and OpenID Connect. */
  bearerToken?: string;
}

/** Adds the credentials the spec asks for. Returns a hint when it asks for some we do not have. */
export function addAuth(
  api: ApiModel,
  operation: Operation,
  credentials: Credentials,
  request: { url: URL; headers: Headers },
): string | undefined {
  const options = operation.security.filter((option) => Object.keys(option).length > 0);
  const usable = options.find((option) => Object.keys(option).every((name) => valueFor(api.securitySchemes[name], credentials)));
  if (!usable) {
    // An empty entry in the list means auth is optional.
    if (options.length === 0 || options.length < operation.security.length) return undefined;
    const names = options.map((option) => Object.keys(option).join(' + ')).join(' or ');
    return `This operation needs credentials (${names}) that this server was not given.`;
  }

  for (const name of Object.keys(usable)) {
    const scheme = api.securitySchemes[name];
    const value = valueFor(scheme, credentials);
    if (!scheme || !value) continue;
    if (scheme.type !== 'apiKey') request.headers.set('authorization', `Bearer ${value}`);
    else if (scheme.in === 'query') request.url.searchParams.set(String(scheme.name), value);
    else if (scheme.in === 'cookie') request.headers.append('cookie', `${String(scheme.name)}=${encodeURIComponent(value)}`);
    else request.headers.set(String(scheme.name), value);
  }
  return undefined;
}

function valueFor(scheme: JsonObject | undefined, { apiKey, bearerToken }: Credentials): string | undefined {
  if (scheme?.type === 'apiKey') return apiKey;
  if (scheme?.type === 'http' && String(scheme.scheme).toLowerCase() === 'bearer') return bearerToken;
  if (scheme?.type === 'oauth2' || scheme?.type === 'openIdConnect') return bearerToken;
  return undefined;
}
