import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MILLISECONDS_PER_SECOND, javaArguments, javaExecutable } from '@exemplarjs/test-common';
import { claimsOf } from '../claims.ts';
import { JDK } from '../processor.ts';
import { StoppedError, TEST_TIME_LIMIT_SECONDS, TimedOutError } from '../workers.ts';
import { type Attributes, BUILDER_ATTRIBUTES, type DomPlatform, type TestImplementation } from './test-pages.ts';

/** How much of the bridge's answer is read at a time. */
const CHUNK_LENGTH = 65_536;

/** What a proxy's member is answered with when it is a method. */
const METHOD = Symbol('method');

/** A value as the bridge writes it: an object by its handle there, and a function of the test's by its index here. */
type WireValue = string | number | boolean | null | { readonly object: number } | { readonly function: number };

/** The bridge's answer: a value, that a member is a method, an error with the DOM's code if it has one, a callback, or nothing for no such member. */
interface Answer {
  readonly value?: WireValue;
  readonly method?: true;
  readonly message?: string;
  readonly code?: number;
  readonly call?: readonly [index: number, name: string, ...values: WireValue[]];
}

/** A Java process spoken to one line at a time, each answer read before going on: two named pipes, read and written synchronously. */
class Channel {
  readonly #directory = mkdtempSync(path.join(tmpdir(), 'dom-bridge-'));
  readonly #child: ChildProcess;
  readonly #toJava: number;
  readonly #fromJava: number;
  readonly #chunk = Buffer.alloc(CHUNK_LENGTH);

