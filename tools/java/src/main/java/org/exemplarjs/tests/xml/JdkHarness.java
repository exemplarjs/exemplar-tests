package org.exemplarjs.tests.xml;

import org.exemplarjs.tests.Lines;
import java.io.StringWriter;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.w3c.dom.Attr;
import org.w3c.dom.Document;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
import org.xml.sax.helpers.DefaultHandler;

/**
 * Runs the XInclude and xml:id suites' documents through the JDK's own parser. Each stdin line is what to give, `xml`
 * or `ids`, the settings to turn on, separated by commas, and a file, tab-separated; each stdout line is a JSON result.
 */
public final class JdkHarness {
  /** The settings a document builder can be given. */
  private static final Set<String> SETTINGS = Set.of("namespaceAware", "expandEntityReferences", "coalescing",
      "ignoringElementContentWhitespace", "ignoringComments", "xinclude", "schemaValidating", "validating");

  private JdkHarness() {}

  public static void main(String[] args) throws Exception {
    Lines.serve(fields -> {
      try {
        Document document = builder(fields[1]).parse(Path.of(fields[2]).toUri().toString());
        if (fields[0].equals("ids")) return Map.of("ids", ids(document));
        return Map.of("xml", written(document));
      } catch (Exception | StackOverflowError e) {
        return Map.of("message", String.valueOf(e.getMessage()));
      }
    });
  }

  /** A document builder with the settings named, separated by commas, turned on and the others off; only a fatal error stops it. */
  public static DocumentBuilder builder(String settings) throws Exception {
    Set<String> enabled = settings.isEmpty() ? Set.of() : Set.of(settings.split(","));
    if (!SETTINGS.containsAll(enabled)) throw new IllegalArgumentException("Unknown settings: " + settings);
    var factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(enabled.contains("namespaceAware"));
    factory.setExpandEntityReferences(enabled.contains("expandEntityReferences"));
    factory.setCoalescing(enabled.contains("coalescing"));
    factory.setIgnoringElementContentWhitespace(enabled.contains("ignoringElementContentWhitespace"));
    factory.setIgnoringComments(enabled.contains("ignoringComments"));
    factory.setXIncludeAware(enabled.contains("xinclude"));
    boolean isSchemaValidating = enabled.contains("schemaValidating");
    factory.setValidating(isSchemaValidating || enabled.contains("validating"));
    // The document names its schema itself.
    if (isSchemaValidating) factory.setAttribute("http://java.sun.com/xml/jaxp/properties/schemaLanguage", "http://www.w3.org/2001/XMLSchema");
    DocumentBuilder builder = factory.newDocumentBuilder();
    builder.setErrorHandler(new DefaultHandler());
    // Java 25, unlike 21, would read its own copy of a DTD whose public identifier it knows, not the file named.
    builder.setEntityResolver((publicId, systemId) -> publicId == null ? null : new InputSource(systemId));
    return builder;
  }

  /** A document written out as XML. */
  static String written(Document document) throws Exception {
    var transformer = TransformerFactory.newInstance().newTransformer();
    transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "yes");
    var writer = new StringWriter();
    transformer.transform(new DOMSource(document), new StreamResult(writer));
    return writer.toString();
  }

  /** The values of a document's attributes of type ID, in document order. */
  static List<String> ids(Document document) {
    List<String> found = new ArrayList<>();
    NodeList elements = document.getElementsByTagName("*");
    for (int i = 0; i < elements.getLength(); i++) {
      NamedNodeMap attributes = elements.item(i).getAttributes();
      for (int j = 0; j < attributes.getLength(); j++) {
        Attr attribute = (Attr) attributes.item(j);
        if (attribute.isId()) found.add(attribute.getValue());
      }
    }
    return found;
  }
}
