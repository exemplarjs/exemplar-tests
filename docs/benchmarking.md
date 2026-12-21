# exemplar benchmarking

The benchmarks have two jobs:

- back exemplar's speed claims with honest, repeatable comparisons against the other JavaScript XML libraries;
- show whether a change makes exemplar faster or slower than `main`.

They sit beside the conformance runner, which shares their adapters.

## Terms

| Term            | Meaning                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Adapter         | The code that drives one library through a common interface, in `tools/adapters`.                                              |
| Workload        | A task every library performs the same way, such as reading every name, attribute and text.                                    |
| Dataset         | A set of documents a workload runs over.                                                                                       |
| Round           | One timed pass of a workload over a dataset.                                                                                   |
| Interleaving    | Running every library's round 1, then every library's round 2, and so on, so slow drift on the machine affects them all alike. |
| Noise           | The spread between the rounds of one variant: what a real difference must exceed.                                              |
| Retained memory | Memory still in use after a forced garbage collection, with the results held: heap, and native memory where it can be counted. |
| Peak RSS        | The most memory the process used at once.                                                                                      |

## Where things are

The harness, workloads, dataset list and reports are in `tools/bench`, and one adapter per library in `tools/adapters`;
the [README](../README.md#the-repository) lists every package. `pnpm bench` runs the benchmarks.

`pnpm bench:remote` runs them on another machine over SSH, `SSH_BENCH_TARGET` or `bench` by default, which needs Node,
pnpm and rsync; libxmljs4 brings prebuilt binaries for Linux and Apple silicon, and elsewhere needs `make` and a C++
compiler to build one. It needs the [`exemplar`](https://github.com/exemplarjs/exemplar) checkout beside this one, whose
build it benchmarks. It syncs both checkouts into `exemplar` and `exemplar-tests` in the remote's home directory, with
the datasets but without `node_modules`, builds, history or reports. There it switches to the Node version
`.node-version` pins, when the remote has fnm, then builds exemplar, installs and compiles this repository, and runs
`bench` with the same arguments, such as `pnpm bench:remote run --datasets xmark`, then copies the reports back into
`tools/bench/reports`. The report names the exemplar commit benchmarked, which `EXEMPLAR_COMMIT` passes on. A dedicated
machine keeps backups, indexing and other work from skewing the timings.

## Libraries

| Library                | Styles                                            | Runtimes          |
| ---------------------- | ------------------------------------------------- | ----------------- |
| exemplar               | Pull, events, push, DOM, XDM, writer; XPath, XSLT | All               |
| exemplar-async         | XSLT by `compileAsync` and `transformAsync`       | All               |
| sax                    | Push                                              | All               |
| saxes                  | Push                                              | All               |
| saxen                  | Push                                              | All               |
| stax-xml               | Pull, events, writer                              | All               |
| txml                   | Tree                                              | All               |
| fast-xml-parser        | Object, writer                                    | All               |
| htmlparser2 (XML mode) | Push                                              | All               |
| @xmldom/xmldom         | DOM, serializer                                   | All               |
| libxmljs4              | DOM, push (native libxml2)                        | Node only         |
| Saxon-JS 2             | XDM tree, through its own parser; XPath, XSLT     | Node and browsers |
| Saxon-HE               | XPath, XSLT, as a reference timed in its own JVM  | Java              |

Versions are pinned exactly in the catalog in `pnpm-workspace.yaml` and updated deliberately, each update in a change of
its own.

**Settings.** Each library runs with its own defaults, except where they would give wrong data, and with namespace
processing on wherever it offers it, as exemplar does by default:

- sax, saxes, saxen and stax-xml process namespaces, saxen with the `xml` prefix bound; htmlparser2 has no namespace
  processing. saxen's namespace mode renames prefixes, so its correctness check alone reads without it. The checked
  counts cannot tell whether a library processes namespaces: they take local names and leave out `xmlns` attributes by
  their names;
- sax rejects HTML entity names in XML (`strictEntities`), in the timed runs as in its check;
- txml keeps whitespace and decodes entities, and fast-xml-parser keeps attributes, order and values as written and
  decodes character references (`htmlEntities`), timed as in its check, which also runs its validator;
- @xmldom/xmldom keeps its default of recording each node's location;
- libxml2 replaces entities and applies the attribute defaults the internal subset declares, as the XML specification
  asks.

libxmljs4 loads its prebuilt binary, or compiles one, in an install script, so it needs pnpm's permission to run it.

The JDK's Xerces is an XML parser in `tools/adapters` too, without timed workloads. It checks correctness and
conformance only, because a JVM cannot be timed fairly against an in-process library.

Saxon-HE is the one exception, on the `xdm`, XPath and XSLT workloads only, as the processor exemplar's XDM tree, XPath
and XSLT are measured against. It times itself inside its JVM (`bench.SaxonHeXdm`, `bench.SaxonHeXPath` and
`bench.SaxonHeXslt` in `tools/java`), with the same steps as the workers: the same number of untimed
[warm-up passes](#warm-up), then one timed pass, document by document. Each pass has a `Processor` of its own, with its
documents parsed and its stylesheet or `XPathCompiler` made before the pass starts. Its JVM starts outside the time, so
it stands for a long-running Java service and is shown as a reference, not as a library in Node. It reads documents with
the JDK's parser, standalone as every library does, with the external DTD and external general and parameter entities
turned off, and is judged by exemplar's output check. On the XPath workloads its compiler keeps no compiled expressions
(`XPathCompiler.setCaching(false)`), so it compiles each query every time it runs one, as exemplar's and Saxon-JS's
adapters do. In `xdm` it builds its default tree, the TinyTree, from each document's bytes, read before timing, so its
parser decodes them in the time; after the timed pass it builds every tree again, keeps them all, and reports the Java
heap they hold, measured after forced collections as the workers measure theirs.

## Adapters

Each adapter is an `XmlParser`, with the workloads the benchmarks time:

- the library's name and version;
- `parse(source, configuration, form)`, which returns a document in the first or second canonical form, the forms the
  conformance runner compares, or a rejection carrying the error's code, line, column and system id where the library
  gives them;
- its workloads, and `run(workload, input)`, which performs one.

A tree library's adapter also has `build(input, workload)`, which returns the tree a tree workload builds, for the
retained-memory measure.

An adapter uses each library the way that library's documentation recommends for the task, with the settings that make
it parse XML correctly. For example: sax in strict mode, stax-xml in document mode, and saxen with its decoder called on
every text and attribute value.

## Correct output first

Before a library is timed on a dataset, its canonical output for every document is compared with exemplar's, in a
process of its own, as each timed round is, and from the same input: each document's bytes, which a library that reads
only strings decodes by its BOM or declaration, as its timed rounds do. exemplar's own output is checked against Xerces
on the XML suite by the conformance run.

The comparison decides what each library is timed on:

- **Speed counts correct output only.** A library's speed is its time on the documents it reads correctly: its output
  matches the reference exactly, and it does not throw while timed. Documents it rejects or reads wrongly are left out
  of its speed. Otherwise a library that gives up early would be credited with the text it never read: on the FreeBSD
  documentation as published, saxes and stax-xml stop at the first entity they cannot read in 90% of the documents,
  after about a fifth of the text.
- **Coverage.** The report says how many documents, and what share of their bytes, each library reads correctly. A
  library that reads only part of a dataset is timed on that part, which is not the set exemplar is timed on, so the
  report grades it by that share:
  - all of it: shown as measured, in gray;
  - 95% or more: its speed marked ‡, in orange;
  - from 50% up to 95%: its speed marked ‡, in red;
  - under 50%: FAILED, with no speed. The part is chosen by what the library can read, not by chance, and below half it
    says too little about the dataset.

  exemplar's bars are always blue.

- **Left out for everyone.** Documents the reference rejects count for no library, and a document exemplar throws on
  while timed counts against exemplar alone. Preparation keeps only documents that Xerces accepts, so such a rejection
  is a disagreement between exemplar and Xerces, which the report shows. It leaves out documents that both accept but
  read differently, as Saxon-HE reads with Xerces: its XPath and XSLT results would be judged on another document.

The report also counts, for every library, the documents it throws on and those it reads wrongly, and shows the first
difference.

## Workloads

| Workload       | What each library does                                                                          | Libraries                                         |
| -------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `read`         | Read every element name, attribute name and value, and text, all decoded                        | Pull and push                                     |
| `tree`         | Build the library's own tree or object                                                          | Tree, DOM and object                              |
| `xdm`          | Build an XDM tree, the data model XPath, XQuery and XSLT run on                                 | exemplar, Saxon-JS 2 and Saxon-HE                 |
| `xpath`        | Run a set of XPath queries over each document, parsed before timing                             | exemplar and the XPath processors                 |
| `axes`         | Time tree walks along every axis one by one over each document, parsed before timing            | exemplar and the XPath processors                 |
| `compile`      | Compile the dataset's XPath queries, each copy unique, and run them over a one-element document | exemplar and the XPath processors                 |
| `xslt-html`    | Run the dataset's stylesheet over each document, parsed and compiled before timing, to HTML     | exemplar, exemplar-async, Saxon-JS 2 and Saxon-HE |
| `xslt-xml`     | `xslt-html`, serializing the result by the XML method                                           | exemplar, exemplar-async, Saxon-JS 2 and Saxon-HE |
| `xslt-compile` | Compile the dataset's stylesheet 10 times, running each over a one-element document             | exemplar, exemplar-async, Saxon-JS 2 and Saxon-HE |
| `stream`       | `read`, from a file streamed by Node in 64 KB chunks, in bounded memory                         | Those that stream                                 |
| `small`        | `read`, over thousands of documents of 2–20 KB, to show per-document overhead                   | Pull and push                                     |
| `write`        | Serialize a prepared document: the library's own events, read before timing                     | Those with writers                                |
| `dtd`          | `read`, of a one-element document with a large DTD read from files                              | Those that read DTDs                              |

A library with no style for a workload shows "–".

Saxon-JS 2 runs as `saxon-js-2`, from the `saxon-js` package. It sets globals as it loads, so every runner loads one
library per process or worker.

Saxon-JS builds one tree, the XDM tree its XPath and XSLT run on, so it takes part in `xdm` and not in `tree`; exemplar
builds its DOM in `tree` and its XDM tree in `xdm`. In both, exemplar's output check reads through its cursor, as for
every workload.

In `xpath`, each library parses every document into its own tree before timing, then runs the dataset's queries over it,
through the same XPath adapters the QT3 runner uses: XMark's own queries on XMark, those XPath 3.1 can state without
element constructors, with its joins cut to 200 people and its `order by` written with `fn:sort`; and on every other
dataset a general set, with wildcard namespaces so that it fits any vocabulary, of names, attributes, text, positions
and ancestors. The count of items the queries return is the workload's count, which must equal exemplar's.

In `axes`, only XMark, whose names its queries use, each library runs 64 tree walks over its parsed tree, one at a time
and timed one by one: every axis, positions after `//` and on steps, predicates, unions and string values, then the
operations that need only part of a path: existence tests, first items, counts of paths and quantifiers. A walk returns
its nodes and the workload counts them, so that every library visits each node rather than counting a path without
walking it; a query that gives a number counts as that number, and one that gives a boolean as 1 or 0. The sum is the
workload's count, which must equal exemplar's. Besides the workload's total, the report shows each query's best time
over the rounds and how many times exemplar's it is.

In `compile`, each library compiles the same queries 200 times over, every copy ending in a comment of its own, such as
`(: 41 :)`, so that no library's cache of compiled expressions can answer, and runs each over a one-element document,
which costs next to nothing. It goes through each library's documented evaluation call, as none of them documents a
compile-only one, so a little evaluation is in the time; the report shows expressions per second. Only XMark, for its
own queries, and OpenStack, for the general ones, run it, from their first document; the query set is all it needs.

The XSLT workloads run only on the datasets that name a stylesheet in `datasets.json`. Three are written for these
tests, in `tools/bench/stylesheets`: `docbook5.xsl` on the simplified FreeBSD docs, `rowset.xsl` on the Expat recordsets
and `xmark.xsl` on XMark. The others are published stylesheets, each fetched as a dataset of its own: the DocBook
project's `html/docbook.xsl`, from `docbook-xsl`, on OpenStack and the PostgreSQL book, and DITA-OT's `dita2html5.xsl`,
from `dita-ot`, on the Oxygen XML user guide. The DocBook stylesheets declare entities in external files, so exemplar
reads their modules with external entities allowed, and Saxon-JS 2's `xslt3`, which reads no external entities, cannot
compile them and fails every document. DITA-OT's modules import one another by `plugin:` URIs, and each transform reads
strings files by them, which DITA-OT's catalog, `catalog-dita.xml`, and the catalogs it chains to map to files: exemplar
resolves them through `@exemplarjs/catalog`, with one resolver for each pass, and Saxon-HE through its resource
resolver, given the catalog as its `-catalog` option gives it. Saxon-JS 2's `xslt3` reads no catalog, so it cannot
compile them, and fails every document. In `xslt-html` and `xslt-xml`, each library parses every document into its own
tree and compiles the stylesheet before timing, then transforms each document and serializes the principal result to a
string, unindented, by the HTML or the XML method; the count is the result's length. Each library is given the method
through its own API, in place of the stylesheet's `xsl:output`: exemplar's `serialization` option, Saxon-JS's
`outputProperties` and Saxon-HE's `Serializer` properties. exemplar runs it by `compile` and `transform`, exemplar-async
by `compileAsync` and `transformAsync`, which reads documents as exemplar does and is judged by exemplar's output check.
Saxon-JS compiles a stylesheet only by its command-line compiler, which writes it as SEF, or by `fn:transform`, which
compiles it on every call. So in the transforms it runs the SEF that `xslt3` wrote before timing, kept in the system's
temporary folder until any stylesheet in its folder, which it may import, or `xslt3` changes, and reuses the
stylesheet's internal form from one transform to the next within a pass. The counts are not checked: processors
serialize in ways the specification leaves open, and `generate-id()` gives ids whose length depends on how many trees a
process has built.

In `xslt-compile`, each library compiles the stylesheet 10 times and runs each compiled stylesheet over a one-element
document, from the dataset's first document only. exemplar uses a new compiler each time, as a caller compiling a
stylesheet does; Saxon-JS goes through `fn:transform` with the stylesheet as text, which it does not cache. The report
shows stylesheets per second.

In `stream`, every library reads the file as Node streams it, through `createReadStream` in 64 KB chunks: exemplar
through its async reader (`createAsyncStreamReader` and `forEachEvent`, as its guide reads files), stax-xml through its
async `StreamReader` told the encoding the first chunk names, and the push parsers, which take strings, through text
decoded chunk by chunk by the encoding the first chunk's BOM or declaration names, as `read` decodes whole documents.

**Checked counts.** The output check runs untimed, so in `read`, `small`, `stream` and `dtd` the timed code is checked
too. Each adapter counts the same content in each document: the local names of elements and attributes, attribute
values, text and CDATA inside the root element, and processing instructions' targets and data, leaving out namespace
declarations and an XML declaration reported as an instruction. A document whose count differs from exemplar's is left
out of the library's speed, as if it had read the document wrongly.

## Datasets

Every dataset is public and lets its results be published. Each is listed in `tools/bench/datasets.json` with its
source, version and license, and is committed in `data/bench/<name>/`, byte for byte, with its inventory. XMark is the
exception: its license is unclear, so it is generated on first use and never committed.
`tools/bench/datasets/<name>.json` pins a SHA-256 for every file a fetched dataset holds; for XMark that covers the
generator's source and its output. A derived dataset is rebuilt from its pinned source and checked by Xerces. A dataset
whose folder is missing is downloaded or rebuilt from its pinned source and checked. `bench pin <name>` downloads a
dataset again and writes its manifest.

**Preparation.** Once a dataset's files are in place, the JDK's Xerces checks every document the dataset selects, read
as the benchmarks read it: namespace-aware, without the external DTD or entities, and under JDK 24's limits, which the
check sets itself so that any JDK applies the same ones. A document it accepts must also have the same canonical output
from Xerces and exemplar. The documents that pass form the dataset's inventory, `.inventory.json` in its folder, which
also lists those left out and why. Only the inventory is benchmarked. Preparing a dataset therefore needs a JDK:
`$JAVA_HOME/bin/java`, or `/usr/bin/java`.

**Synthetic.** A generator with a fixed seed builds documents shaped like technical documentation: 1.2 attributes per
element on average, text in 60% of elements, an entity reference in 5% of text runs, and 1% non-ASCII words.

A scaling series runs at 100 K and 1 M elements. Time per element must stay flat as size grows, which catches O(N²)
behaviour that a fixed corpus hides.

**Real documents and standard benchmarks:**

| Dataset                      | Version                                                                  | Size                                                    | License                                                          | What it exercises                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FreeBSD documentation        | Tag `release/12.2.0`, with the DocBook ISO entity sets of xmlcharent 0.3 | 2,564 files, 86 MB                                      | FreeBSD Documentation License; xmlcharent under its OASIS notice | Technical documentation in DocBook 5: internal subsets, eight encodings, namespaces, and documents of every size. Read without their DTDs, as every dataset is, so references to the entities the DTDs declare are not expanded |
| PostgreSQL documentation     | Tag `REL_18_0`                                                           | One file, 12 MB                                         | PostgreSQL Licence                                               | One large book in DocBook 4.5, without namespaces                                                                                                                                                                               |
| OpenStack manuals            | Tag `juno-eol`                                                           | 1,016 files, 7.7 MB                                     | Apache-2.0, CC BY 3.0 and CC BY-SA 3.0, by book                  | Small DocBook 5 documents, half of them with XInclude elements, which are read as elements                                                                                                                                      |
| Oxygen XML user guide        | Commit `fbb948f5`, preprocessed by DITA-OT 4.4.2                         | 2,058 files, 25 MB                                      | CC BY-SA 4.0                                                     | DITA topics as DITA-OT hands them to its HTML5 stylesheets, which resolve their modules through DITA-OT's catalog                                                                                                               |
| XMark                        | `xmlgen` source pinned by hash, factor 1                                 | 116 MB                                                  | Unclear, so generated locally and never redistributed            | The standard academic benchmark: long text and mixed content                                                                                                                                                                    |
| Expat recordsets             | A pinned commit: `ns_att_test.xml` and `recset.xml`                      | 66 MB                                                   | MIT                                                              | Rows of 28 attributes with prefixed names                                                                                                                                                                                       |
| DocBook DTD with entity sets | From the FreeBSD documentation's sources                                 | 20 copies of a one-element document, with 2.3 MB of DTD | FreeBSD Documentation License; xmlcharent under its OASIS notice | DTD parsing: DocBook 5.0's content models, attribute lists and defaults and parameter entities, and 14,208 entity declarations in FreeBSD's author and manual-page sets and the ISO character sets                              |

- The FreeBSD documentation runs as two copies of its sources, `freebsd-doc-source`, which supplies files and runs
  nothing: `freebsd-doc`, as published but with its LF line endings turned into CRLF, and `freebsd-doc-simplified`, made
  from `freebsd-doc`.
- **Simplified** means plain XML: every entity resolved and the DOCTYPE removed. As published, the documents declare
  entities in internal subsets and in DTDs the benchmarks do not read, and many libraries cannot read an internal subset
  at all, so most libraries fail on most documents and their speeds cover only small parts of the dataset. Simplified,
  every library is compared on the same content, while `freebsd-doc` keeps measuring the documents as published.
- xmllint builds the simplified copy from each `freebsd-doc` document that has a DOCTYPE. It reads the document with its
  DTDs through FreeBSD's catalogs, each translation's own first, which checks it, replaces every entity, removes the
  DOCTYPE, and writes UTF-8 with each namespace declared once. A document xmllint fails on, being malformed, using an
  entity no DTD declares, or needing a DTD the archive does not hold, is left out with xmllint's error, and Xerces then
  checks the rest as for every dataset. Documents without a DOCTYPE are not rewritten: most are parts of books, which
  hold them.
- The DocBook DTD dataset, `dtd`, copies `docbook50.dtd`, FreeBSD's `authors.ent` and `man-refs.ent` and the 19 ISO
  character entity sets from `freebsd-doc-source`, and generates `all.dtd`, which reads them all, and 20 copies of a
  document that refers to it. The element takes its namespace from DocBook's attribute defaults and holds an author's
  name and three characters, so a library that skips the DTD counts differently. It runs only `dtd`, and its speeds
  count the DTD files with each copy, as the bytes each parse reads; the copies give V8 the parses it needs to optimize.
- The stylesheets fetched as datasets run nothing themselves. `docbook-xsl` holds the parts of docbook-xsl-nons 1.79.2
  that the HTML output reads: `common`, `html`, `lib`, `highlighting`, `VERSION.xsl` and its license. `dita-ot` holds
  what DITA-OT 4.4.2's HTML5 output reads: its HTML5 and common base stylesheets, the line-break module it imports, the
  strings and variables it reads for each language, `config/messages.xml`, and every catalog file of the release.
- The Oxygen XML user guide runs as two copies too. `oxygen-userguide-source` holds the guide's DITA files, without its
  images, and runs nothing. `oxygen-userguide` is what DITA-OT 4.4.2 makes of its book map, filtered for Oxygen XML
  Editor: the topics its HTML5 build keeps in its temporary folder, with keys and content references resolved and each
  element's DITA class written into a `class` attribute, so that they are read without DTDs. DITA-OT runs from its
  release, which is unpacked below `data/bench/tools`, untracked. The topics lose the two processing instructions that
  hold the path of DITA-OT's temporary folder, which the HTML5 stylesheets read but never output.
- The PostgreSQL book is assembled with xmllint in the same way, as PostgreSQL's own build does, but keeps its DOCTYPE.
  It is built from the about 400 files that its internal subset includes as external entities. The sources and the
  DocBook 4.5 DTD are a dataset of their own, `postgresql-doc-source`, which supplies files and runs nothing.

## Method

- **No DTDs, but in `dtd`.** Every library, exemplar included, reads each document standalone: without its external DTD
  or external entities, which most of the libraries cannot read. Entities an internal subset declares are expanded. The
  `dtd` workload alone reads the DTD and entities a document refers to, as files below its dataset's folder: exemplar
  through its cursor and file resolver, under its default limits, and libxml2 through libxmljs4's `parseXml` with
  `dtdload`, which builds a tree, as its SAX parser reads no DTD; the tree of one element costs next to nothing beside
  the DTD. Its output check reads the same way.
- **Isolation.** Each round of each combination of library, workload and dataset runs in a fresh child process, so one
  library's compiled code and heap cannot affect another's.
- <a id="warm-up"></a>**Warm-up.** Each round makes untimed warm-up passes before its timed one, one unless `--warmups`
  says otherwise, and every library makes the same number, Saxon-HE in its JVM too. Every pass, warm-up or timed, starts
  from a new adapter and prepares its inputs anew: the library's factories, parsers, builders, compilers and caches, the
  trees parsed and the stylesheet compiled before timing, so nothing a warm-up built reaches the timed pass. A library
  that builds an index on a tree when first asked, such as an element index by name, builds it again in the timed pass,
  and within a pass it serves every query on that tree. What passes share is the documents' bytes and text, loaded once,
  each library's loaded code, as the runtime has compiled it, and files written before timing, such as Saxon-JS's SEF.
  No garbage collection is forced between the warm-ups and the timed pass, in the workers or the JVM, as a real program
  would not force one. So the timed pass also clears away what the warm-ups left, as a long-running program parsing one
  document after another does: V8 collects JavaScript trees, mostly on its helper threads, and libxmljs4 frees libxml2's
  trees on the main thread through finalizers. A forced collection would leave that cost out for native trees and start
  JavaScript libraries on a shrunken heap: on XMark's `tree`, it made libxmljs4 40% faster and exemplar 12% slower.
- **Rounds.** Three rounds run interleaved across libraries, each round starting one library further on, so that no
  library always runs first. The best and the median are reported.
- **Input.** Documents are loaded into memory before timing, as bytes, so disk speed is not measured. `stream` is the
  exception: reading the file is the point. Every library starts from the bytes, as a program that has read a file does:
  exemplar, libxmljs4, stax-xml and Saxon-HE are given them, and stax-xml is told the encoding the BOM or declaration
  names; the libraries that take only strings decode them by the same encoding inside the timed pass, with
  `TextDecoder`, or with `Buffer` for ISO-8859-1, which `TextDecoder` reads as windows-1252.
- **Heap.** `pnpm bench` runs the harness and its workers with a 16 GB heap limit, so that XMark's trees fit. Every Node
  worker and Saxon-HE's JVM start with a 1 GB heap, so a short timed pass does not depend on when either first grows its
  heap, and neither starts with more room than the other.
- **Measures:**
  - throughput, as input MB/s over the documents a library reads correctly;
  - ns per event, with events counted once per dataset, as each markup start and each non-blank text run;
  - retained memory, for `tree` and `xdm`: what every document's tree holds with all of them kept at once, each built
    from the document's bytes as when timed, so text a library decodes and a tree keeps, such as substrings that hold on
    to the whole document, counts against it; as heap, native memory V8 is told of, and native memory a library reports
    itself, as libxmljs4 does; for Saxon-HE, the Java heap;
  - peak RSS, from `process.resourceUsage().maxRSS`.
- **Records.** Every report carries the machine, the Node and V8 versions, the library versions, each dataset's version
  and the commit.

## Comparing a change with `main`

`EXEMPLAR_BASELINE` names another built checkout of exemplar, usually of `main`, which the bench then times as the
library `exemplar@main`, in the same interleaved rounds as the sibling checkout's `exemplar`. `run` takes the datasets,
workloads, libraries, number of rounds and, with `--warmups`, number of warm-up passes:

```bash
EXEMPLAR_BASELINE=$HOME/exemplar-main pnpm --filter @exemplarjs/bench bench run --datasets xmark,freebsd-doc --workloads read,tree --libraries exemplar,exemplar@main --rounds 10
```

The baseline needs only its packages' `dist`: `pnpm install` and `pnpm compile` in that checkout. A baseline from before
the xdm package has no `xdm` workload. `bench:remote` does not pass `EXEMPLAR_BASELINE` on, so to compare on the bench
machine, build the baseline there and run the bench in a shell on it.

The baseline's output is not checked, only its counts. It decodes with its own checkout's `encodings-cjk`, when that
checkout has one.

## Published numbers

Shared CI runners vary from run to run, so the numbers exemplar publishes come from one fixed machine. That machine runs
the full matrix in exemplar's release workflow, on Node: every library, every workload and every dataset.

Each run writes its measurements to `reports/bench.json`, then the report from them: Markdown pages in `reports`, with
their charts drawn by Vega-Lite as SVG in `reports/charts`. `pnpm --filter @exemplarjs/bench report` writes the pages
and charts again from `reports/bench.json`, or from the file it is given, without timing anything, so a change to the
report needs no new run. The pages are:

- **`README.md`, the landing page:** what the benchmarks are, what each page holds, and at a glance, for every test, the
  fastest library besides exemplar and each library's speed as a percentage of exemplar's: the geometric mean over the
  datasets both read in full or nearly ([coverage](#correct-output-first) 95% or more).
- **A page for each kind of library:** `reading.md` (`read`, `stream`, `small`, `dtd` and `write`), `trees.md` (`tree`
  and the memory its trees hold), `xpath.md` (`xdm` and its memory, `xpath`, `compile` and `axes`, with each tree walk's
  time) and `xslt.md` (`xslt-html`, `xslt-xml` and `xslt-compile`, with the stylesheet each dataset runs). Each lists
  the libraries it compares, then gives each test a chart, with a panel per dataset, and a table, with a row per dataset
  and a column per library, and ends with how its tests work and, folded away, the raw measurements. A cell gives a
  library's speed over the documents it read correctly, marked ‡ or shown as FAILED by coverage; exemplar's bars are
  blue, another way of running exemplar's light blue, and the others' colored by coverage.
- **`datasets.md`:** what each dataset stands for, from `summary` and `about` in `datasets.json`, with its size,
  version, license and the documents preparation left out, and how much of it each library read correctly, with the
  first difference from exemplar's output.
- **`method.md`:** how to read the numbers and the rules every test follows.

The descriptions of tests, libraries and datasets come from the code and `datasets.json` when the pages are written, so
rewriting the pages of an earlier run gives that run's numbers with the current text.

**Over time.** No results are stored in the repository. Release results are kept as CI artifacts.
