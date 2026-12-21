package org.exemplarjs.tests.bench;

import java.io.File;
import java.io.StringReader;
import java.util.List;
import javax.xml.transform.stream.StreamSource;
import net.sf.saxon.lib.ConfigurableResourceResolver;
import net.sf.saxon.s9api.DocumentBuilder;
import net.sf.saxon.s9api.Processor;
import net.sf.saxon.s9api.SaxonApiException;
import net.sf.saxon.s9api.XdmNode;
import org.exemplarjs.tests.xml.XercesHarness;
import org.xmlresolver.ResolverFeature;

/** Saxon-HE processors as the benchmarks use them, each new, reading documents standalone, and the documents they parse. */
final class SaxonHeProcessors {
  /** How Saxon names a feature of the parser it reads documents with. */
  private static final String PARSER_FEATURE_PREFIX = "http://saxon.sf.net/feature/parserFeature?uri=";

  /** The document the compiling workloads run over: one element, so running over it costs next to nothing. */
  private static final String TINY_DOCUMENT = "<compile/>";

  private SaxonHeProcessors() {}

  /** A new processor that reads no external DTD or external entity. */
  static Processor standalone() {
    Processor processor = new Processor(false);
    for (String feature : XercesHarness.EXTERNAL_CONTENT_FEATURES) {
      processor.setConfigurationProperty(PARSER_FEATURE_PREFIX + feature.replace(":", "%3A"), false);
    }
    return processor;
  }

  /** Makes a processor resolve the URIs its stylesheets import and load through an OASIS catalog first, as `-catalog` does. */
  static void useCatalog(Processor processor, File catalog) {
    var resolver = (ConfigurableResourceResolver) processor.getUnderlyingConfiguration().getResourceResolver();
    resolver.setFeature(ResolverFeature.CATALOG_FILES, List.of(catalog.toURI().toString()));
  }

  /** Every document parsed, before any timing; one Saxon cannot parse is null, and fails when it is run. */
  static XdmNode[] parse(Processor processor, List<String> files) {
    DocumentBuilder builder = processor.newDocumentBuilder();
    XdmNode[] documents = new XdmNode[files.size()];
    for (int index = 0; index < documents.length; index++) {
      try {
        documents[index] = builder.build(new File(files.get(index)));
      } catch (SaxonApiException error) {
        // Counted as an error when the document is run.
      }
    }
    return documents;
  }

  /** The one-element document, parsed. */
  static XdmNode tinyDocument(Processor processor) throws SaxonApiException {
    return processor.newDocumentBuilder().build(new StreamSource(new StringReader(TINY_DOCUMENT)));
  }
}
