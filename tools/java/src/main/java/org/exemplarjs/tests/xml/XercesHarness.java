package org.exemplarjs.tests.xml;

import org.exemplarjs.tests.Lines;
import java.io.StringReader;
import java.net.URI;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import javax.xml.parsers.SAXParserFactory;
import org.xml.sax.Attributes;
import org.xml.sax.InputSource;
import org.xml.sax.SAXParseException;
import org.xml.sax.XMLReader;
import org.xml.sax.ext.DefaultHandler2;
import org.xml.sax.ext.Locator2;

/**
 * Parses documents with the JDK's Xerces for exemplar's differential tests. Each request is configuration, namespace
 * awareness, root directory and path; each answer is what Xerces reported of the document, or why it was rejected.
 */
public final class XercesHarness {
  /** The JDK parser's features that read outside the document: the external DTD and external entities. */
  public static final List<String> EXTERNAL_CONTENT_FEATURES = List.of(
      "http://apache.org/xml/features/nonvalidating/load-external-dtd",
      "http://xml.org/sax/features/external-general-entities",
      "http://xml.org/sax/features/external-parameter-entities");

  private XercesHarness() {}

  public static void main(String[] args) throws Exception {
    Lines.serve(fields -> parse(fields[0], Boolean.parseBoolean(fields[1]), Path.of(fields[2]), fields[3]));
  }

  /** A new reader for a configuration, reporting to a handler; only `standalone` reads no external DTD or entity. */
  public static XMLReader reader(String configuration, boolean namespaceAware, DefaultHandler2 handler) throws Exception {
    var factory = SAXParserFactory.newInstance();
    factory.setNamespaceAware(namespaceAware);
    factory.setValidating(configuration.equals("validating"));
    XMLReader reader = factory.newSAXParser().getXMLReader();
    for (String feature : EXTERNAL_CONTENT_FEATURES) reader.setFeature(feature, !configuration.equals("standalone"));
    reader.setFeature("http://xml.org/sax/features/resolve-dtd-uris", false);
    if (namespaceAware) reader.setFeature("http://xml.org/sax/features/namespace-prefixes", true);
    reader.setContentHandler(handler);
    reader.setDTDHandler(handler);
    reader.setErrorHandler(handler);
    reader.setEntityResolver(handler);
    return reader;
  }

  /** Parses one document under a configuration. */
  static Map<String, Object> parse(String configuration, boolean namespaceAware, Path root, String file) {
    var handler = new RecordingHandler(root.toAbsolutePath().normalize());
    try {
      reader(configuration, namespaceAware, handler).parse(Path.of(file).toUri().toString());
      return Map.of("version", String.valueOf(handler.version), "validityErrors", handler.validityErrors, "events", handler.events);
    } catch (SAXParseException e) {
      return Map.of("message", String.valueOf(e.getMessage()));
    } catch (Exception | StackOverflowError e) {
      return Map.of("message", e.toString());
    }
  }

  /**
   * Records what a parser reports, each event as the name of the method of the adapters' `CanonicalWriter` that writes it
   * and the method's arguments, and confines external reads to the root directory.
   */
  static final class RecordingHandler extends DefaultHandler2 {
    final Path root;
    final List<List<Object>> events = new ArrayList<>();
    int validityErrors = 0;
    Locator2 locator;
    /** The document's version, read while the locator still knows it. */
    String version;

    RecordingHandler(Path root) {
      this.root = root;
    }

    /** Adds an event; a public or system identifier it lacks is null. */
    void add(Object... event) {
      events.add(Arrays.asList(event));
    }

    @Override
    public void setDocumentLocator(org.xml.sax.Locator locator) {
      if (locator instanceof Locator2 locator2) this.locator = locator2;
    }

    @Override
    public void startElement(String uri, String local, String qName, Attributes attributes) {
      if (version == null && locator != null) version = locator.getXMLVersion();
      List<List<String>> pairs = new ArrayList<>();
      for (int i = 0; i < attributes.getLength(); i++) pairs.add(List.of(attributes.getQName(i), attributes.getValue(i)));
      add("startElement", qName, pairs);
    }

    @Override
    public void endElement(String uri, String local, String qName) {
      add("endElement", qName);
    }

    @Override
    public void characters(char[] ch, int start, int length) {
      add("text", new String(ch, start, length));
    }

    @Override
    public void ignorableWhitespace(char[] ch, int start, int length) {
      characters(ch, start, length);
    }

    @Override
    public void processingInstruction(String target, String data) {
      add("processingInstruction", target, data == null ? "" : data);
    }

    @Override
    public void notationDecl(String name, String publicId, String systemId) {
      add("notation", name, publicId, systemId);
    }

    @Override
    public void error(SAXParseException e) {
      validityErrors++;
    }

    @Override
    public InputSource resolveEntity(String name, String publicId, String baseURI, String systemId) {
      try {
        URI uri = baseURI == null ? new URI(systemId) : new URI(baseURI).resolve(systemId);
        if ("file".equals(uri.getScheme()) && Path.of(uri).toAbsolutePath().normalize().startsWith(root)) {
          return new InputSource(uri.toString());
        }
      } catch (Exception e) {
        // Anything that does not resolve to a file below the root reads as empty.
      }
      var empty = new InputSource(new StringReader(""));
      empty.setSystemId(systemId);
      return empty;
    }
  }
}
