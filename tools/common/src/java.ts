import { type ChildProcessByStdio, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { Socket } from 'node:net';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { LIMITS } from './numbers.ts';
import { ROOT } from './paths.ts';

/** The jar `tools/java` builds: the harnesses and drivers, with Saxon-HE. */
const JAR = path.join(ROOT, 'tools', 'java', 'target', 'exemplar-tests-java.jar');

/** The package the Java classes are in. */
const JAVA_PACKAGE = 'org.exemplarjs.tests';

/** The `java` to run: `$JAVA_HOME/bin/java` when set, else the system one. */
export function javaExecutable(): string {
  const home = process.env['JAVA_HOME'];
  return home === undefined ? '/usr/bin/java' : path.join(home, 'bin', 'java');
}

/** The version the `java` reports, or 0 when it cannot be run. */
export function javaVersion(): string {
  const { stderr } = spawnSync(javaExecutable(), ['-version'], { encoding: 'utf8' });
  return /version "([^"]+)"/.exec(stderr ?? '')?.[1] ?? '0';
}

/** The version Saxon-HE, in the jar, reports, such as `12.10`. */
export function saxonVersion(): string {
  const { stdout, stderr } = spawnSync(javaExecutable(), ['-cp', JAR, 'net.sf.saxon.Version'], { encoding: 'utf8' });
  return /HE (\S+)/.exec(`${stdout}${stderr}`)?.[1] ?? 'of an unknown version';
}

/**
 * The arguments that run one of the jar's classes, such as `xml.XercesHarness`, under the shared limits, with names of
 * any length, which the JDK stops at 1,000 characters, and after any JVM options. Throws when the jar has not been built.
 */
export function javaArguments(mainClass: string, jvmOptions: readonly string[] = []): string[] {
  if (!existsSync(JAR)) throw new Error(`${JAR} is missing; run pnpm compile to build tools/java`);
  const limits = [`-Djdk.xml.maxElementDepth=${LIMITS.elementDepth}`, '-Djdk.xml.maxXMLNameLimit=0'];
  return [...jvmOptions, ...limits, '-cp', JAR, `${JAVA_PACKAGE}.${mainClass}`];
}

/**
 * One Java harness process, answering one request per line with JSON, in the order the requests were sent. The process
 * keeps Node alive only while an answer is awaited, so a run ends when its last answer arrives.
 */
export class Harness {
  readonly #child: ChildProcessByStdio<Writable, Readable, null>;
  readonly #stdout: Socket;
  readonly #pending: Pick<PromiseWithResolvers<unknown>, 'resolve' | 'reject'>[] = [];

  /** Starts one of the jar's classes, such as `xml.XercesHarness`. */
  constructor(mainClass: string) {
    this.#child = spawn(javaExecutable(), javaArguments(mainClass), { stdio: ['pipe', 'pipe', 'ignore'] });
    this.#stdout = this.#child.stdout as unknown as Socket;
    this.#child.unref();
    (this.#child.stdin as unknown as Socket).unref();
    this.#stdout.unref();
    createInterface({ input: this.#child.stdout })
      .on('line', (line) => {
        this.#pending.shift()?.resolve(JSON.parse(line));
        if (this.#pending.length === 0) this.#stdout.unref();
      })
      .on('close', () => {
        for (const { reject } of this.#pending.splice(0)) reject(new Error(`${mainClass} stopped before it answered`));
      });
  }

  /** Sends one request, its fields divided by tabs, and resolves with its answer. */
  ask<Answer>(...fields: readonly string[]): Promise<Answer> {
    const { promise, ...resolvers } = Promise.withResolvers<unknown>();
    if (this.#pending.length === 0) this.#stdout.ref();
    this.#pending.push(resolvers);
    this.#child.stdin.write(`${fields.join('\t')}\n`);
    return promise as Promise<Answer>;
  }
}
