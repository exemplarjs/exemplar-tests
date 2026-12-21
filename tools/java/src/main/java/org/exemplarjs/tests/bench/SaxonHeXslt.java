package org.exemplarjs.tests.bench;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.StringWriter;
import java.nio.file.Files;
import java.util.List;
import javax.xml.transform.stream.StreamSource;
import net.sf.saxon.s9api.Processor;
import net.sf.saxon.s9api.SaxonApiException;
import net.sf.saxon.s9api.Serializer;
import net.sf.saxon.s9api.XdmNode;
import net.sf.saxon.s9api.Xslt30Transformer;
import net.sf.saxon.s9api.XsltCompiler;
import net.sf.saxon.s9api.XsltExecutable;
import org.exemplarjs.tests.Json;
import org.exemplarjs.tests.bench.Passes.Run;

/**
 * Times Saxon-HE on the benchmarks' XSLT workloads, each pass with a processor, documents and compiled stylesheet of
 * its own, made before it starts.
 *
 *   java -cp exemplar-tests-java.jar org.exemplarjs.tests.bench.SaxonHeXslt xslt-html stylesheet.xsl 3 10 [catalog.xml] < documents
 *
 * Each stdin line is a document's path. The one stdout line is JSON: the timed pass's milliseconds, failures and
 * counts for each document, in order, and the heap in use after it.
 */
public final class SaxonHeXslt {
  /** What the transforming workloads' names start with, before the output method they write by. */
  private static final String TRANSFORM_PREFIX = "xslt-";

  private SaxonHeXslt() {}

  public static void main(String[] args) throws Exception {
    String workload = args[0];
    File stylesheet = new File(args[1]);
    int warmups = Integer.parseInt(args[2]);
    int stylesheetCompiles = Integer.parseInt(args[3]);
    // The catalog a stylesheet's URIs are resolved through, when the dataset names one.
    File catalog = args.length > 4 ? new File(args[4]) : null;
    List<String> files = Passes.inputLines();
    System.out.println(Json.stringify(Passes.measure(warmups, files.size(), 0,
        () -> prepare(workload, stylesheet, catalog, files, stylesheetCompiles))));
  }

  /** One pass's run, with a processor of its own, so that it reuses nothing of another pass. */
  private static Run prepare(String workload, File stylesheet, File catalog, List<String> files, int stylesheetCompiles)
      throws SaxonApiException, IOException {
    Processor processor = SaxonHeProcessors.standalone();
    if (catalog != null) SaxonHeProcessors.useCatalog(processor, catalog);
    return workload.equals("xslt-compile")
        ? compileRun(processor, stylesheet, stylesheetCompiles)
        : transformRun(processor, stylesheet, files, workload.substring(TRANSFORM_PREFIX.length()));
  }

  /**
   * A transforming workload, `xslt-html` or `xslt-xml`: every document parsed and the stylesheet compiled now, each
   * transform timed later, written unindented by the workload's method in place of the stylesheet's.
   */
  private static Run transformRun(Processor processor, File stylesheet, List<String> files, String method)
      throws SaxonApiException {
    XsltExecutable executable = processor.newXsltCompiler().compile(new StreamSource(stylesheet));
    XdmNode[] documents = SaxonHeProcessors.parse(processor, files);
    return (index, queryMs) -> {
      XdmNode document = documents[index];
      if (document == null) throw new SaxonApiException("The document could not be parsed");
      StringWriter output = new StringWriter();
      Xslt30Transformer transformer = executable.load30();
      Serializer serializer = transformer.newSerializer(output);
      serializer.setOutputProperty(Serializer.Property.METHOD, method);
      serializer.setOutputProperty(Serializer.Property.INDENT, "no");
      // A stylesheet's global variables may read the source document as their context item.
      transformer.setGlobalContextItem(document);
      // What xsl:message says is made and dropped, as the other libraries are given nowhere to write it.
      transformer.setMessageHandler(message -> {});
      transformer.applyTemplates(document, serializer);
      return output.getBuffer().length();
    };
  }

  /** The `xslt-compile` workload: the stylesheet compiled and run over a one-element document, `compiles` times. */
  private static Run compileRun(Processor processor, File stylesheet, int compiles)
      throws SaxonApiException, IOException {
    XdmNode tinyDocument = SaxonHeProcessors.tinyDocument(processor);
    // The stylesheet's text is read once, as the JavaScript adapters read it; the modules it imports are read by each compile.
    byte[] bytes = Files.readAllBytes(stylesheet.toPath());
    String systemId = stylesheet.toURI().toString();
    return (index, queryMs) -> {
      for (int repeat = 0; repeat < compiles; repeat++) {
        // Each compile has a compiler of its own, as a caller compiling a new stylesheet does.
        XsltCompiler compiler = processor.newXsltCompiler();
        XsltExecutable executable = compiler.compile(new StreamSource(new ByteArrayInputStream(bytes), systemId));
        Xslt30Transformer transformer = executable.load30();
        transformer.setMessageHandler(message -> {});
        transformer.setGlobalContextItem(tinyDocument);
        transformer.applyTemplates(tinyDocument, transformer.newSerializer(new StringWriter()));
      }
      return compiles;
    };
  }
}
