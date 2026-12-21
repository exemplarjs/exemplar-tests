package org.exemplarjs.tests.xslt;

import org.exemplarjs.tests.JobDriver;
import java.io.File;
import java.io.StringReader;
import java.io.StringWriter;
import java.net.URI;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import javax.xml.transform.Source;
import javax.xml.transform.stream.StreamSource;
import net.sf.saxon.expr.accum.Accumulator;
import net.sf.saxon.lib.ParseOptions;
import net.sf.saxon.om.DocumentKey;
import net.sf.saxon.om.NodeInfo;
import net.sf.saxon.s9api.Destination;
import net.sf.saxon.s9api.QName;
import net.sf.saxon.s9api.RawDestination;
import net.sf.saxon.s9api.SaxonApiException;
import net.sf.saxon.s9api.Serializer;
import net.sf.saxon.s9api.TeeDestination;
import net.sf.saxon.s9api.XdmAtomicValue;
import net.sf.saxon.s9api.XdmDestination;
import net.sf.saxon.s9api.XdmItem;
import net.sf.saxon.s9api.XdmMap;
import net.sf.saxon.s9api.XdmNode;
import net.sf.saxon.s9api.XdmNodeKind;
import net.sf.saxon.s9api.XdmValue;
import net.sf.saxon.s9api.XmlProcessingError;
import net.sf.saxon.s9api.Xslt30Transformer;
import net.sf.saxon.s9api.XsltCompiler;
import net.sf.saxon.s9api.XsltExecutable;
import net.sf.saxon.style.StylesheetPackage;
import net.sf.saxon.trans.CompilerInfo;
import net.sf.saxon.trans.XPathException;
import net.sf.saxon.trans.packages.PackageLibrary;

/**
 * Runs the tests of the W3C XSLT 3.0 suite with Saxon-HE. A job is a test as the conformance tool's
 * `xslt30/catalog.ts` reads one, and its result what `xslt30/foreign.ts` reads: the error the test raised, or its
 * principal result as a tree written as XML and as the stylesheet serializes it, with its secondary results, its
 * messages and, when asked, its result as a sequence of items.
 */
public class SaxonHeXslt30 extends JobDriver {
  private static final String XS_NAMESPACE = "http://www.w3.org/2001/XMLSchema";
  private static final String XSLT_NAMESPACE = "http://www.w3.org/1999/XSL/Transform";

  /** A job with its stylesheet compiled, its source, and what templates are first applied to. */
  private record Prepared(XdmMap job, XsltExecutable executable, XdmNode source, XdmValue selection) {}

  /** A secondary result: its tree and its serialization, as they are written. */
  private record SecondaryResult(XdmDestination tree, StringWriter serialization) {}

  /** What one run of a stylesheet gives beside its principal result: its messages, and its secondary results by URI. */
  private record Run(List<String> messages, Map<String, SecondaryResult> secondaryResults) {
    /** A run that has written nothing yet. */
    static Run empty() {
      return new Run(new ArrayList<>(), new LinkedHashMap<>());
    }
  }

  public static void main(String[] args) throws Exception {
    new SaxonHeXslt30().run(args);
  }

  /** The file a URI names, which Saxon then knows by the URI Java gives it. */
  private static File file(String uri) {
    return new File(URI.create(uri));
  }

  /** The value of an expression a test gives, evaluated with nothing in scope but the `xs` prefix. */
  private XdmValue evaluate(String expression, XdmItem contextItem, String base) throws SaxonApiException {
    return compiler(base, Map.of("xs", XS_NAMESPACE)).evaluate(expression, contextItem);
  }

  /** The parameters a job gives under a key, a list of name and expression pairs, with their values. */
  private Map<QName, XdmValue> parameters(XdmMap job, String key) throws SaxonApiException {
    Map<QName, XdmValue> values = new HashMap<>();
    for (XdmMap parameter : objects(job, key)) {
      values.put(QName.fromEQName(stringValue(parameter, "name")), evaluate(stringValue(parameter, "select"), null, null));
    }
    return values;
  }

