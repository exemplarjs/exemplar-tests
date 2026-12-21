package org.exemplarjs.tests.bench;

import java.util.List;
import net.sf.saxon.s9api.Processor;
import net.sf.saxon.s9api.SaxonApiException;
import net.sf.saxon.s9api.XPathCompiler;
import net.sf.saxon.s9api.XPathSelector;
import net.sf.saxon.s9api.XdmNode;
import org.exemplarjs.tests.Json;
import org.exemplarjs.tests.bench.Passes.Run;

/**
 * Times Saxon-HE on the benchmarks' XPath workloads, each pass with a processor, compiler and documents of its own,
 * parsed before it starts.
 *
 *   java -cp exemplar-tests-java.jar org.exemplarjs.tests.bench.SaxonHeXPath xpath 3 200 < queries-and-documents
 *
 * The first stdin line is how many queries follow; each query line is the query's result type (`nodes`, `number` or
 * `boolean`), a tab, and the query; every line after is a document's path. The one stdout line is JSON: the timed
 * pass's milliseconds, failures and counts for each document, in order, the heap in use after it, and for `axes`
 * each query's milliseconds summed over the documents.
 */
public final class SaxonHeXPath {
  private SaxonHeXPath() {}

  /** A query and its result type: `nodes` counts its items, `number` the number it gives, `boolean` 1 or 0. */
  private record Query(String resultType, String text) {}

  public static void main(String[] args) throws Exception {
    String workload = args[0];
    int warmups = Integer.parseInt(args[1]);
    int queryCompiles = Integer.parseInt(args[2]);
    List<String> lines = Passes.inputLines();
    int firstFileIndex = 1 + Integer.parseInt(lines.get(0).trim());
    List<Query> queries = lines.subList(1, firstFileIndex).stream()
        .map(line -> line.split("\t", 2)).map(fields -> new Query(fields[0], fields[1])).toList();
    List<String> files = lines.subList(firstFileIndex, lines.size());
    int timedQueryCount = workload.equals("axes") ? queries.size() : 0;
    System.out.println(Json.stringify(Passes.measure(warmups, files.size(), timedQueryCount,
        () -> prepare(workload, queries, files, queryCompiles))));
  }

  /** One pass's run, with a processor, compiler and documents of its own, so that it reuses nothing of another pass. */
  private static Run prepare(String workload, List<Query> queries, List<String> files, int queryCompiles)
      throws SaxonApiException {
    Processor processor = SaxonHeProcessors.standalone();
    // No cache, so that each call compiles, as exemplar's and Saxon-JS's adapters do.
    XPathCompiler compiler = processor.newXPathCompiler();
    compiler.setLanguageVersion("3.1");
    compiler.setCaching(false);
    return switch (workload) {
      case "compile" -> compileRun(compiler, queries, queryCompiles, SaxonHeProcessors.tinyDocument(processor));
      case "axes" -> axesRun(compiler, queries, SaxonHeProcessors.parse(processor, files));
      default -> xpathRun(compiler, queries, SaxonHeProcessors.parse(processor, files));
    };
  }

  /** A query ready to run over a document. */
  private static XPathSelector loadSelector(XPathCompiler compiler, String query, XdmNode document)
      throws SaxonApiException {
    if (document == null) throw new SaxonApiException("The document could not be parsed");
    XPathSelector selector = compiler.compile(query).load();
    selector.setContextItem(document);
    return selector;
  }

  /** What a query counts for over a document: its items, the number it gives, or 1 or 0 for the boolean it gives. */
  private static double resultCount(XPathCompiler compiler, Query query, XdmNode document) throws SaxonApiException {
    XPathSelector selector = loadSelector(compiler, query.text(), document);
    return switch (query.resultType()) {
      case "number" -> Double.parseDouble(selector.evaluate().itemAt(0).getStringValue());
      case "boolean" -> selector.effectiveBooleanValue() ? 1 : 0;
      default -> selector.evaluate().size();
    };
  }

  /** The `xpath` workload: every query run over a document, and the items they give counted. */
  private static Run xpathRun(XPathCompiler compiler, List<Query> queries, XdmNode[] documents) {
    return (index, queryMs) -> {
      double items = 0;
      for (Query query : queries) items += resultCount(compiler, query, documents[index]);
      return items;
    };
  }

  /** The `axes` workload: every query run over a document and timed one by one. */
  private static Run axesRun(XPathCompiler compiler, List<Query> queries, XdmNode[] documents) {
    return (index, queryMs) -> {
      double total = 0;
      for (int queryIndex = 0; queryIndex < queries.size(); queryIndex++) {
        long start = System.nanoTime();
        total += resultCount(compiler, queries.get(queryIndex), documents[index]);
        queryMs[queryIndex] += (System.nanoTime() - start) / Passes.NANOSECONDS_PER_MILLISECOND;
      }
      return total;
    };
  }

  /**
   * The `compile` workload: every query compiled `compiles` times, each copy ending in a comment of its own so that no
   * two texts are the same, and run over a one-element document.
   */
  private static Run compileRun(XPathCompiler compiler, List<Query> queries, int compiles, XdmNode tinyDocument) {
    long[] copies = {0};
    return (index, queryMs) -> {
      for (int repeat = 0; repeat < compiles; repeat++) {
        for (Query query : queries) {
          loadSelector(compiler, query.text() + " (: " + copies[0]++ + " :)", tinyDocument).evaluate();
        }
      }
      return (double) compiles * queries.size();
    };
  }
}
