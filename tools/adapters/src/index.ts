/** Adapters that put exemplar and other XML libraries behind one interface. */
export type {
  Acceptance,
  Adapter,
  Configuration,
  ExemplarApi,
  Input,
  Outcome,
  ParseOptions,
  PassTimes,
  Source,
  Workload,
  XmlParser,
} from './adapter.ts';
export { TREE_WORKLOADS, WORKLOADS, XSLT_WORKLOADS } from './adapter.ts';
export { decode, detectedEncoding } from './decode.ts';
export { exemplarAdapter, loadExemplarAdapterFactory } from './exemplar.ts';
export { QUIET, fileAccessOptions } from './exemplar-build.ts';
export { ANSWERS, type Answer, exemplarAsyncXPathAdapter, exemplarXPathAdapter } from './exemplar-xpath.ts';
export { ADAPTER_FACTORIES, XML_PARSER_FACTORIES } from './libraries.ts';
export { createXercesAdapter } from './xerces.ts';
export { libxmljs4Adapter } from './libxmljs4.ts';
export { saxonJs2XPathAdapter } from './saxon-js-xpath.ts';
export { loadSaxonJs } from './saxon-js-loader.ts';
export { XMLLINT, xmllintCanonical, xmllintVersion } from './xmllint.ts';
export { AXIS_QUERIES } from './xpath-queries.ts';
export { getAndResetQueryTimes } from './xpath-workload.ts';
export type {
  CollectionResource,
  TextResource,
  XPathAdapter,
  XPathContext,
  XPathDecimalFormat,
  XPathResources,
} from './xpath-adapter.ts';