  /** What a compilation gives; one that fails raises the first error the compiler reports with a code, if any, the others suppressed. */
  private static <T> T compiled(XsltCompiler compiler, Callable<T> compilation) throws Exception {
    List<XmlProcessingError> errors = new ArrayList<>();
    compiler.setErrorList(errors);
    try {
      return compilation.call();
    } catch (SaxonApiException e) {
      errors.removeIf(each -> each.isWarning() || each.getErrorCode() == null);
      if (errors.isEmpty()) throw e;
      List<SaxonApiException> raised = errors.stream()
          .map(each -> new SaxonApiException(new XPathException(each.getMessage(), each.getErrorCode().getLocalName()))).toList();
      raised.stream().skip(1).forEach(raised.get(0)::addSuppressed);
      throw raised.get(0);
    }
  }

  /** Compiles and imports library packages, in whatever order their uses of each other allow; one that never compiles raises its error. */
  private static void importPackages(XsltCompiler compiler, List<String> uris) throws Exception {
    List<String> pending = uris;
    while (!pending.isEmpty()) {
      Map<String, SaxonApiException> failures = new LinkedHashMap<>();
      for (String uri : pending) {
        try {
          compiler.importPackage(compiled(compiler, () -> compiler.compilePackage(file(uri))));
        } catch (SaxonApiException e) {
          // Tried again once the packages it uses are imported.
          failures.put(uri, e);
        }
      }
      if (failures.size() == pending.size()) throw failures.get(pending.get(0));
      pending = List.copyOf(failures.keySet());
    }
  }

  /** Compiles a job's stylesheet, after the packages it uses. */
  private XsltExecutable compile(XdmMap job) throws Exception {
    // `fn:transform` finds the packages a stylesheet names in the configuration's library, which a new compiler copies.
    Set<File> packages = new HashSet<>();
    for (String uri : stringValues(job.get("packages"))) packages.add(file(uri));
    CompilerInfo info = configuration.getDefaultXsltCompilerInfo();
    info.setPackageLibrary(new PackageLibrary(info, packages));
    XsltCompiler compiler = processor.newXsltCompiler();
    parameters(job, "staticParams").forEach(compiler::setParameter);
    compiler.setAssertionsEnabled(booleanValue(job, "enableAssertions"));
    importPackages(compiler, stringValues(job.get("packages")));
    String stylesheet = stringValue(job, "stylesheet");
    if (stylesheet != null) return compiled(compiler, () -> compiler.compile(new StreamSource(file(stylesheet))));
    // A test that names no stylesheet has it found through the source's xml-stylesheet processing instruction.
    Source source = new StreamSource(file(stringValue(object(job, "source"), "file")));
    return compiled(compiler, () -> compiler.compile(compiler.getAssociatedStylesheet(source, null, null, null)));
  }

  /** A job's source: what its expression makes, or its document, with its whitespace stripped and its accumulators applying as the stylesheet says. */
  private XdmNode source(XdmMap job, XsltExecutable executable) throws SaxonApiException, XPathException {
    XdmMap source = object(job, "source");
    if (source.isEmptyMap()) return null;
    String expression = stringValue(source, "expression");
    if (expression != null) return (XdmNode) evaluate(expression, null, null).itemAt(0);
    String uri = stringValue(source, "file");
    Source input = uri != null
        ? new StreamSource(file(uri))
        : new StreamSource(new StringReader(stringValue(source, "content")), stringValue(job, "testSetURI"));
    StylesheetPackage topLevelPackage = executable.getUnderlyingCompiledStylesheet().getTopLevelPackage();
    Set<Accumulator> accumulators = new HashSet<>();
    topLevelPackage.getAccumulatorRegistry().getAllAccumulators().forEach(accumulators::add);
    ParseOptions parseOptions = new ParseOptions().withApplicableAccumulators(accumulators)
        .withSpaceStrippingRule(topLevelPackage.getSpaceStrippingRule()).withXIncludeAware(booleanValue(source, "xinclude"));
    return (XdmNode) XdmValue.wrap(configuration.buildDocumentTree(input, parseOptions).getRootNode());
  }

