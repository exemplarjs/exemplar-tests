# exemplar-tests

The W3C conformance suites, the differential and fuzz tests, and the benchmarks for
[exemplar](https://github.com/exemplarjs/exemplar), with the suites and datasets they read.

## Which exemplar

The tests run on exemplar's build, never its sources, from a checkout of exemplar at `../exemplar`, on a matching
branch. `pnpm-workspace.yaml` links every `@exemplarjs` package to it. Build it first, with `pnpm install` and
`pnpm compile` there, and again after each change. exemplar's CI, which runs the suites on each of its changes and
releases, checks out both repositories side by side. This repository's own pull requests check format and root lint only
([docs/testing.md](docs/testing.md#where-it-runs)).

Without the checkout, `pnpm install` still succeeds, but the links lead nowhere and nothing that imports exemplar runs.

## The repository

| Package                | What it holds                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `configs/build-config` | The tsconfigs and tsdown settings the tools share                                                                    |
| `tools/common`         | Paths, files, downloads, archives, Markdown, shared constants, and the launcher for the Java harnesses               |
| `tools/java`           | A Maven project: the Java harnesses for the JDK's XML stack and the Saxon-HE drivers, built into one jar             |
| `tools/adapters`       | exemplar and the other XML and XPath libraries behind the interfaces the conformance runner and the benchmarks share |
| `tools/conformance`    | The W3C suites' runner, a folder for each suite, the report, the differentials and the fuzzer                        |
| `tools/bench`          | The benchmark harness, its dataset list and reports                                                                  |
| `data/conformance`     | The W3C suites, unpacked                                                                                             |
| `data/bench`           | The benchmark datasets                                                                                               |

## Commands

| Command                                      | What it does                                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm install`                               | Installs everything, linking exemplar's packages to `../exemplar`                                      |
| `pnpm compile`                               | Type-checks and builds the shared config, the adapters and the Java jar                                |
| `pnpm typecheck`, `pnpm lint`, `pnpm format` | Type-checks, lints and formats                                                                         |
| `pnpm knip`                                  | Finds unused files, exports and dependencies                                                           |
| `pnpm test`                                  | Runs the runner's own tests, and the consistency and short fuzz tests over the suites                  |
| `pnpm test:coverage`                         | Runs the same tests with a coverage report across every package's sources                              |
| `pnpm conformance`                           | Runs every suite with exemplar and its Java reference, held to the expected failures and differences   |
| `pnpm conformance:report`                    | Runs every suite with every processor, and writes the report comparing them                            |
| `pnpm conformance:browser`                   | Runs the XML suite in Chromium, Firefox and WebKit                                                     |
| `pnpm qt3:parse`                             | Parses every XPath 3.1 expression in QT3 with exemplar's parser, and lists where it disagrees with QT3 |
| `pnpm differential`                          | Compares exemplar's Canonical XML with libxml2's, and its catalog resolution with the JDK's            |
| `pnpm fuzz`                                  | Fuzzes mutated suite documents against libxml2, through libxmljs4                                      |
| `pnpm bench`                                 | Runs the quick benchmark set                                                                           |
| `pnpm bench:remote`                          | Runs the benchmarks on another machine over SSH, with `../exemplar`, and copies the reports back       |
| `pnpm clean:output`                          | Runs each package's `clean:output`, which removes its build and test output; benchmark reports stay    |
| `pnpm reset`                                 | Runs `clean:output`, then pnpm's own `clean` on every package                                          |

Building needs a JDK, for the Java jar; Maven comes with `tools/java`'s wrapper. The suites' Java references and
preparing a dataset need the JDK too, and the libxml2 comparisons need `xmllint`; the browser tests need Playwright's
browsers, from `pnpm exec playwright install` in `tools/conformance`; XMark needs a C compiler.

## Data

The suites and datasets are committed byte for byte (`.gitattributes` turns off line-end conversion for `data/`), except
the W3C XML suite, whose license allows redistributing it only as its authors publish it: it is downloaded on first use,
one 627 KB archive, and cached by CI. QT3, the XPath and XQuery suite, is downloaded the same way when the runner first
needs it, GitHub's 18 MB archive of `w3c/qt3tests` at a pinned commit, never committed, and cached by CI; so is the XSLT
3.0 suite, GitHub's archive of `w3c/xslt30-test`. Each is pinned by SHA-256: the suites in
`tools/conformance/suites.json`, the datasets in `tools/bench/datasets/`. A folder that is missing is downloaded or
rebuilt from its pinned source and checked again. XMark is generated on first use and never committed, because its
license is unclear; the synthetic documents are generated too.

| Data                                   | Source                                                        | License                                                          |
| -------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------- |
| XML suite, downloaded on first use     | The W3C, `https://www.w3.org/XML/Test/`                       | Each collection's own notice                                     |
| XInclude suite                         | The W3C, `https://www.w3.org/XML/Test/`                       | W3C Test Suite Licence                                           |
| `xml:id` suite                         | The W3C, `https://www.w3.org/XML/2005/01/xml-id/`             | W3C Test Suite Licence                                           |
| DOM suite                              | The W3C, `https://www.w3.org/2004/04/ecmascript/`             | W3C Software Licence                                             |
| FreeBSD documentation and DocBook DTDs | FreeBSD's documentation, tag `release/12.2.0`; xmlcharent 0.3 | FreeBSD Documentation License; xmlcharent under its OASIS notice |
| PostgreSQL documentation               | PostgreSQL, tag `REL_18_0`                                    | PostgreSQL Licence                                               |
| OpenStack manuals                      | OpenStack, tag `juno-eol`                                     | Apache-2.0, CC BY 3.0 and CC BY-SA 3.0, by book                  |
| Oxygen XML user guide                  | Syncro Soft's `oxygenxml/userguide`, a pinned commit          | CC BY-SA 4.0                                                     |
| DocBook XSL stylesheets                | docbook-xsl-nons 1.79.2                                       | DocBook XSL stylesheets license, MIT-style                       |
| DITA Open Toolkit stylesheets          | DITA-OT 4.4.2                                                 | Apache-2.0                                                       |
| Expat recordsets                       | libexpat, a pinned commit                                     | MIT                                                              |

## Documentation

- [docs/testing.md](docs/testing.md): the suites, consistency checks, fuzzers and differentials.
- [tools/conformance/exceptions.md](tools/conformance/exceptions.md): every test exemplar does not pass, and why.
- [docs/benchmarking.md](docs/benchmarking.md): how exemplar is compared with other libraries.

## License

The code is under the Apache License 2.0; see [LICENSE](LICENSE). The suites and datasets keep their own licenses,
listed above; [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES) gives each one's copyright notice and license text, and what
was changed in the datasets derived from them.
