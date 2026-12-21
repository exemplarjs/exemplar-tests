package org.exemplarjs.tests;

import java.io.File;
import java.io.IOException;
import java.io.PrintWriter;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import javax.xml.transform.stream.StreamSource;
import net.sf.saxon.Configuration;
import net.sf.saxon.expr.XPathContext;
import net.sf.saxon.lib.Feature;
import net.sf.saxon.lib.Resource;
import net.sf.saxon.lib.ResourceCollection;
import net.sf.saxon.resource.ExplicitCollection;
import net.sf.saxon.resource.StandardCollectionFinder;
import net.sf.saxon.resource.XmlResource;
import net.sf.saxon.s9api.Processor;
import net.sf.saxon.s9api.QName;
import net.sf.saxon.s9api.SaxonApiException;
import net.sf.saxon.s9api.XPathCompiler;
import net.sf.saxon.s9api.XdmArray;
import net.sf.saxon.s9api.XdmItem;
import net.sf.saxon.s9api.XdmMap;
import net.sf.saxon.s9api.XdmNode;
import net.sf.saxon.s9api.XdmValue;
import net.sf.saxon.trans.XPathException;

/**
 * A Saxon-HE driver that runs a suite's tests from a file of jobs, a JSON array with an object for each test, and
 * writes a line of JSON for each, in order: the object the driver's `runJob` gives, or the `error` the test raised.
 * Each job runs with the time limit the runner passes, and the `collections` it declares, their members by collection
 * URI. After a job that runs out of time the driver stops, and the runner starts it again from the next job.
 *
 * <pre>java -cp exemplar-tests-java.jar org.exemplarjs.tests.xpath.SaxonHeQt3 jobs.json results.jsonl 60</pre>
 */
public abstract class JobDriver {
  /** The namespace of the standard error codes, which a result line writes as local names. */
  protected static final String ERROR_NAMESPACE = "http://www.w3.org/2005/xqt-errors";

  /** The URI the default collection is given, which Saxon asks the collection finder for. */
  private static final String DEFAULT_COLLECTION_URI = "http://exemplarjs.org/default-collection";

  protected final Processor processor = new Processor(false);

  protected final Configuration configuration = processor.getUnderlyingConfiguration();

  /** The collections of the job being run, by parsed URI, so that `file:/path` and `file:///path` name the same one; the default has the empty URI. */
  private Map<URI, List<String>> collections = Map.of();

  /** The documents read, by file and URI. */
  private final Map<List<String>, XdmNode> documents = new HashMap<>();

  /** Finds the collections a test does not declare, as Saxon does by default. */
  private final StandardCollectionFinder standardCollectionFinder = new StandardCollectionFinder();

  /** How long one run of a job may take, in nanoseconds. */
  private long timeLimitNanos;

  /** When the running job's time is up, as `System.nanoTime` gives it; a further run of its stylesheet moves it on. */
  private volatile long deadline;

  protected JobDriver() {
    configuration.setDefaultCollection(DEFAULT_COLLECTION_URI);
    configuration.setCollectionFinder(this::findCollection);
  }

  /** Gives the running job its time limit afresh, for a driver that runs its stylesheet again. */
  protected final void restartTimeLimit() {
    deadline = System.nanoTime() + timeLimitNanos;
  }

  /** Waits for a job until its time is up, which a further run of it may put off. */
  private Map<String, Object> awaited(Future<Map<String, Object>> future)
      throws InterruptedException, ExecutionException, TimeoutException {
    for (long remaining = deadline - System.nanoTime(); remaining > 0; remaining = deadline - System.nanoTime()) {
      try {
        return future.get(remaining, TimeUnit.NANOSECONDS);
      } catch (TimeoutException e) {
        // The job may have restarted its time limit while this waited.
      }
    }
    throw new TimeoutException();
  }

  /** Runs one job and gives its result line's object, as `Json` writes one. */
  protected abstract Map<String, Object> runJob(XdmMap job) throws Exception;

  /** Runs every job, given the jobs file, the results file and the time limit in seconds, and writes a line for each. */
  protected final void run(String[] args) throws Exception {
    XdmValue jobs = processor.newXPathCompiler().evaluate("json-doc('" + new File(args[0]).toURI() + "')?*", null);
    int timeLimitSeconds = Integer.parseInt(args[2]);
    timeLimitNanos = TimeUnit.SECONDS.toNanos(timeLimitSeconds);
    ExecutorService executor = Executors.newCachedThreadPool(Thread.ofPlatform().daemon().factory());
    try (PrintWriter out = new PrintWriter(args[1], StandardCharsets.UTF_8)) {
      for (XdmItem item : jobs) {
        XdmMap job = (XdmMap) item;
        restartTimeLimit();
        Future<Map<String, Object>> future = executor.submit(() -> {
          collections = new HashMap<>();
          entries(job, "collections").forEach((uri, members) -> collections.put(URI.create(uri), stringValues(members)));
          configuration.setConfigurationProperty(Feature.XML_VERSION, stringValue(job, "xmlVersion"));
          configuration.setConfigurationProperty(Feature.XSD_VERSION, stringValue(job, "xsdVersion"));
          configuration.setConfigurationProperty(Feature.DEFAULT_LANGUAGE, stringValue(job, "defaultLanguage"));
          return runJob(job);
        });
        Map<String, Object> line;
        try {
          line = awaited(future);
        } catch (TimeoutException e) {
          line = Map.of("error", Map.of("code", "timeout", "message", "took longer than " + timeLimitSeconds + " s"));
        } catch (ExecutionException e) {
          line = Map.of("error", error(e.getCause()));
        }
        out.println(Json.stringify(line));
        out.flush();
        // A job that will not stop shares this process's state, so the runner goes on in a fresh one.
        if (!future.isDone()) break;
      }
    }
    System.exit(0);
  }

