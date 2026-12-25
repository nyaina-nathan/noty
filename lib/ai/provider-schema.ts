const SCHEMA_VALIDATION_KEYWORDS = new Set([
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "minProperties",
  "maxProperties",
  "pattern",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
]);

/**
 * Keeps a provider-facing schema to the shape-only keywords that structured
 * output implementations commonly support. Length and size bounds are still
 * enforced by the Zod schema after the response arrives.
 */
export function toProviderSchema(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(toProviderSchema);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const result: Record<string, unknown> = {};

  for (const [key, child] of Object.entries(value)) {
    if (SCHEMA_VALIDATION_KEYWORDS.has(key)) {
      continue;
    }

    if (key === "const") {
      result.enum = [child];
      continue;
    }

    result[key === "oneOf" ? "anyOf" : key] = toProviderSchema(child);
  }

  return result;
}
