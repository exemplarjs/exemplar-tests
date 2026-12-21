package org.exemplarjs.tests.xml;

import org.exemplarjs.tests.Lines;
import java.net.URI;
import java.util.stream.Stream;
import javax.xml.catalog.CatalogFeatures;
import javax.xml.catalog.CatalogManager;
import javax.xml.catalog.CatalogResolver;

/**
 * Resolves identifiers with the JDK's javax.xml.catalog for exemplar's differential tests. Each request is
 * prefer, defer, catalog files (space-separated), kind (entity or uri), public id, system id or href, and base,
 * tab-separated, with "-" for none; each answer is "match URI", "none" or "error MESSAGE".
 */
public final class CatalogHarness {
  private CatalogHarness() {}

  public static void main(String[] args) throws Exception {
    Lines.serve(fields ->
        resolve(fields[0], fields[1], fields[2], fields[3], dashToNull(fields[4]), dashToNull(fields[5]), dashToNull(fields[6])));
  }

  static String dashToNull(String field) {
    return field.equals("-") ? null : field;
  }

  /** Resolves one query; strict resolution tells a match from none. */
  static String resolve(
      String prefer, String defer, String catalogFiles, String kind, String publicId, String systemIdOrHref, String base) {
    try {
      CatalogFeatures features = CatalogFeatures.builder()
          .with(CatalogFeatures.Feature.PREFER, prefer)
          .with(CatalogFeatures.Feature.DEFER, defer)
          .with(CatalogFeatures.Feature.RESOLVE, "strict")
          .build();
      URI[] uris = Stream.of(catalogFiles.split(" ")).map(URI::create).toArray(URI[]::new);
      CatalogResolver resolver = CatalogManager.catalogResolver(features, uris);
      // An empty system id stands for none, which resolveEntity does not accept.
      String result = kind.equals("entity")
          ? resolver.resolveEntity(publicId, systemIdOrHref == null ? "" : systemIdOrHref).getSystemId()
          : resolver.resolve(systemIdOrHref, base).getSystemId();
      return "match " + result;
    } catch (Exception e) {
      String message = String.valueOf(e.getMessage());
      return message.contains("No match") ? "none" : "error " + message.replaceAll("\\s+", " ");
    }
  }
}
