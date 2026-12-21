import { QUIET, fileAccessOptions } from '@exemplarjs/adapters';
import { LIMITS } from '@exemplarjs/test-common';
import { type InputOptions, XMLInputFactory } from '@exemplarjs/xml';
import { fileResolver } from '@exemplarjs/xml/resolvers/file';

/** A factory that reads the external DTDs and entities of documents below a folder, and reports recoverable errors to nobody. */
export function factoryBelow(root: string, options: InputOptions = {}): XMLInputFactory {
  return new XMLInputFactory({
    ...fileAccessOptions(fileResolver({ root })),
    errorHandler: QUIET,
    limits: LIMITS,
    ...options,
  });
}
