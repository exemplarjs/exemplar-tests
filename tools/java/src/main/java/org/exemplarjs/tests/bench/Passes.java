package org.exemplarjs.tests.bench;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import net.sf.saxon.s9api.SaxonApiException;
import org.exemplarjs.tests.Lines;

/**
 * How the Saxon-HE drivers time a workload, inside one JVM, as the JavaScript workers time the other libraries: untimed
 * warm-up passes, then one timed pass, each prepared anew before it starts. Their numbers are a reference, from a
 * warmed JVM, not a like-for-like library.
 */
final class Passes {
  static final double NANOSECONDS_PER_MILLISECOND = 1e6;

  private Passes() {}

  /** What one document's run does and gives: the count the workload checks, a sum that `axes` may make of fractions. */
  @FunctionalInterface
  interface Run {
    double apply(int index, double[] queryMs) throws SaxonApiException;
  }

  /** The lines on stdin, in UTF-8, without the empty ones. */
  static List<String> inputLines() {
    return Lines.IN.lines().filter(line -> !line.isEmpty()).toList();
  }

  /**
   * Runs the warm-up passes and the timed pass, each with a run that `prepare` makes anew; gives the timed pass and the
   * heap in use after it, by name, for the drivers to print as JSON.
   */
  static Map<String, Object> measure(int warmups, int documentCount, int queryCount, Callable<Run> prepare)
      throws Exception {
    for (int warmup = 0; warmup < warmups; warmup++) time(prepare.call(), documentCount, queryCount);
    Map<String, Object> timed = time(prepare.call(), documentCount, queryCount);
    Runtime runtime = Runtime.getRuntime();
    timed.put("heapUsed", runtime.totalMemory() - runtime.freeMemory());
    return timed;
  }

  /**
   * Runs every document once, timing each; a document whose run throws is marked failed and counts 0. Gives the results
   * by name, an entry for each document, and for `axes` each query's milliseconds summed over them.
   */
  private static Map<String, Object> time(Run run, int documentCount, int queryCount) {
    double[] ms = new double[documentCount];
    double[] failed = new double[documentCount];
    double[] counts = new double[documentCount];
    double[] queryMs = new double[queryCount];
    for (int index = 0; index < documentCount; index++) {
      long start = System.nanoTime();
      try {
        counts[index] = run.apply(index, queryMs);
      } catch (SaxonApiException | RuntimeException | StackOverflowError error) {
        failed[index] = 1;
      }
      ms[index] = (System.nanoTime() - start) / NANOSECONDS_PER_MILLISECOND;
    }
    Map<String, Object> pass = new HashMap<>(Map.of("ms", ms, "failed", failed, "counts", counts));
    if (queryCount > 0) pass.put("queryMs", queryMs);
    return pass;
  }
}
