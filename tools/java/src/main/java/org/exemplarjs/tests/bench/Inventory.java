package org.exemplarjs.tests.bench;

import org.exemplarjs.tests.Lines;
import java.nio.file.Path;
import java.util.Map;
import org.exemplarjs.tests.xml.XercesHarness;
import org.xml.sax.SAXParseException;
import org.xml.sax.ext.DefaultHandler2;

/**
 * Checks benchmark documents with the JDK's Xerces, read as the benchmarks read them: namespace-aware, without the
 * external DTD or entities, under JDK 24's limits. Each stdin line is a path; each stdout line is "ok" or the error.
 */
public final class Inventory {
  /** JDK 24's default limits, set here so that any JDK checks under the same ones. */
  private static final Map<String, String> LIMITS = Map.of(
      "jdk.xml.entityExpansionLimit", "2500",
      "jdk.xml.totalEntitySizeLimit", "100000",
      "jdk.xml.maxGeneralEntitySizeLimit", "100000",
      "jdk.xml.maxParameterEntitySizeLimit", "15000",
      "jdk.xml.entityReplacementLimit", "100000",
      "jdk.xml.elementAttributeLimit", "200",
      "jdk.xml.maxElementDepth", "100",
      "jdk.xml.maxXMLNameLimit", "1000");

  /** Documents are read namespace-aware, as the benchmarks read them. */
  private static final boolean NAMESPACE_AWARE = true;

  public static void main(String[] args) throws Exception {
    LIMITS.forEach(System::setProperty);
    Lines.serve(fields -> check(fields[0]));
  }

  /** Parses one document; recoverable errors and warnings are ignored, as the benchmarks' reference ignores them. */
  static String check(String file) {
    try {
      XercesHarness.reader("standalone", NAMESPACE_AWARE, new DefaultHandler2()).parse(Path.of(file).toUri().toString());
      return "ok";
    } catch (SAXParseException e) {
      return normalizeSpace(e.getMessage()) + " (line " + e.getLineNumber() + ")";
    } catch (Exception | StackOverflowError e) {
      return normalizeSpace(e.toString());
    }
  }

  /** The message with each run of whitespace replaced by one space and trimmed, so that each answer is one line. */
  static String normalizeSpace(String message) {
    return String.valueOf(message).replaceAll("\\s+", " ").trim();
  }
}