  /** A value written as XML, with no declaration and no indentation. */
  private String xml(XdmValue value) throws SaxonApiException {
    StringWriter writer = new StringWriter();
    Serializer serializer = processor.newSerializer(writer);
    serializer.setOutputProperty(Serializer.Property.METHOD, "xml");
    serializer.setOutputProperty(Serializer.Property.OMIT_XML_DECLARATION, "yes");
    serializer.setOutputProperty(Serializer.Property.INDENT, "no");
    // XML 1.1, so that a namespace undeclared in the tree is undeclared in its text too.
    serializer.setOutputProperty(Serializer.Property.VERSION, "1.1");
    serializer.setOutputProperty(Serializer.Property.UNDECLARE_PREFIXES, "yes");
    serializer.serializeXdmValue(value);
    return writer.toString();
  }

  /** One item of a result as a line holds it: a node as XML, an atomic value as text with its type, or another item, unwritten. */
  private Map<String, Object> item(XdmItem item) throws SaxonApiException {
    if (item instanceof XdmAtomicValue atom) {
      QName type = atom.getTypeName();
      QName builtInType = XS_NAMESPACE.equals(type.getNamespaceUri().toString()) ? type : atom.getPrimitiveTypeName();
      return Map.of("kind", "atomic", "type", "xs:" + builtInType.getLocalName(), "value", atom.getStringValue());
    }
    XdmNodeKind kind = item instanceof XdmNode node ? node.getNodeKind() : null;
    if (kind == null || kind == XdmNodeKind.ATTRIBUTE || kind == XdmNodeKind.NAMESPACE) return Map.of("kind", "other", "value", "");
    return Map.of("kind", kind == XdmNodeKind.DOCUMENT ? "document" : "node", "value", xml(item));
  }

  /** A transformer for a job, with its parameters, mode and context set, which adds its messages and secondary results to a run's. */
  private Xslt30Transformer transformer(Prepared prepared, Run run) throws SaxonApiException {
    XdmMap job = prepared.job();
    XdmNode source = prepared.source();
    XdmValue selection = prepared.selection();
    Xslt30Transformer transformer = prepared.executable().load30();
    transformer.setStylesheetParameters(parameters(job, "params"));
    transformer.setInitialTemplateParameters(parameters(job, "templateParams"), false);
    transformer.setInitialTemplateParameters(parameters(job, "tunnelParams"), true);
    String mode = stringValue(job, "initialMode");
    // `#default` asks for the mode the stylesheet starts in; `#unnamed` for the unnamed mode, whatever the default is.
    if ("#unnamed".equals(mode)) transformer.setInitialMode(new QName(XSLT_NAMESPACE, "unnamed"));
    else if (mode != null && !mode.startsWith("#")) transformer.setInitialMode(QName.fromEQName(mode));
    String baseOutputURI = stringValue(job, "baseOutputURI");
    if (baseOutputURI != null) transformer.setBaseOutputURI(file(baseOutputURI).toURI().toString());
    XdmItem globalContextItem = !booleanValue(job, "selectsGlobalContext") ? source : selection.isEmpty() ? null : selection.itemAt(0);
    if (globalContextItem != null) transformer.setGlobalContextItem(globalContextItem, true);
    // A source read from a file is the document `doc()` gives for its URI, as if the transformation had read it.
    if (stringValue(object(job, "source"), "file") != null) {
      NodeInfo node = source.getUnderlyingNode();
      try {
        transformer.getUnderlyingController().registerDocument(node.getTreeInfo(), new DocumentKey(node.getSystemId()));
      } catch (XPathException e) {
        throw new SaxonApiException(e);
      }
    }
    transformer.setMessageHandler(message -> run.messages().add(written(message::getContent)));
    transformer.setResultDocumentHandler(uri -> {
      SecondaryResult result = new SecondaryResult(new XdmDestination(), new StringWriter());
      result.tree().setBaseURI(uri);
      run.secondaryResults().put(uri.toString(), result);
      return new TeeDestination(result.tree(), processor.newSerializer(result.serialization()));
    });
    return transformer;
  }

