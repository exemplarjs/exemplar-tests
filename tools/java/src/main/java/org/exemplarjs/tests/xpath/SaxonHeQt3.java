package org.exemplarjs.tests.xpath;

import org.exemplarjs.tests.JobDriver;
import java.io.File;
import java.io.IOException;
import java.io.Reader;
import java.net.URI;
import java.nio.charset.Charset;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.xml.transform.stream.StreamSource;
import net.sf.saxon.Configuration;
import net.sf.saxon.lib.ResourceResolver;
import net.sf.saxon.lib.StandardUnparsedTextResolver;
import net.sf.saxon.s9api.QName;
import net.sf.saxon.s9api.XPathCompiler;
import net.sf.saxon.s9api.XPathSelector;
import net.sf.saxon.s9api.XdmItem;
import net.sf.saxon.s9api.XdmMap;
import net.sf.saxon.s9api.XdmNode;
import net.sf.saxon.s9api.XdmValue;
import net.sf.saxon.trans.XPathException;

/**
 * Runs the tests of the W3C QT3 suite with Saxon-HE as XPath 3.1, as the conformance tool's `qt3/saxon-he.ts`
 * describes them. A job's result is the error its expression raised, or the `queryResults` of the job's `queries`:
 * each the string an expression over `$result` gives, or null when that raises an error.
 */
public class SaxonHeQt3 extends JobDriver {
  private static final Map<String, String> NAMESPACES = Map.of(
      "xs", "http://www.w3.org/2001/XMLSchema",
      "fn", "http://www.w3.org/2005/xpath-functions",
      "math", "http://www.w3.org/2005/xpath-functions/math",
      "map", "http://www.w3.org/2005/xpath-functions/map",
      "array", "http://www.w3.org/2005/xpath-functions/array",
      "err", ERROR_NAMESPACE);

  /** The files of the documents the test being run reads by URI. */
  private Map<String, XdmValue> documentFiles = Map.of();

  /** The text resources of the test being run, by URI. */
  private final Map<URI, XdmMap> textResources = new HashMap<>();

  /** Reads text resources as Saxon does by default: by declared encoding, BOM or XML declaration, reporting bad bytes. */
  private final StandardUnparsedTextResolver standardTextResolver = new StandardUnparsedTextResolver();

  private SaxonHeQt3() {
    ResourceResolver standardResolver = configuration.getResourceResolver();
    configuration.setResourceResolver(request -> {
      XdmValue file = documentFiles.get(request.uri);
      // A URI the test does not supply is Saxon's own to resolve, its checks included.
      if (file == null) return standardResolver.resolve(request);
      try {
        // The document is the file's, under the URI the test reads it by.
        return new StreamSource(Files.newInputStream(new File(file.itemAt(0).getStringValue()).toPath()), request.uri);
      } catch (IOException e) {
        throw new XPathException("Cannot read " + file, "FODC0002");
      }
    });
    configuration.setUnparsedTextURIResolver(this::resolveTextResource);
  }

  public static void main(String[] args) throws Exception {
    new SaxonHeQt3().run(args);
  }

  /** A text resource of the test being run, from its file, in the encoding the test declares for it; otherwise the file the URI names. */
  private Reader resolveTextResource(URI uri, String encoding, Configuration configuration) throws XPathException {
    // An encoding argument that names no encoding is an error, whatever the resource declares.
    if (encoding != null && !isSupported(encoding)) throw new XPathException("Unsupported encoding " + encoding, "FOUT1190");
    XdmMap resource = textResources.get(uri);
    if (resource == null) return standardTextResolver.resolve(uri, encoding, configuration);
    String declared = stringValue(resource, "encoding");
    URI file = new File(stringValue(resource, "file")).toURI();
    return standardTextResolver.resolve(file, declared != null ? declared : encoding, configuration);
  }

  /** Whether Java has an encoding by this name. */
  private static boolean isSupported(String encoding) {
    try {
      return Charset.isSupported(encoding);
    } catch (IllegalArgumentException e) {
      return false;
    }
  }

  /** The value of an expression of a job's, in the job's static and dynamic context; `result` is bound when given. */
  private XdmValue evaluate(XdmMap job, String expression, XdmValue result) throws Exception {
    Map<String, String> namespaces = new HashMap<>(NAMESPACES);
    entries(job, "namespaces").forEach((prefix, uri) -> namespaces.put(prefix, uri.itemAt(0).getStringValue()));
    XPathCompiler compiler = compiler(stringValue(job, "staticBaseURI"), namespaces);
    compiler.setBackwardsCompatible(booleanValue(job, "backwardsCompatible"));
    for (XdmMap format : objects(job, "decimalFormats")) {
      String name = stringValue(format, "name");
      for (Map.Entry<String, XdmValue> property : entries(format, "properties").entrySet()) {
        String value = property.getValue().itemAt(0).getStringValue();
        if (name == null) compiler.setDecimalFormatProperty(property.getKey(), value);
        else compiler.setDecimalFormatProperty(QName.fromEQName(name), property.getKey(), value);
      }
    }
    Map<QName, XdmValue> variables = new HashMap<>();
    XdmItem contextItem = null;
    for (XdmMap source : objects(job, "sources")) {
      String role = stringValue(source, "role");
      XdmNode document = document(stringValue(source, "file"), stringValue(source, "uri"));
      if (role.equals(".")) contextItem = document;
      else variables.put(new QName(role.substring(1)), document);
    }
    if (result != null) variables.put(new QName("result"), result);
    variables.keySet().forEach(compiler::declareVariable);
    XPathSelector selector = compiler.compile(expression).load();
    if (contextItem != null) selector.setContextItem(contextItem);
    for (Map.Entry<QName, XdmValue> variable : variables.entrySet()) selector.setVariable(variable.getKey(), variable.getValue());
    XdmValue value = selector.evaluate();
    // A lazy value is read to its end here, where an error in it belongs to the expression.
    value.size();
    return value;
  }

  @Override
  protected Map<String, Object> runJob(XdmMap job) throws Exception {
    documentFiles = entries(job, "documents");
    textResources.clear();
    entries(job, "texts").forEach((uri, resource) -> textResources.put(URI.create(uri), (XdmMap) resource.itemAt(0)));
    XdmValue result = evaluate(job, stringValue(job, "expression"), null);
    List<String> queryResults = new ArrayList<>();
    for (String query : stringValues(job.get("queries"))) {
      try {
        queryResults.add(evaluate(job, query, result).itemAt(0).getStringValue());
      } catch (Throwable e) {
        queryResults.add(null);
      }
    }
    return Map.of("queryResults", queryResults);
  }
}
