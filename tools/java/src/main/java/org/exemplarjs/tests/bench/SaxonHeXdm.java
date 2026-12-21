package org.exemplarjs.tests.bench;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.xml.transform.stream.StreamSource;
import net.sf.saxon.s9api.DocumentBuilder;
import net.sf.saxon.s9api.SaxonApiException;
import net.sf.saxon.s9api.XdmNode;
import org.exemplarjs.tests.Json;
import org.exemplarjs.tests.bench.Passes.Run;

/**
 * Times Saxon-HE building its XDM tree, the `xdm` workload, each pass with a processor and document builder of its own.
 * Every document's bytes are read before timing, so the parser decodes them but the disk is not timed. After the timed
 * pass, every document's tree is built again and all are retained, to measure the heap they hold.
 *
 *   java -cp exemplar-tests-java.jar org.exemplarjs.tests.bench.SaxonHeXdm 1 < documents
 *
 * Each stdin line is a document's path. The one stdout line is JSON: the timed pass's milliseconds, failures and
 * counts for each document, in order, the heap in use after it, and the heap every tree holds while all are retained.
 */
public final class SaxonHeXdm {
  /** GC cycles run before reading the heap, as one may leave garbage that a finalizer or reference queue frees. */
  private static final int GC_CYCLES = 3;

  private SaxonHeXdm() {}

  /** A document loaded before timing: its bytes and its location. */
  private record Document(byte[] bytes, String systemId) {
    static Document load(String file) throws IOException {
      return new Document(Files.readAllBytes(Path.of(file)), new File(file).toURI().toString());
    }
  }

  public static void main(String[] args) throws Exception {
    List<Document> documents = new ArrayList<>();
    for (String file : Passes.inputLines()) documents.add(Document.load(file));
    var measured = Passes.measure(Integer.parseInt(args[0]), documents.size(), 0, () -> xdmRun(builder(), documents));
    measured.put("retained", retained(documents));
    System.out.println(Json.stringify(measured));
  }

  /** A document builder with a processor of its own, so that a pass reuses nothing of another. */
  private static DocumentBuilder builder() {
    return SaxonHeProcessors.standalone().newDocumentBuilder();
  }

  /** Builds a document's tree. */
  private static XdmNode build(DocumentBuilder builder, Document document) throws SaxonApiException {
    StreamSource source = new StreamSource(new ByteArrayInputStream(document.bytes()), document.systemId());
    return builder.build(source);
  }

  /** The `xdm` workload: a document's tree built; every count is 0, as `xdm` counts are not checked. */
  private static Run xdmRun(DocumentBuilder builder, List<Document> documents) {
    return (index, queryMs) -> {
      build(builder, documents.get(index));
      return 0;
    };
  }

  /** The heap every document's tree holds while all are retained: in use with them, less in use before them. */
  private static long retained(List<Document> documents) {
    DocumentBuilder builder = builder();
    long before = heapAfterGc();
    List<XdmNode> trees = new ArrayList<>();
    for (Document document : documents) {
      try {
        trees.add(build(builder, document));
      } catch (SaxonApiException | RuntimeException | StackOverflowError error) {
        // A document Saxon throws on holds no tree.
      }
    }
    long after = heapAfterGc();
    return trees.isEmpty() ? 0 : after - before;
  }

  /** The heap in use once garbage is collected. */
  private static long heapAfterGc() {
    for (int i = 0; i < GC_CYCLES; i++) System.gc();
    return ManagementFactory.getMemoryMXBean().getHeapMemoryUsage().getUsed();
  }
}