  /** A message or a secondary result written as XML; nothing for one that cannot be, such as a result never finished. */
  private String written(Callable<XdmNode> nodeSupplier) {
    try {
      return xml(nodeSupplier.call());
    } catch (Exception e) {
      return "";
    }
  }

  /** Runs a job to a destination, starting as it asks: with a function, a named template, or templates applied to a selection. */
  private void transform(Prepared prepared, Run run, Destination destination) throws SaxonApiException {
    Xslt30Transformer transformer = transformer(prepared, run);
    XdmMap job = prepared.job();
    XdmMap function = object(job, "initialFunction");
    String template = stringValue(job, "initialTemplate");
    if (!function.isEmptyMap()) {
      List<XdmValue> args = new ArrayList<>();
      for (String each : stringValues(function.get("args"))) args.add(evaluate(each, null, null));
      transformer.callFunction(QName.fromEQName(stringValue(function, "name")), args.toArray(XdmValue[]::new), destination);
    } else if (template != null) {
      transformer.callTemplate(QName.fromEQName(template), destination);
    } else if (prepared.selection() != null) {
      transformer.applyTemplates(prepared.selection(), destination);
    } else if (stringValue(job, "initialMode") != null) {
      // A mode with nothing to apply it to raises the error the specification asks for.
      transformer.applyTemplates((Source) null, destination);
    } else {
      transformer.callTemplate(new QName(XSLT_NAMESPACE, "initial-template"), destination);
    }
  }

  @Override
  protected Map<String, Object> runJob(XdmMap job) throws Exception {
    XsltExecutable executable = compile(job);
    XdmNode source = source(job, executable);
    String selectionExpression = stringValue(job, "selection");
    XdmValue selection = selectionExpression == null ? source : evaluate(selectionExpression, source, stringValue(job, "testSetURI"));
    Prepared prepared = new Prepared(job, executable, source, selection);
    Map<String, Object> line = new HashMap<>();
    // The result is serialized and built as a tree in runs of their own, so that an error is the run's that raised it.
    StringWriter serialized = new StringWriter();
    Run run = Run.empty();
    try {
      // A serializer of the processor's, which the stylesheet's own output declarations then configure.
      transform(prepared, run, processor.newSerializer(serialized));
    } catch (SaxonApiException e) {
      if (e.getErrorCode() == null || !e.getErrorCode().getLocalName().matches("SE[A-Z]{2}\\d{4}")) throw e;
      line.put("serializationError", error(e));
    }
    line.put("serialized", serialized.toString());
    XdmDestination tree = new XdmDestination();
    // Each further run has the time limit to itself.
    restartTimeLimit();
    try {
      Run treeRun = Run.empty();
      transform(prepared, treeRun, tree);
      run = treeRun;
      line.put("xml", xml(tree.getXdmNode()));
    } catch (SaxonApiException e) {
      // A result that is no tree, a map say, has its serialization alone.
      line.put("xml", "");
    }
    line.put("messages", run.messages());
    Map<String, Object> secondary = new HashMap<>();
    run.secondaryResults().forEach((uri, result) ->
        secondary.put(uri, Map.of("xml", written(result.tree()::getXdmNode), "serialized", result.serialization().toString())));
    line.put("secondary", secondary);
    if (booleanValue(job, "isRawResult")) {
      restartTimeLimit();
      try {
        RawDestination rawDestination = new RawDestination();
        transform(prepared, Run.empty(), rawDestination);
        List<Object> items = new ArrayList<>();
        for (XdmItem each : rawDestination.getXdmValue()) items.add(item(each));
        line.put("items", items);
      } catch (SaxonApiException e) {
        // The result has no value to give: the tree is all there is.
      }
    }
    return line;
  }
}
