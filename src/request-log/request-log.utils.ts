import { Prisma } from '@prisma/client';

type JsonRecord = Record<string, unknown>;

function sanitizeValue(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Buffer.isBuffer(value)) {
    return `[Buffer ${value.length} bytes]`;
  }

  if (Array.isArray(value)) {
    if (depth >= 4) {
      return `[Array(${value.length})]`;
    }

    return value
      .slice(0, 50)
      .map((item) => sanitizeValue(item, depth + 1, seen));
  }

  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }

    if (depth >= 4) {
      return '[Object]';
    }

    seen.add(value);

    const output: JsonRecord = {};

    for (const [key, nestedValue] of Object.entries(value as JsonRecord).slice(
      0,
      50,
    )) {
      output[key] = isSensitiveKey(key)
        ? '[REDACTED]'
        : sanitizeValue(nestedValue, depth + 1, seen);
    }

    seen.delete(value);
    return output;
  }

  return String(value);
}

function isSensitiveKey(key: string) {
  const loweredKey = key.toLowerCase();
  return [
    'authorization',
    'cookie',
    'password',
    'secret',
    'token',
    'apikey',
    'api_key',
    'refresh_token',
    'id_token',
  ].some((sensitiveKey) => loweredKey.includes(sensitiveKey));
}

export function toJsonMeta(
  value: unknown,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return Prisma.JsonNull;
  }

  return sanitizeValue(value) as Prisma.InputJsonValue;
}

export function sanitizeForLog(value: unknown) {
  return sanitizeValue(value);
}
