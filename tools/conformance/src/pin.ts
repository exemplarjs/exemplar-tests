/** Downloads the named suites and prints their SHA-256 hashes, for pinning in `suites.json`: `node src/pin.ts <suite>…`. */
import { commandArguments } from '@exemplarjs/test-common';
import { pin } from './suites.ts';

// eslint-disable-next-line no-await-in-loop -- one download at a time, sparing the servers
for (const name of commandArguments()) console.log(name, JSON.stringify(await pin(name), undefined, '  '));
