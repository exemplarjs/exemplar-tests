# exemplar conformance testing

These tests have three jobs:

- prove exemplar's conformance to the W3C recommendations automatically, on every change;
- keep its results identical at every chunk size, through every API and on every runtime;
- compare it fairly with Java references and other processors on the same suites.

They run on exemplar's build, never its sources: the build of the `exemplar` checkout beside this one
([README](../README.md#which-exemplar)). [exemplar's own repository](https://github.com/exemplarjs/exemplar) holds its
unit and property tests, and the documents that describe its design and API. [benchmarking.md](benchmarking.md)
describes the benchmarks.

The runner lives in `tools/conformance`, the XML and XPath processors it shares with the benchmarks in `tools/adapters`,
and the Java harnesses and drivers in `tools/java`; the [README](../README.md#the-repository) lists every package.

## Terms

| Term             | Meaning                                                                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Suite            | A W3C conformance test suite: test documents plus a catalog saying what each one must do.                                                                                                                                                    |
| Catalog          | The suite's index file. For the XML suite, each `TEST` element gives the document's `URI`, its `TYPE`, the `ENTITIES` it needs, the `VERSION`, `EDITION`, `RECOMMENDATION` and `NAMESPACE` it applies to, and an optional expected `OUTPUT`. |
| Verdict          | Whether a parser accepted a document or rejected it with a fatal error.                                                                                                                                                                      |
| Canonical form   | The text form the suites use for expected output, so that output can be compared byte for byte. The XML suite uses James Clark's form, the first canonical form. Its second form adds notation declarations.                                 |
| Configuration    | One set of parser options a suite runs under, such as non-validating with external entities read.                                                                                                                                            |
| Expected failure | A test listed, with a reason, as one exemplar is expected to fail.                                                                                                                                                                           |
| Disputed test    | A test listed, with a reason, as one we believe is invalid. It counts for no processor.                                                                                                                                                      |
| Processor        | One implementation a suite runs with, such as exemplar, the JDK's Xerces or Saxon-HE.                                                                                                                                                        |
| Reference        | The Java processor exemplar is held to on a suite: Xerces for XML, the JDK for DOM, XInclude and xml:id, Saxon-HE for XPath and XSLT.                                                                                                        |

## Where it runs

This repository's own pull requests check its format and its root lint only; `pnpm knip`, which looks for unused code,
runs before each push. Everything else runs from
[exemplar's workflows](https://github.com/exemplarjs/exemplar/tree/main/.github/workflows), which check out this
repository on the branch named like the exemplar pull request, or on `main` when there is none, and run it on that
change's build:

- **every exemplar pull request:** this repository's lint and type check, `pnpm test`, `pnpm conformance` on Node, and
  the XML suite on Bun;
- **exemplar's release:** the differentials, the long fuzz runs, the XML suite in Chromium, Firefox and WebKit, QT3 with
  every XPath processor, and the full benchmark matrix on the fixed machine.

The commands run from the repository root:

| Command                    | Runs                                                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm conformance`         | Every suite with exemplar and its Java reference, held to the expected failures and differences |
| `pnpm conformance:report`  | Every suite with every processor, and the report comparing them                                 |
| `pnpm test`                | The runner's own tests, and the consistency and short fuzz tests over the suites                |
| `pnpm test:coverage`       | The same, with a coverage report across every package's sources                                 |
| `pnpm conformance:browser` | The XML suite in Chromium, Firefox and WebKit                                                   |
| `pnpm qt3:parse`           | Every XPath 3.1 expression in QT3, through exemplar's parser                                    |
| `pnpm differential`        | exemplar's Canonical XML against libxml2's, and its catalog resolution against the JDK's        |
| `pnpm fuzz`                | Mutated suite documents against libxml2                                                         |

Each builds what it needs first, the Java jar included, which needs a JDK; `tools/java` brings its own Maven, through
the Maven wrapper.

## Running the suites

`pnpm conformance` is the quick path. For each suite it runs exemplar and the suite's Java reference, and fails when:

- exemplar fails a test `expected-failures.json` does not list, or a listed test does not fail;
- `disputed-tests.json` lists a test the suite does not have;
- exemplar's output differs from the reference's for a reason none of the lists or the suite's rules explain.

`pnpm conformance:report` is the full path: every processor on every suite, then the pages in
`tools/conformance/reports/conformance`. Both are one command line, `tools/conformance/src/cli.ts`, which takes the
suites by id and these options:

| Option           | Effect                                                                                |
| ---------------- | ------------------------------------------------------------------------------------- |
| `--all`          | Every processor of each suite, not only exemplar's and the reference                  |
| `--processors …` | The processors named; a suite named on its own runs any processor its collector knows |
| `--reuse`        | Runs nothing; checks and reports the results the last runs kept                       |
| `--report`       | Writes the pages, for every suite that has results                                    |

Naming `exemplar` in `--processors` runs its asynchronous evaluator too, on the suites that have one.

With `EXACT_RESULTS` set in the environment, the reason an XPath or XSLT test fails shows more of its result, with the
whitespace spelled out.

```bash
pnpm conformance qt3 xslt30 --processors exemplar,saxon-js-2
```

| Suite    | Id         | Processors                                                              | Reference |
| -------- | ---------- | ----------------------------------------------------------------------- | --------- |
| XML      | `xmlts`    | exemplar, the JDK's Xerces                                              | Xerces    |
| DOM      | `dom`      | exemplar, the JDK's DOM                                                 | The JDK   |
| XInclude | `xinclude` | exemplar, the JDK's parser with XInclude on                             | The JDK   |
| xml:id   | `xml-id`   | exemplar, the JDK's parser                                              | The JDK   |
| XPath    | `qt3`      | exemplar, evaluating at once and asynchronously, Saxon-HE, Saxon-JS 2   | Saxon-HE  |
| XSLT     | `xslt30`   | exemplar, transforming at once and asynchronously, Saxon-HE, Saxon-JS 2 | Saxon-HE  |

Two more compare processors where no suite says what to expect, so every difference has to be explained. They run only
when they are named, as `pnpm differential` does:

| Comparison    | Id        | Processors                      | Reference |
| ------------- | --------- | ------------------------------- | --------- |
| Canonical XML | `c14n`    | exemplar, libxml2's `xmllint`   | libxml2   |
| XML Catalogs  | `catalog` | exemplar, the JDK's catalog API | The JDK   |

Each processor runs in a process of its own, so that no two share globals, and its results are kept in
`tools/conformance/reports/results/<suite>/<processor>.json`.

### Fairness

- **Every processor runs every test meant for it.** A processor takes part in a suite when it is that kind of processor:
  Saxon-JS is an XPath and XSLT processor, not an XML parser. Only the suite itself rules a test out, but for a
  [disputed](#disputed-tests) one, which counts for no processor. The suite rules some out for every processor: a QT3
  test for XQuery or another version of XPath, an XSLT test for XSLT 1.0 or 2.0 only, an XInclude test that needs a live
  server or whose result no canonical form holds. It rules others out for some: an XML test for an edition of XML 1.0
  the parser does not implement, as exemplar implements the fifth and the JDK's Xerces the fourth, and an XPath or XSLT
  test for processors without a feature the processor has.
- **Each processor is set as a test asks, where its user could set it.** Saxon-HE runs a test for XML 1.1, XSD 1.0 or
  another default language with that setting, and each processor is given a test's decimal formats, and its packages
  where it compiles them. The DOM suite's own loaders differ on whether entity references are expanded, so a test that
  does not say has them expanded by the JDK, which otherwise reads no entity's content, and kept by exemplar.
- **Each processor reads its own input.** A processor is given the locations of a test's documents and stylesheets, so
  its own handling of bytes, encodings, DTDs and entities is part of what is tested.
- **The same limits.** An XPath or XSLT test may run for 60 seconds, with a 64 MB stack and a 6 GB heap, in every
  processor. The Java drivers are given these, and the JavaScript processors run their tests in worker threads with
  them, no more at once than the machine has cores; a driver process or a worker is replaced after a test that exceeds
  them, and goes on from the next. The JDK's DOM has the same 60 seconds a test. A runner that runs a test's stylesheet
  again, to have both its tree and its serialization, gives each run the 60 seconds. A test that runs out of time counts
  as a failure, and its row in the report says "Timed out".
- **The same judgement of errors.** A processor that reports several errors at once, as a compiler may, passes a test
  that expects any of them. One that raises only another error than the expected one fails, and its row in the report
  says "Wrong error".
- **The same depth.** Elements may nest 10,000 deep in every processor. exemplar and the JDK from version 24 allow 100
  by default. Names may have any length; the JDK stops at 1,000 characters by default.
- **The same environment.** QT3's environment-variable tests ask the runner to set `QTTEST`, `QTTEST2` and
  `QTTESTEMPTY`, which every processor's process has.

What the runner cannot set up for a processor is marked not run, and is not counted: in QT3, an environment that
declares a schema, or a test that uses the collation the suite defines for itself or another default collation; for
Saxon-JS's XPath, the resources, collections and documents a test reads by a URI other than its file's, since
`SaxonJS.XPath.evaluate` takes no resolver; and for Saxon-JS's XSLT, a default collection, which `fn:transform` has no
option for.

### Claimed features

`tools/conformance/claimed-features.json` says what each processor is taken to support on each suite, in the names the
suite's catalog uses for its dependencies, with where the claims come from, why a feature is not claimed, and which
claims are not yet checked against the vendor's documentation. For a parser on the XML suite it lists the configurations
the parser can be run under and the edition of XML 1.0 it implements; for an XSLT processor, the features it can be run
with or without. A test that fails is counted apart, as unsupported, when it declares a dependency its processor does
not claim; a test that passes counts as passed whatever it declares. The readers of the XPath and XSLT catalogs add the
dependencies the catalogs leave out, such as `packages` for a test that uses them and `dtd` for one whose stylesheet
takes entities from a document type declaration.

A claim the vendor's documentation does not settle is confirmed from what the processor itself reports or does. Saxon-JS
2 claims XSD 1.1, as its product information gives `xsdVersion: 1.1`, so the `xs:error` tests it fails are its own
failures. It claims year zero and negative years, as it accepts `xs:date("0000-03-01")` and `xs:date("-0001-03-01")`, so
`date-094n` and `date-095n` count as failures: it reads year 0000 as no leap year, where XSD 1.1 makes it one.

### Expected failures and known differences

Tests exemplar is expected to fail are listed in `tools/conformance/expected-failures.json`, each with its reason, keyed
as its suite names it: `xmlts/<test>/<configuration>`, `dom/<level>/core/<test>`, `xinclude/<test>`, `xml-id/<test>`,
`qt3/<test>` and `xslt30/<test>`. It is empty.

The list can only shrink, unless an entry is added deliberately with a reason: a listed test that starts passing, or an
entry that names no test, fails the run until the entry is deleted.

A difference between exemplar's output and the reference's has a status:

- `allowed`: both pass, so the suite allows either output.
- `suite`: exemplar passes and the reference does not.
- `unsupported`: the test needs a feature exemplar does not claim.
- `listed`: exemplar's failure is in `expected-failures.json`.
- `known`: the difference is in `known-differences.json`, under `<reference>/<suite id>/<test>`, with its reason.
- `triage`: none of these, or any other difference in a comparison without a suite. The run prints each one and fails.

[`tools/conformance/exceptions.md`](../tools/conformance/exceptions.md) explains every expected failure, every disputed
test and every test that does not apply, in plain terms, with an example and a reference to each test, so that each can
be checked independently. `tools/conformance/test/integration/exceptions.test.ts` fails when the report and the lists
drift apart.

### Disputed tests

A test is disputed when the test itself is wrong. Such a test is listed in `tools/conformance/disputed-tests.json`,
keyed `<suite id>/<test>` (for the DOM, `dom/<level>/core/<test>`).

**The question to ask** is: could a processor that follows the specification fail this test? If it could, the test is
wrong. The processor need not exist. A test is wrong in one of three ways:

- **It is broken**, such as a script that is not valid JavaScript, or a date that has passed.
- **The specification rules out the result it expects**, such as an error code that belongs to another error.
- **It refuses a result the specification allows.** Where the specification permits several results and the test accepts
  only some of them, the test is wrong, even if the result it accepts is a right one. Examples are:
  - an error code, where the stylesheet has two errors and the processor may report either;
  - an order or a value that the specification leaves to the processor;
  - an optional feature, or more than the minimum limit, that the test needs and does not declare as a dependency.

**What is no reason to leave a test off the list, or to take it off:**

- One processor fails it with a wrong answer. That is a fault of the processor, and says nothing about the test.
- exemplar, or every processor but one, passes it.
- It would be a sound test if it accepted another code or declared a dependency. It does not, so it is wrong as it
  stands. The runner does not widen what a test accepts, or rule it out for some processors, to make it count. The few
  [catalog corrections](../tools/conformance/exceptions.md#catalog-corrections) are not a precedent.
- The suite's own reporting rules count any error as a pass where one is expected.
- The list is long.

**What is no reason to dispute a test:**

- exemplar fails it, or its result is inconvenient. A failure that is exemplar's is fixed, or is an expected failure.
- It needs a feature that it declares and the processor does not claim. That makes it unsupported or ruled out.
- The working group that wrote the suite decided for its result, on a point the specification leaves open.

A test that every processor passes need not be listed.

**What an entry needs.** The reason names the actual fault, found by reading the test and its files, and quotes the
wording that shows it, with its section, where there is any. It is not enough that the wording is in the specification:
it must govern what the test does. Before an entry is added, someone tries to refute it.

For example:

```json
{
  "xslt30/sf-reverse-001": "Expects reverse(…)/@id to stay reversed, but / puts its nodes back in document order. XPath 3.1 §3.3.1.1: \"The resulting node sequence is returned in document order.\""
}
```

**An audit** asks the question above of each entry, from the test and the specification alone, and ends in one of three
ways: the entry stays, its reason is corrected, or it goes because the test is sound by these rules. It proposes nothing
else. The maintainer decides every change to which tests are listed.

A disputed test counts for no processor: it is not a pass, a failure or one of the tests, and its outputs are not
compared. The list is read with the results, so a change to it needs no new run, only `--reuse`. An entry that names no
test, or one that `expected-failures.json` lists too, fails the run.

### The pages

`index.md` has a summary table for each suite: a row for each category, a column for each processor. A `Tests` column
gives the number of tests in the row. Each processor's cell gives the share of those tests it passed (✅), failed (❌)
and failed while needing a feature it does not claim (⚪), leaving out a share that is nothing; each test set's section
gives the counts. A disputed test has ⚠️ for every processor, and its reason as the note; the suite's page lists them
all. Each suite has a page with the same table, the claimed features, how exemplar compares with its reference, and a
table of tests for each category: a mark for each processor and a note. XPath and XSLT have a page for each category
instead, with a section for each test set.

Each processor's output for a test is kept in one form: for a parser its verdict and canonical output, for XPath its
result as the adaptive method writes it, for XSLT its results as the stylesheet serializes them and as trees, and for an
error its code. A test whose processors did not all give the same output is marked ≠, and its note lists each output
with the processors that gave it and says how they differ: the same tree written differently, and how; a difference in
prefixes or whitespace; a different result; or a different error.

### The Java processors

The JDK is the one `$JAVA_HOME` names, or else `/usr/bin/java`. `tools/java` is a Maven project that builds one jar
holding the harnesses, the drivers and Saxon-HE, at the version `pom.xml` pins:

- `xml.XercesHarness` and `xml.CatalogHarness` read documents with Xerces and resolve lookups with `javax.xml.catalog`;
- `xml.JdkHarness` reads the XInclude and xml:id suites' documents. It and the DOM bridge read the DTD a document names:
  left to itself, Java 25, unlike 21, reads its own copy of a DTD whose public identifier it knows, such as XHTML's;
- `dom.DomBridge` holds the JDK's DOM for the DOM suite, whose tests are JavaScript. Each DOM object a test touches is a
  proxy; reading an attribute or calling a method asks the Java process, over two named pipes, and waits for the answer.
  A function a test hands to the DOM, such as an error handler, is called back the same way. The process stops when a
  test runs out of time, and another takes its place;
- `xpath.SaxonHeQt3` and `xslt.SaxonHeXslt30` run a whole suite's tests from a file of jobs, with the documents,
  resources and collections each test's environment gives. The results are judged here, by the same assertions as
  exemplar's;
- `bench.Inventory` checks the benchmark datasets' documents.

`src/xslt30/saxon-js.ts` runs an XSLT test with Saxon-JS through `fn:transform`: Saxon-JS compiles the stylesheet and
reads the source itself.

## The suites

### What they cover

| Suite                      | Source                                                              | Size                                                                                                                                                     | Covers                                                                                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| XML Conformance Test Suite | `https://www.w3.org/XML/Test/xmlts20130923.tar.gz`                  | 2,585 catalog entries: 812 valid, 242 invalid, 1,498 not well-formed and 33 optional errors; 432 with expected output. 2,272 apply to the fifth edition. | XML 1.0 and 1.1, Namespaces 1.0 and 1.1                                                                                                                                                                            |
| XInclude Test Suite        | `https://www.w3.org/XML/Test/XInclude/XIncl20060927.tar.gz`         | 174 tests: 111 with an expected result and 63 that must fail. 6 are ruled out.                                                                           | XInclude 1.0, XPointer `element()` and shorthand pointers                                                                                                                                                          |
| `xml:id` Test Suite        | `https://www.w3.org/XML/2005/01/xml-id/`                            | 13 tests                                                                                                                                                 | `xml:id` 1.0. Each test must find the document's IDs, in order, and each error test must also report an `xml:id` error. The two tests that need a schema-aware processor are unsupported for exemplar.             |
| DOM Conformance Test Suite | The ECMAScript tests under `https://www.w3.org/2004/04/ecmascript/` | 1,532 test pages: 527 Level 1, 283 Level 2 and 722 Level 3 Core, with their documents, 1,659 files in all                                                | The DOM. The tests are XML descriptions that the W3C turned into ECMAScript, which the runner adapts, as jsdom did for Levels 1 and 2. The Level 3 files are published there but not linked from the suite's page. |

The Canonical XML recommendations' examples run as unit tests in exemplar's own repository. XML Catalogs has no official
suite. Its unit tests follow the recommendation's examples, and the [differential tests](#differential-tests) compare it
with the JDK's `javax.xml.catalog`.

### The suites in this repository

Each suite has a folder in `data/conformance/`, and `tools/conformance/suites.json` pins what it holds:

- the XML and XInclude suites are archives, each pinned by the SHA-256 of the archive;
- the `xml:id` suite and the DOM tests are published as separate files, so `suites.json` pins a SHA-256 for each file.

The XInclude, `xml:id` and DOM suites are committed, unpacked, and `.gitattributes` keeps them byte for byte, since line
ends and encodings are part of what they test. The XML suite is not committed: its collections may be redistributed only
as their authors publish them, so it is downloaded on first use, one archive of 627 KB, checked against its pin and
unpacked. A suite whose folder is missing is fetched the same way. The test run's global setup fetches every missing
suite once, before the test files start, and an archive is unpacked beside its folder and moved into place, so no reader
sees one half written. CI caches the downloaded suites between runs, keyed on `suites.json`. The W3C's server limits how
fast one client may fetch, so files are fetched four at a time, and a download the server answers with 429 or 503 waits
as long as it asks and tries again.

### XML configurations

Every applicable test runs under three configurations:

| Configuration | Options                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `standalone`  | The defaults: non-validating, external entities not read                                             |
| `external`    | Non-validating; external entities and DTDs read through a resolver confined to the suite's directory |
| `validating`  | Validating; external entities and DTDs read the same way                                             |

`namespaceAware` is on, except for tests marked `NAMESPACE="no"`.

**Which tests apply.** A test applies unless its `EDITION` list leaves out the edition the parser implements. Every test
that does not apply is counted as not applicable, never as passed.

### XML verdicts

What each test must do, by catalog type and configuration:

| `TYPE`    | `standalone`                                                                                                    | `external` | `validating`                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------- |
| `valid`   | Accept                                                                                                          | Accept     | Accept, with no validity error                                 |
| `invalid` | Accept                                                                                                          | Accept     | Accept, and report a validity error from the sections it tests |
| `not-wf`  | Reject. If `ENTITIES` is not `none`, the fault may sit in an entity that is not read, so accepting also passes. | Reject     | Reject                                                         |
| `error`   | Either; the verdict is recorded                                                                                 | Either     | Either                                                         |

**Invalid documents.** A validity error counts when its constraint applies in a section or production the test's
`SECTIONS` names, by a fixed map in `tools/conformance/src/xmlts/verdict.ts`: VC: Fixed Attribute Default, for example,
applies in 3.3.2 and production [60]. A document with no DOCTYPE must instead report an error from 2.8, as without one
it cannot be valid. Any validity error counts when `SECTIONS` names no part with a validity constraint, such as an
erratum, when the test is from the Namespaces recommendation, whose sections are its own, or when the processor reports
no codes.

**Corrected entries.** Two index entries name a section their document does not break, and three say their document
needs no external entity when its fault is in one. `CATALOG_CORRECTIONS` in `tools/conformance/src/xmlts/catalog.ts`
corrects them, as [`exceptions.md`](../tools/conformance/exceptions.md#catalog-corrections) explains.

**Output.** Where a test has an `OUTPUT`, the output must match it in the second canonical form. That applies under
`standalone` when `ENTITIES` is `none`, and under `external` and `validating`. Outputs for XML 1.1 documents use the 1.1
variant: an XML declaration, and character references for C0 and C1 controls.

**Rejections.** Every rejection must be an `XMLError` with a code, a line and column of at least 1, and the system id of
the document or entity where the fault is. This checks the rule that every error carries a location.

### How the runner is checked

The runner's core is plain TypeScript, in `tools/conformance/src/`, a folder for each suite: it parses the catalog,
decides which tests apply, runs each test through a processor, and judges the result. For the XML suite it finds the
catalog files `xmlconf.xml` includes as external entities and reads each one with stax-xml; each test's file resolves
against the catalog file it sits in, as XML Base requires.

The runner is proved independently of exemplar, against libxml2. libxml2's own suite program, `runxmlconf`, built from
libxml2 2.9.13, runs the suite through the libxml2 API. Its outcome for each test, with the parser options it used, is
recorded in `tools/conformance/test/fixtures/runxmlconf-2.9.13.json`. The runner reads the suite right when libxml2,
given each test's document and options as the runner reads them and called through its libxmljs4 adapter, agrees with
`runxmlconf` on every test both run, under the configuration that matches those options.

The runner's own tests are integration tests, in each package's `test/integration/`. For each suite and processor they
run real tests chosen so that between them they have every outcome the processor gives, and check each record: its mark,
and its label and reason where those matter. They run the tests in the test's own thread, as `collectSuite` does for a
suite without workers, so that coverage sees the runners; one test runs them in workers too and expects the same
records. The command line is tested through its `main` function, from collecting a suite to failing a run for each kind
of problem, and the bench through a whole run on a small generated dataset. Results and reports the tests write go to
`.vitest/reports/`, apart from the real ones. `pnpm test:coverage` holds the sources to 80% of lines, statements and
functions, and 70% of branches.

### The XInclude suite

Its catalog, `testdescr.xml`, gives each test's input and either its expected result or an error. The runner reads the
input with XInclude on, through a file resolver confined to the suite's directory:

- a test with an expected result must give it. Results are compared in Exclusive XML Canonicalization with comments,
  because the suite's expected files differ from a correct result in namespace declarations that no name uses;
- an error test must fail with an `XMLError`.

6 tests are ruled out for every processor:

- 2 expect an entity reference to stay unexpanded in the result, which no canonical form can hold, so they cannot be
  compared;
- 4 negotiate content with a live server, and the runner reads only the suite's files.

The 15 tests that use the `xpointer()` scheme are unsupported for exemplar and the JDK, which implement the `element()`
scheme and shorthand pointers only. Two tests are [disputed](#disputed-tests).

### The DOM suite

Each test page runs in a VM context of its own, with jsUnit, its level's `DOMTestCase.js`, and a test builder in place
of the browser's. The builder parses the suite's files with `DocumentBuilder`, set as the test asks:

- `validating` gives the factory the DTD validator; `expandEntityReferences`, `coalescing`, `namespaceAware`,
  `ignoringComments` and `ignoringElementContentWhitespace` set the factory and builder options of the same meaning;
- what a test does not set takes the suite's own default. Levels 1 and 2 use the JAXP configuration the suite's Java
  runner uses: not namespace-aware, not coalescing, not validating, and entity references kept, though the JDK expands
  them. Level 3 runs through an LSParser in the suite's Java runner, so it is namespace-aware;
- `signed` and `hasNullString` are fixed, as for every ECMAScript implementation.

A test that sets an attribute a DOM cannot set, such as `schemaValidating` for XML Schema, is unsupported for that DOM,
with the reason its claims give: 70 Level 3 tests are for exemplar, besides 17 that are disputed.

The JDK's DOM runs through the bridge in `tools/java`.

60 tests are [disputed](#disputed-tests):

- **Defects of the ECMAScript build:** for example, it drops the bitwise masks of `compareDocumentPosition` tests and
  the value `setUserData` returns, and three pages are not valid JavaScript.
- **Tests that contradict the DOM or each other:** for example, `domconfigurationcansetparameter03` expects
  `getNamedItemNS(null, name)` to find an entity, which Level 2's `getNamedItemNS03` says it must not.
- **Tests of union types:** 17 expect the type of an element to be a union, where the DOM gives the member of the union
  that matched.
- **Tests of an older rule for names:** five expect XML 1.0 to refuse a name character that its Fifth Edition allows.
- **Tests that allow one error:** two accept a single error from `normalizeDocument`, where the DOM may report another.

### XPath (QT3)

QT3 is the W3C test suite for XPath and XQuery: about 32,000 test cases in 428 test sets, each an expression, the
environment it runs in and assertions about its result, run here as an XPath 3.1 suite. `suites.json` pins GitHub's
archive of `w3c/qt3tests` at one commit, by SHA-256; it is downloaded and unpacked into `data/conformance/qt3/` when the
runner first needs it, which is git-ignored.

**Which tests apply.** A test is ruled out when its `spec` dependency, or its test set's, does not name XPath 3.1, as
`XP31` or an earlier version with `+`: XQuery-only tests do not apply. Every other dependency, such as
`feature higherOrderFunctions`, `language en` or `xsd-version 1.1`, is checked against the processor's claims;
`satisfied="false"` rules the test out for a processor that has what it names, and every `unicode-version` is met. A
test whose documents must be schema-validated needs `feature:schemaValidation`.

**Environments.** A test's environment gives its context item and documents bound to variables, parsed by the processor,
its statically known namespaces and its static base URI, which is otherwise the test set file's. Parameters become `let`
bindings around the expression. The documents, text resources and collections a test reads by URI are given to every
processor whose adapter can take them.

**Judging.** The processor evaluates the expression; the runner then judges its assertions as the QT3 drivers do, by
evaluating further expressions in the same processor, with `$result` bound to the result: `assert-eq` compares one item
with `eq`, which atomizes a node to its typed value, NaN equal to NaN; `assert-deep-eq` uses `deep-equal`;
`assert-permutation`, `assert-count`, `assert-type`, `assert-empty`, `assert-true`, `assert-false` and `assert`
likewise. `assert-string-value` compares the items' strings, joined by spaces, in the runner; `assert-xml` compares the
serialized result with the expected XML as trees: names by namespace and local name, and prefix unless
`ignore-prefixes`, attributes in any order, namespace declarations left out; or else asks the processor whether the
result is `deep-equal` to it, which the suite allows too. `any-of`, `all-of` and `not` combine these. An expected error
passes when its code matches, or the test accepts any; an error with another code counts as a wrong error. The
serialization assertions are not judged.

### XSLT

The W3C XSLT 3.0 suite is downloaded the same way, pinned in `suites.json`. Each test names a stylesheet, its source and
parameters, and assertions about its principal and secondary results, its messages or its error. A test for XSLT 1.0 or
2.0 only is ruled out, and the `unicode-90` test set is left out, as the suite's own catalog marks it very slow.

The results are judged here, by the same code for every processor. Another processor's result trees are read back as
exemplar's trees, as XML 1.1 when only 1.1 can hold them, so that the same assertions read them, and an `assert-xml`
with `xml-version="1.1"` compares the trees as XML 1.1 writes them, so that a namespace undeclared in a tree counts.
Three tests expect a prefix that the processor invents but do not set `ignore-prefixes`; the runner sets it for them.

## Consistency

`pnpm test` also checks that exemplar gives one answer however a document is read. For every suite document, under the
`standalone` configuration:

- **Chunk sizes:** 1, 2, 3, 7, 64 and 4,096 bytes and the whole input, through the sync and the async reader, and the
  whole input as a string. All must give the same verdict, the same canonical output, and for rejections the same error
  code and location.
- **APIs:** the cursor, the event reader, SAX and the DOM, sync and async, must give the same canonical output. The APIs
  are compared again under the `external` configuration, which reads DTDs and external entities. The DOM has no place
  for processing instructions in the DTD, which SAX and the cursor report, so it is compared with SAX told to leave them
  out.
- **Round trip:** reading, writing with the writer and reading again must give the same canonical output.

The suites hold about 2,500 small documents, so this adds seconds, not minutes.

## Fuzz tests

fast-check mutates suite documents: up to three flipped, replaced, inserted, deleted or duplicated bytes, or a
truncation, under every configuration. Each must either parse or throw an `XMLError` with a location, within 5 seconds.
It must never throw anything else, and an asynchronous reader fed the bytes in chunks of a random size must give the
same verdict, output, code and location. The mutations are in `tools/conformance/src/xmlts/mutate.ts`.

A short run is part of `pnpm test`, and exemplar's release workflow runs a long one: `EXEMPLAR_FUZZ_SCALE` multiplies
the number of runs. A failure prints its seed and path; `EXEMPLAR_FUZZ_SEED` and `EXEMPLAR_FUZZ_PATH` replay it.
exemplar's own repository fuzzes generated documents, entity bombs and deep nesting.

**Fuzzing against libxml2.** `pnpm fuzz --runs N --seed S` mutates suite documents the same way and compares exemplar's
verdict under `standalone` with libxml2's, read through libxmljs4. Documents the two already disagree on are left out,
since the suite's own run covers those. A disagreement of a kind known to be libxml2's is set aside with its reason,
such as libxml2 accepting `<!DOCTYPE` with no space after it or rejecting a namespace name that is not a URI; the rest
are left for triage in `tools/conformance/reports/fuzz.md` and `fuzz.json`, each with the mutations that reproduce it.
exemplar's release workflow runs it with 100,000 documents.

## Differential tests

`pnpm differential` runs `c14n` and `catalog`, which compare two things the suites do not cover:

- **Canonical XML:** exemplar's Canonical XML 1.0, 1.1 and Exclusive forms of every well-formed XML 1.0 suite document,
  with comments, against `xmllint --c14n`, `--c14n11` and `--exc-c14n`;
- **XML Catalogs:** exemplar's catalog resolution against `javax.xml.catalog`. The 84 lookups in
  `tools/conformance/test/fixtures/catalogs/lookups.json` cover every entry type and matching rule over the catalog
  files beside it. `pnpm test` runs them too, when a JDK is present.

The XML suite's verdicts and outputs are compared with Xerces by the conformance run itself. A disagreement is listed in
`known-differences.json`, with its reason, when the reference is wrong, and fixed in exemplar when exemplar is; any
other fails the run. The reports are `c14n.md` and `catalog.md` in `tools/conformance/reports/conformance`.

## Runtimes

- **Browsers:** vitest's browser mode runs the XML suite in Chromium, Firefox and WebKit through Playwright, in
  exemplar's release workflow: `pnpm conformance:browser`. A global setup reads the suite's catalog in Node and hands it
  to the browsers, and a Vite middleware serves the suite's files from `data/conformance/` byte for byte. Each browser
  runs every applicable test under all three configurations, with external files read from memory, and must fail exactly
  the listed tests. The other suites and the consistency check run on Node only.
- **Bun:** the command line runs the XML suite with exemplar on every exemplar change,
  `bun tools/conformance/src/cli.ts xmlts --processors exemplar`, held to the same expected-failure list.
- **Node:** runs everything.

## Performance

[benchmarking.md](benchmarking.md) describes the benchmarks. Changes are timed against `main` locally, and the full
comparison with other libraries runs in exemplar's release workflow on a fixed machine.