  /** A collection of the job being run; one it does not declare, such as a directory, is Saxon's own to find. */
  private ResourceCollection findCollection(XPathContext context, String uri) throws XPathException {
    boolean isDefault = uri == null || uri.equals(DEFAULT_COLLECTION_URI);
    List<String> members;
    try {
      members = collections.get(new URI(isDefault ? "" : uri));
    } catch (URISyntaxException e) {
      members = null;
    }
    if (members == null && isDefault) throw new XPathException("No default collection has been defined", "FODC0002");
    if (members == null) return standardCollectionFinder.findCollection(context, uri);
    List<Resource> resources = new ArrayList<>();
    for (String member : members) resources.add(new XmlResource(member(member).getUnderlyingNode()));
    return new ExplicitCollection(configuration, uri, resources);
  }

  /** A member of a collection: a file's document, or the element its fragment names by ID. */
  private XdmNode member(String member) throws XPathException {
    int hash = member.indexOf('#');
    if (hash == -1) return document(member, null);
    try {
      XdmNode document = document(member.substring(0, hash), null);
      return (XdmNode) processor.newXPathCompiler().evaluateSingle("id('" + member.substring(hash + 1) + "')", document);
    } catch (SaxonApiException e) {
      throw new XPathException("Cannot read " + member + ": " + e.getMessage(), "FODC0002");
    }
  }

  /** The document in a file, given by its path or URI, under the URI a test gives it; parsed once for each URI. */
  protected final XdmNode document(String file, String uri) throws XPathException {
    URI location = file.startsWith("file:") ? URI.create(file) : new File(file).toURI();
    String systemId = uri == null ? location.toString() : uri;
    XdmNode cached = documents.get(List.of(file, systemId));
    if (cached != null) return cached;
    try {
      XdmNode built = processor.newDocumentBuilder().build(new StreamSource(location.toURL().openStream(), systemId));
      documents.put(List.of(file, systemId), built);
      return built;
    } catch (SaxonApiException | IOException e) {
      throw new XPathException("Cannot parse " + file + ": " + e.getMessage(), "FODC0002");
    }
  }

  /** An XPath 3.1 compiler with a base URI, when there is one, and namespaces by prefix. */
  protected final XPathCompiler compiler(String base, Map<String, String> namespaces) {
    XPathCompiler compiler = processor.newXPathCompiler();
    compiler.setLanguageVersion("3.1");
    if (base != null) compiler.setBaseURI(URI.create(base));
    namespaces.forEach(compiler::declareNamespace);
    return compiler;
  }

  /** An error as a result line holds it: its code, the local name of a standard one or else `Q{uri}local`, its message, and the codes of those suppressed for it. */
  protected static Map<String, Object> error(Throwable thrown) {
    QName codeQName = null;
    if (thrown instanceof SaxonApiException api) {
      codeQName = api.getErrorCode();
    } else if (thrown instanceof XPathException xpath && xpath.getErrorCodeQName() != null) {
      codeQName = new QName(xpath.getErrorCodeQName());
    }
    if (codeQName == null) return Map.of("code", "none", "message", thrown.toString());
    String uri = codeQName.getNamespaceUri().toString();
    String code = ERROR_NAMESPACE.equals(uri) ? codeQName.getLocalName() : "Q{" + uri + "}" + codeQName.getLocalName();
    List<Object> suppressedCodes = Arrays.stream(thrown.getSuppressed()).map(each -> error(each).get("code")).toList();
    return Map.of("code", code, "message", String.valueOf(thrown.getMessage()), "suppressedCodes", suppressedCodes);
  }

  /** A string a job gives under a key, or null. */
  protected static String stringValue(XdmMap job, String key) {
    XdmValue value = job.get(key);
    return value == null || value.isEmpty() ? null : value.itemAt(0).getStringValue();
  }

  /** The boolean a job gives under a key; false when it gives none. */
  protected static boolean booleanValue(XdmMap job, String key) {
    return "true".equals(stringValue(job, key));
  }

  /** An object a job gives under a key; one with no entries when it gives none. */
  protected static XdmMap object(XdmMap job, String key) {
    XdmValue value = job.get(key);
    return value == null || value.isEmpty() ? new XdmMap() : (XdmMap) value.itemAt(0);
  }

  /** The entries of an object a job gives under a key. */
  protected static Map<String, XdmValue> entries(XdmMap job, String key) {
    Map<String, XdmValue> found = new HashMap<>();
    object(job, key).entrySet().forEach(entry -> found.put(entry.getKey().getStringValue(), entry.getValue()));
    return found;
  }

  /** The objects in an array a job gives under a key. */
  protected static List<XdmMap> objects(XdmMap job, String key) {
    return ((XdmArray) job.get(key).itemAt(0)).asList().stream().map(each -> (XdmMap) each.itemAt(0)).toList();
  }

  /** The strings in an array. */
  protected static List<String> stringValues(XdmValue array) {
    return ((XdmArray) array.itemAt(0)).asList().stream().map(each -> each.itemAt(0).getStringValue()).toList();
  }
}