  constructor(timeLimitSeconds: number) {
    const [requests, answers] = [path.join(this.#directory, 'requests'), path.join(this.#directory, 'answers')];
    execFileSync('/usr/bin/mkfifo', [requests, answers]);
    const java = [javaExecutable(), ...javaArguments('dom.DomBridge'), String(timeLimitSeconds)];
    const command = ['-c', 'exec "$@" < requests > answers', 'sh', ...java];
    this.#child = spawn('/bin/sh', command, { cwd: this.#directory, stdio: 'ignore' });
    this.#child.unref();
    // Each open waits for the shell to open the pipe's other end.
    this.#toJava = openSync(requests, 'w');
    this.#fromJava = openSync(answers, 'r');
  }

  /** Sends a line and reads the answer, waiting for it; the bridge writes one line and then waits for the next. */
  ask(request: string): Answer {
    writeSync(this.#toJava, `${request}\n`);
    let line = '';
    while (!line.endsWith('\n')) {
      const read = readSync(this.#fromJava, this.#chunk);
      if (read === 0) throw new Error('The DOM bridge stopped');
      line += this.#chunk.toString('latin1', 0, read);
    }
    return JSON.parse(line) as Answer;
  }

  /** Ends the Java process and removes the pipes. */
  close(): void {
    closeSync(this.#toJava);
    closeSync(this.#fromJava);
    this.#child.kill();
    rmSync(this.#directory, { recursive: true, force: true });
  }
}

/** The JDK's DOM as the suite's JavaScript tests use a DOM: every object a proxy for one the Java process holds. */
class DomBridge {
  readonly #channel: Channel;
  readonly #proxies = new Map<number | string, object>();
  readonly #handles = new WeakMap<object, number | string>();
  /** What the test gave the JDK to call back: functions, and objects whose methods are called by name. */
  readonly #callbacks: object[] = [];
  /** Names found to be methods, which no attribute shares. */
  readonly #methods = new Set<string>();
  /** What a function the Java side called threw, to throw again once the call that led to it returns. */
  #thrown: unknown;

  constructor(timeLimitSeconds: number) {
    this.#channel = new Channel(timeLimitSeconds);
  }

  /** Lets the Java side forget the objects of a test. */
  free(): void {
    this.#proxies.clear();
    this.#callbacks.length = 0;
    this.ask('free');
  }

  /** Ends the Java process. */
  close(): void {
    this.#channel.close();
  }

  /** Sends a request and gives its answer's value, running the callbacks the Java side makes meanwhile. */
  ask(...request: readonly string[]): unknown {
    let answer = this.#channel.ask(request.join('\t'));
    while (answer.call !== undefined) answer = this.#channel.ask(`ret\t${this.#invokeCallback(...answer.call)}`);
    const thrown = this.#thrown;
    this.#thrown = undefined;
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- what the test's own function threw, as it threw it
    if (thrown !== undefined) throw thrown;
    const { value, method, message, code } = answer;
    // A DOM exception as a test catches one: an error with the DOM's numeric code.
    if (message !== undefined)
      throw Object.assign(new Error(message), code !== undefined && { name: 'DOMException', code });
    return method === true ? METHOD : this.#read(value);
  }

  /** Calls a function of the test's for the Java side; gives what it returned, written as a value. */
  #invokeCallback(index: number, name: string, ...values: readonly WireValue[]): string {
    try {
      const target = this.#callbacks[index] as Record<string, unknown>;
      const callback = (typeof target === 'function' ? target : target[name]) as (...all: unknown[]) => unknown;
      const args = values.map((value) => this.#read(value));
      return this.#write(callback.apply(target, args));
    } catch (error) {
      this.#thrown = error;
      return 'z';
    }
  }

  /** A value the bridge wrote. */
  #read(value: WireValue | undefined): unknown {
    if (value === null || typeof value !== 'object') return value;
    return 'object' in value ? this.proxy(value.object) : this.#callbacks[value.function];
  }

  /** A value as the bridge reads one. */
  #write(value: unknown): string {
    if (value === null || value === undefined) return 'z';
    if (typeof value === 'boolean') return value ? 'b1' : 'b0';
    if (typeof value === 'number') return `n${value}`;
    if (typeof value === 'string') return `s${encodeURIComponent(value.toWellFormed())}`;
    const handle = this.#handles.get(value);
    if (handle !== undefined) return `h${handle}`;
    // A function or an object of the test's own is something for the JDK to call back.
    const known = this.#callbacks.indexOf(value);
    return `f${known === -1 ? this.#callbacks.push(value) - 1 : known}`;
  }

  /** The one proxy for a Java object, by its handle there, or for its `registry` of implementations. */
  proxy(handle: number | string): object {
    const known = this.#proxies.get(handle);
    if (known !== undefined) return known;
    const call = (name: string, values: readonly unknown[]): unknown =>
      this.ask('call', String(handle), name, ...values.map((value) => this.#write(value)));
    const proxy: object = new Proxy(
      {},
      {
        get: (_, name) => {
          if (typeof name === 'symbol') return;
          if (name === 'toString') return () => `[JDK object ${handle}]`;
          // A list's items are its properties too.
          if (/^\d+$/.test(name)) return call('item', [Number(name)]);
          const method = (...values: unknown[]): unknown => call(name, values);
          if (this.#methods.has(name)) return method;
          const found = this.ask('get', String(handle), name);
          if (found !== METHOD) return found;
          this.#methods.add(name);
          return method;
        },
        set: (_, name, value) => {
          const attribute = String(name);
          call(`set${attribute.charAt(0).toUpperCase()}${attribute.slice(1)}`, [value]);
          return true;
        },
      }
    );
    this.#proxies.set(handle, proxy);
    this.#handles.set(proxy, handle);
    return proxy;
  }
}

/** The builder attributes that are on, as the bridge reads them. */
function enabledAttributes(attributes: Attributes): string {
  return Object.keys(attributes)
    .filter((name) => attributes[name])
    .join(',');
}

/** The JDK's DOM as a platform the suite runs on, until it is closed. */
export function jdkPlatform(timeLimitSeconds = TEST_TIME_LIMIT_SECONDS): DomPlatform & { close(): void } {
  let bridge = new DomBridge(timeLimitSeconds);
  /** When the test that is running began. */
  let testStartTime = performance.now();
  return {
    name: 'JDK',
    attributes: new Set([...BUILDER_ATTRIBUTES, ...claimsOf(JDK, 'dom').features]),
    // Without it the JDK reads no entity's content, so a test about entities would have none.
    defaults: { expandEntityReferences: true },
    globals: () => ({ DOMImplementationRegistry: bridge.proxy('registry') }),
    implementation: (attributes) => bridge.ask('impl', enabledAttributes(attributes)) as TestImplementation,
    load: (file, attributes) => bridge.ask('load', file, enabledAttributes(attributes)),
    afterTest() {
      try {
        bridge.free();
      } catch {
        const isTimeout = performance.now() - testStartTime >= timeLimitSeconds * MILLISECONDS_PER_SECOND;
        bridge.close();
        bridge = new DomBridge(timeLimitSeconds);
        throw isTimeout ? new TimedOutError(timeLimitSeconds) : new StoppedError('the JDK stopped');
      } finally {
        testStartTime = performance.now();
      }
    },
    close: () => bridge.close(),
  };
}
