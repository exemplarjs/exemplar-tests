/** How exemplar reads a suite's document, in Node and in browsers alike, so it imports nothing of Node's. */
import { cjkDecoders } from '@exemplarjs/encodings-cjk';
import { LIMITS } from '@exemplarjs/test-common/numbers';
import { dtdValidator } from '@exemplarjs/validation';
import { type InputOptions, XMLError, XMLInputFactory } from '@exemplarjs/xml';
import type { Configuration, Outcome } from './adapter.ts';

/**
 * Reads a document with the factory for a configuration, and gives the canonical form written or why it was rejected.
 * `externalAccess` is how DTDs and entities are read, but under `standalone`; `validating` also validates.
 */
export async function outcomeOf(
  configuration: Configuration,
  namespaceAware: boolean,
  externalAccess: InputOptions | undefined,
  read: (factory: XMLInputFactory) => string | Promise<string>
): Promise<Outcome> {
  const validityCodes: string[] = [];
  const hasExternalAccess = configuration !== 'standalone' && externalAccess !== undefined;
  const factory = new XMLInputFactory({
    namespaceAware,
    namespacePrefixes: namespaceAware,
    errorHandler: {
      error: ({ code }) => {
        if (code.startsWith('VC_')) validityCodes.push(code);
      },
      warning: () => undefined,
    },
    decoders: cjkDecoders,
    limits: LIMITS,
    ...(hasExternalAccess && externalAccess),
    ...(hasExternalAccess && configuration === 'validating' && { validator: dtdValidator() }),
  });
  try {
    const canonical = await read(factory);
    return { accepted: true, canonical, validityErrors: validityCodes.length, validityCodes };
  } catch (error) {
    if (!(error instanceof XMLError)) throw error;
    const { message, code, line, column, systemId } = error;
    return { accepted: false, message, code, line, column, ...(systemId !== undefined && { systemId }) };
  }
}
