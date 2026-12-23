# Tests exemplar does not pass

exemplar runs six collections of W3C tests, which [testing.md](../../docs/testing.md#the-suites) describes. Three kinds
of test do not pass:

- An **expected failure** is a test exemplar runs and fails. Each is listed in
  [`expected-failures.json`](expected-failures.json) with a one-line reason. The run still fails if a listed test starts
  passing, or if any other test fails.
- A **disputed test** is one we believe is invalid: it is broken, or it refuses a result the specification requires or
  allows. Each is listed in [`disputed-tests.json`](disputed-tests.json) with its reason. It counts for no processor,
  neither as a pass, nor a failure, nor a test, and the report marks it ⚠️ with its reason.
- A test that is **not applicable** needs something exemplar does not have, such as XML Schema, or tests a rule that no
  longer holds. The report counts it apart: as ruled out when the suite rules it out, for every processor or for one
  like exemplar, and as unsupported (⚪) when it needs a feature exemplar does not claim.

A **catalog correction** is none of these: the test runs and counts, but against an index entry the runner corrects,
because the suite's own entry is wrong. Each is explained at the end of this report.

This report explains every one of them in plain terms, with a short example, and names each test so that it can be
checked independently. `test/integration/exceptions.test.ts` fails when this report and the lists drift apart.

| Suite                      | Tests                | Expected failures | Disputed | Not applicable                                                                                    |
| -------------------------- | -------------------- | ----------------- | -------- | ------------------------------------------------------------------------------------------------- |
| XML Conformance Test Suite | 2,585                | none              | none     | 313                                                                                               |
| DOM Conformance Test Suite | 1,532                | none              | 60       | 70                                                                                                |
| XInclude Test Suite        | 174                  | none              | 2        | 21                                                                                                |
| `xml:id` Test Suite        | 13                   | none              | none     | 2                                                                                                 |
| QT3, as XPath 3.1          | 31,821               | none              | 24       | those QT3's own dependencies leave out, counted in [`reports/qt3.md`](reports/qt3.md)             |
| XSLT 3.0 test suite        | 13,141               | none              | 57       | those the suite's own dependencies leave out                                                      |
| Canonical XML              | 6 examples, 21 cases | none              | none     | Example 3.7 of 1.0, 3.7 and 3.8 of 1.1, the Exclusive Canonicalization examples, and the 21 cases |

## Checking a test yourself

The suites are in `data/conformance/` at the repository root, unpacked, as checked against the SHA-256 that
[`suites.json`](suites.json) pins. They come from:

- the XML suite: `https://www.w3.org/XML/Test/xmlts20130923.tar.gz`. The paths below are inside it, and its index files
  are the `.xml` catalogs each directory holds;
- the DOM suite: the pages under `https://www.w3.org/2004/04/ecmascript/`, linked below. Each page holds the JavaScript
  that runs and, at its foot, the XML description the W3C generated that JavaScript from, so the two can be compared;
- the XInclude suite: `https://www.w3.org/XML/Test/XInclude/XIncl20060927.tar.gz`, whose index is
  `XIncl20060927/testdescr.xml`;
- the `xml:id` suite: `https://www.w3.org/XML/2005/01/xml-id/`, whose index is `test-suite.xml`;
- QT3: `https://github.com/w3c/qt3tests` at the commit `suites.json` pins, whose index is `catalog.xml`, with each test
  set's file under `fn/`, `op/` or `prod/`.

The examples below are shortened from the tests; the line numbers point at the full text, and for a DOM test they are
lines of the page's source. The configurations are those of [testing.md](../../docs/testing.md#configurations):
`standalone` opens no file but the document, while `external` and `validating` may read the DTDs and entities it names.

## Expected failures

There are none.

## Disputed tests

Each of these tests has one of three faults: it is broken, the specification rules out the result it expects, or it
refuses a result the specification allows. [testing.md](../../docs/testing.md#disputed-tests) says how a test is judged,
and what is no reason to dispute one or to stop disputing it. [`disputed-tests.json`](disputed-tests.json) gives each
one's reason, with the section of the specification and its wording.

### DOM suite: 30 tests whose script is broken

The W3C wrote the DOM tests in XML and converted them to JavaScript by machine. In these 30 the script that came out is
broken, so the test fails, or crashes, before it checks what it was written to check. The XML description at the foot of
each page shows what the test meant.

#### A variable named like the method it should call (8 tests)

This runs when the registry finds no implementation, which DOM Level 3 Core allows: "or null if this source has none".

```js
var hasFeature;
hasFeature = hasFeature('SVG', null); // TypeError: hasFeature is not a function
```

The test means to ask the DOM implementation it has just fetched, `baseImpl.hasFeature('SVG', null)`, but the XML
description leaves the object out too.

| Test                                                                                                                | Line |
| ------------------------------------------------------------------------------------------------------------------- | ---- |
| [`domimplementationregistry08`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry08.html) | 91   |
| [`domimplementationregistry09`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry09.html) | 91   |
| [`domimplementationregistry10`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry10.html) | 91   |
| [`domimplementationregistry11`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry11.html) | 91   |
| [`domimplementationregistry19`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry19.html) | 94   |
| [`domimplementationregistry20`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry20.html) | 94   |
| [`domimplementationregistry21`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry21.html) | 94   |
| [`domimplementationregistry22`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry22.html) | 94   |

#### Positions that must be two values at once (7 tests)

`compareDocumentPosition` returns a number whose bits each mean something: 1 for "not in the same document", 32 for "the
order is the implementation's choice", and so on. The XML description masks off the bits it tests; the JavaScript lost
the masks, so it compares the whole number and asks for answers that cannot all hold:

```js
assertEquals('isImplSpecificDisconnected1', 33, position1); // exactly 33
assertEquals('isImplSpecificDisconnected2', 33, position2); // exactly 33
assert('notBothPreceding', position1 != position2); // yet different
```

The XML description keeps the masks:

```xml
<assertEquals bitmask='57' actual='documentPosition1' expected='33' id='isImplSpecificDisconnected1'/>
```

`nodecomparedocumentposition39` and `40` ask for the same number to be both 32 and 0.

| Test                                                                                                                    | Lines    |
| ----------------------------------------------------------------------------------------------------------------------- | -------- |
| [`nodecomparedocumentposition03`](https://www.w3.org/2004/04/ecmascript/level3/core/nodecomparedocumentposition03.html) | 105, 107 |
| [`nodecomparedocumentposition05`](https://www.w3.org/2004/04/ecmascript/level3/core/nodecomparedocumentposition05.html) | 106, 109 |
| [`nodecomparedocumentposition16`](https://www.w3.org/2004/04/ecmascript/level3/core/nodecomparedocumentposition16.html) | 99, 101  |
| [`nodecomparedocumentposition23`](https://www.w3.org/2004/04/ecmascript/level3/core/nodecomparedocumentposition23.html) | 101, 103 |
| [`nodecomparedocumentposition33`](https://www.w3.org/2004/04/ecmascript/level3/core/nodecomparedocumentposition33.html) | 106, 108 |
| [`nodecomparedocumentposition39`](https://www.w3.org/2004/04/ecmascript/level3/core/nodecomparedocumentposition39.html) | 98, 99   |
| [`nodecomparedocumentposition40`](https://www.w3.org/2004/04/ecmascript/level3/core/nodecomparedocumentposition40.html) | 99, 100  |

#### A result thrown away, then read (5 tests)

The XML description stores what `setUserData` returns, the previous value. The JavaScript drops it, so the variable the
test then checks was never set:

```js
doc.setUserData('something', nullData, null); // should be prevUserData = doc.setUserData(…)
assertNull('nodesetuserdata01', prevUserData); // undefined, which is not null
```

| Test                                                                                            | Lines: the call, then the check |
| ----------------------------------------------------------------------------------------------- | ------------------------------- |
| [`nodesetuserdata01`](https://www.w3.org/2004/04/ecmascript/level3/core/nodesetuserdata01.html) | 96, 100                         |
| [`nodesetuserdata02`](https://www.w3.org/2004/04/ecmascript/level3/core/nodesetuserdata02.html) | 97, 101                         |
| [`nodesetuserdata03`](https://www.w3.org/2004/04/ecmascript/level3/core/nodesetuserdata03.html) | 104, 108                        |
| [`nodesetuserdata06`](https://www.w3.org/2004/04/ecmascript/level3/core/nodesetuserdata06.html) | 112, 116                        |
| [`nodesetuserdata07`](https://www.w3.org/2004/04/ecmascript/level3/core/nodesetuserdata07.html) | 112, 116                        |

#### A method handed over without its object (4 tests)

The XML description passes the monitor object as the handler. The JavaScript passes only its `handle` method, so when
the DOM calls it, `this` is not the monitor, and the method throws as it reads its list of notifications:

```js
node.setUserData('greeting', hello, userDataMonitor.handle); // the method alone
userDataMonitor.allNotifications[this.allNotifications.length] = …; // TypeError: this.allNotifications is undefined
```

| Test                                                                                            | Line |
| ----------------------------------------------------------------------------------------------- | ---- |
| [`userdatahandler01`](https://www.w3.org/2004/04/ecmascript/level3/core/userdatahandler01.html) | 111  |
| [`userdatahandler02`](https://www.w3.org/2004/04/ecmascript/level3/core/userdatahandler02.html) | 111  |
| [`userdatahandler03`](https://www.w3.org/2004/04/ecmascript/level3/core/userdatahandler03.html) | 126  |
| [`userdatahandler04`](https://www.w3.org/2004/04/ecmascript/level3/core/userdatahandler04.html) | 126  |

#### A property read from null (2 tests)

```js
var errorHandler = null;
domConfig.setParameter('error-handler', errorHandler.handleError); // TypeError: reading handleError of null
```

The XML description sets the parameter to the handler itself. The first test reads the handler the DOM started with,
which may be null too, since DOM Level 3 Core only says "The implementation may provide a default DOMErrorHandler
object."

| Test                                                                                                      | Line |
| --------------------------------------------------------------------------------------------------------- | ---- |
| [`domconfigerrorhandler1`](https://www.w3.org/2004/04/ecmascript/level3/core/domconfigerrorhandler1.html) | 125  |
| [`domconfigerrorhandler2`](https://www.w3.org/2004/04/ecmascript/level3/core/domconfigerrorhandler2.html) | 89   |

#### Not valid JavaScript (3 tests)

These pages cannot run at all: the generated script has a stray `else` with no `if`, or a function whose closing brace
is missing. `node --check` on the page's script gives the error.

| Test                                                                                                                | Line                                   | Error                                  |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------- |
| [`documentnormalizedocument06`](https://www.w3.org/2004/04/ecmascript/level3/core/documentnormalizedocument06.html) | 93, where the unclosed function starts | `SyntaxError: Unexpected end of input` |
| [`domimplementationregistry12`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry12.html) | 106                                    | `SyntaxError: Unexpected token 'else'` |
| [`domimplementationregistry23`](https://www.w3.org/2004/04/ecmascript/level3/core/domimplementationregistry23.html) | 108                                    | `SyntaxError: Unexpected token 'else'` |

#### A null checked too late (1 test)

```js
'UTF-8'.toUpperCase() == encodingName.toUpperCase() || encodingName == null; // TypeError when encodingName is null
```

The test means to accept null, which DOM Level 3 Core allows for `inputEncoding`: "This is null when it is not known".

| Test                                                                                                              | Line |
| ----------------------------------------------------------------------------------------------------------------- | ---- |
| [`documentgetinputencoding04`](https://www.w3.org/2004/04/ecmascript/level3/core/documentgetinputencoding04.html) | 94   |

### DOM suite: 5 tests that ask for the wrong answer

Each of these expects something the DOM specification forbids, or that another test in the same suite forbids.

| Test                                                                                                                            | Line | What it asks for                                               |
| ------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------- |
| [`documentnormalizedocument10`](https://www.w3.org/2004/04/ecmascript/level3/core/documentnormalizedocument10.html)             | 104  | A second root element                                          |
| [`documentnormalizedocument11`](https://www.w3.org/2004/04/ecmascript/level3/core/documentnormalizedocument11.html)             | 118  | An `acronym` element named `address`                           |
| [`domconfigurationcansetparameter03`](https://www.w3.org/2004/04/ecmascript/level3/core/domconfigurationcansetparameter03.html) | 107  | Finding an entity by namespace                                 |
| [`domconfigurationcansetparameter06`](https://www.w3.org/2004/04/ecmascript/level3/core/domconfigurationcansetparameter06.html) | 108  | Spaces in a text element counted as element-content whitespace |
| [`nodeisequalnode03`](https://www.w3.org/2004/04/ecmascript/level3/core/nodeisequalnode03.html)                                 | 105  | Two documents with different DOCTYPEs called equal             |

**A second root element.** The document already has a root element, and a document may have only one. The DOM
specification says `appendChild` must then throw `HIERARCHY_REQUEST_ERR`, which exemplar does, so the rest of the test
never runs.

```js
doc = load(docRef, 'doc', 'hc_staff'); // already has its root, <html>
doc.appendChild(doc.createElement('newElem')); // a second root
```

**An `acronym` named `address`.** An element's name is what its tag says.

```js
elem = doc.getElementsByTagNameNS('*', 'acronym').item(1);
assertEquals('documentnormalizedocument11_namespaceDeclarations', 'address', elem.nodeName);
```

**Finding an entity by namespace.** An entity's `localName` "is always null", DOM Level 3 Core says, so `getNamedItemNS`
can find none by its local name. The Level 2 tests `getNamedItemNS03` and `namednodemapgetnameditemns01`, in the same
suite, check that it returns null, which exemplar does. Both cannot pass.

```js
entity = doc.doctype.entities.getNamedItemNS(null, 'epsilon'); // this test expects the entity
```

**Spaces in a text element.** The test's DTD, `files/xhtml1-strict.dtd`, declares `<!ELEMENT strong (#PCDATA)>`, so
`strong` holds text. "Element-content whitespace" means only the spaces between child elements, in an element that may
hold elements alone. Spaces in a text element are text, so the answer is false.

```js
strong.firstChild.textContent = '    ';
assertTrue('domconfigurationsetparameter06_2', strong.firstChild.isElementContentWhitespace);
```

**Documents with different DOCTYPEs.** DOM Level 3 calls two documents equal only if their DOCTYPEs are, and two
DOCTYPEs equal only if their internal subsets match. `files/barfoo_utf8.xml` declares `script` in its internal subset
and `files/barfoo_utf16.xml` does not, so the answer is false.

```js
doc1 = load(doc1Ref, 'doc1', 'barfoo_utf8');
doc2 = load(doc2Ref, 'doc2', 'barfoo_utf16');
assertTrue('docAreNotEquals', doc1.isEqualNode(doc2));
```

### DOM suite: 17 tests that expect a union type where its member is exposed

These tests ask for the type an XML Schema gives an element, where that type is a union: a choice between member types.
They expect the union. DOM Level 3 Core gives the member that matched the value, under `TypeInfo`: "If [member type
definition] exists: If {name} is not absent, then expose {name} and {target namespace} properties of the [member type
definition] property". XML Schema 1.0 §3.3.5 makes that property "that member of the union's {member type definitions}
which actually validated the element item's normalized value".

```js
// <em>EMP0001</em>; emType is a union of emp0001_3Type and emp0004_5Type
assertEquals('typeinfogettypename04_1', 'emType', typeName); // the right answer is emp0001_3Type
```

They need XML Schema, so exemplar cannot run them.

| Test                                                                                                              | Line |
| ----------------------------------------------------------------------------------------------------------------- | ---- |
| [`elementgetschematypeinfo02`](https://www.w3.org/2004/04/ecmascript/level3/core/elementgetschematypeinfo02.html) | 100  |
| [`elementgetschematypeinfo07`](https://www.w3.org/2004/04/ecmascript/level3/core/elementgetschematypeinfo07.html) | 106  |
| [`typeinfogettypename04`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfogettypename04.html)           | 105  |
| [`typeinfoisderivedfrom15`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom15.html)       | 98   |
| [`typeinfoisderivedfrom16`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom16.html)       | 98   |
| [`typeinfoisderivedfrom17`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom17.html)       | 98   |
| [`typeinfoisderivedfrom18`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom18.html)       | 98   |
| [`typeinfoisderivedfrom19`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom19.html)       | 98   |
| [`typeinfoisderivedfrom21`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom21.html)       | 98   |
| [`typeinfoisderivedfrom40`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom40.html)       | 98   |
| [`typeinfoisderivedfrom41`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom41.html)       | 98   |
| [`typeinfoisderivedfrom58`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom58.html)       | 98   |
| [`typeinfoisderivedfrom59`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom59.html)       | 101  |
| [`typeinfoisderivedfrom66`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom66.html)       | 104  |
| [`typeinfoisderivedfrom67`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom67.html)       | 100  |
| [`typeinfoisderivedfrom68`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom68.html)       | 100  |
| [`typeinfoisderivedfrom73`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom73.html)       | 99   |

### DOM suite: 5 tests of an older rule for names

```js
doc.createElementNS('http://www.example.org/domts/wellformed01', 'LegalName\u088E');
```

U+088E is an Arabic letter, ࢎ. The tests expect an XML 1.0 document to refuse it in a name, as the Third Edition of XML
1.0, which DOM Level 3 Core cites, did. The Fifth Edition of 2008 allows it, and "is not a new version of XML", while
the DOM checks a name only "according to the XML version in use". exemplar's parser and DOM both follow the Fifth
Edition: a DOM that refused the name could not create an element that the parser reads from `<LegalNameࢎ/>`.

The tests need a name that XML 1.1 allows and XML 1.0 does not. The Fifth Edition's rules for names are those of XML
1.1, so there is none.

| Test                                                                                        | Line | Creates      |
| ------------------------------------------------------------------------------------------- | ---- | ------------ |
| [`canonicalform06`](https://www.w3.org/2004/04/ecmascript/level3/core/canonicalform06.html) | 101  | an element   |
| [`infoset06`](https://www.w3.org/2004/04/ecmascript/level3/core/infoset06.html)             | 100  | an element   |
| [`wellformed01`](https://www.w3.org/2004/04/ecmascript/level3/core/wellformed01.html)       | 100  | an element   |
| [`wellformed02`](https://www.w3.org/2004/04/ecmascript/level3/core/wellformed02.html)       | 96   | an element   |
| [`wellformed04`](https://www.w3.org/2004/04/ecmascript/level3/core/wellformed04.html)       | 100  | an attribute |

### DOM suite: 2 tests that allow one error where there can be two

Each gives an element an attribute with a name XML 1.0 did not allow, and accepts only that error when the document is
normalized. But the attribute is made with `setAttribute`, a DOM Level 1 method, and namespace normalization (DOM Level
3 Core, Appendix B) reports that too: "report an error: no namespace fixup will be performed on this node". exemplar
fails both earlier, at line 106, for the older rule for names above.

```js
docElem.setAttribute('LegalName\u088E', 'foo'); // no namespace, no local name
doc.normalizeDocument();
assertEquals('type', 'wf-invalid-character-in-node-name', type); // for every error reported
```

| Test                                                                                  | Line |
| ------------------------------------------------------------------------------------- | ---- |
| [`infoset07`](https://www.w3.org/2004/04/ecmascript/level3/core/infoset07.html)       | 142  |
| [`wellformed03`](https://www.w3.org/2004/04/ecmascript/level3/core/wellformed03.html) | 142  |

### DOM suite: 1 test that miscounts characters

The first `<code>` of `files/datatype_normalization2.xml` holds a line break, four spaces, `EMP  0001` and a line break:
15 characters. The test expects 18.

| Test                                                                            | Line |
| ------------------------------------------------------------------------------- | ---- |
| [`infoset03`](https://www.w3.org/2004/04/ecmascript/level3/core/infoset03.html) | 125  |

### XInclude suite: 2 tests that merge declarations the specification keeps apart

Each of these documents declares an unparsed entity `image` and a notation `jpg`, and includes `ents/unparent.xml`,
which declares them again with the same system identifiers, `gris.jpg` and `jpg`. The two files are in different
directories, so the declarations name different files: `docs/gris.jpg` and `ents/gris.jpg`. The tests expect them merged
as duplicates. XInclude §4.5.1 and §4.5.2 count declarations as duplicates when their declaration base URIs match too,
or when the processor can tell in another way, such as by system identifiers that resolve to the same URI, and make two
with the same name that are not duplicates a fatal error. exemplar, like the JDK, rejects both documents. The tests date
from January 2003, before the Recommendation.

```xml
<!-- docs/nist-include-55.xml -->
<!DOCTYPE x [ <!NOTATION jpg SYSTEM "jpg"> <!ENTITY image SYSTEM "gris.jpg" NDATA jpg> … ]>
<x><xinclude:include href="../ents/unparent.xml"/><view sun="image"/></x>

<!-- ents/unparent.xml: the same declarations, resolved against ents/ -->
<!DOCTYPE view [ <!NOTATION jpg SYSTEM "jpg"> <!ENTITY image SYSTEM "gris.jpg" NDATA jpg> … ]>
<view sun="image"/>
```

| Test              | Files                                                                   | Index entry                             |
| ----------------- | ----------------------------------------------------------------------- | --------------------------------------- |
| `Nist-include-21` | `XIncl20060927/Nist/test/docs/nist-include-21.xml`, `ents/unparent.xml` | `XIncl20060927/testdescr.xml`, line 319 |
| `Nist-include-55` | `XIncl20060927/Nist/test/docs/nist-include-55.xml`, `ents/unparent.xml` | `XIncl20060927/testdescr.xml`, line 615 |

### QT3: 2 tests that expect case data from before Unicode 7.0

Each test maps every character from U+0370 to U+03FF, Greek and Coptic, to upper or lower case, and compares the list of
code points. Unicode 7.0 added U+037F, Greek capital letter yot, and paired it with U+03F3, Greek letter yot, so that
each is the other's case mapping. Both tests expect the two letters to map to themselves, as they did before Unicode
7.0, though each declares `<dependency type="unicode-version" value="7.0"/>`. Their description says they fail with JDK
6 but succeed with a later JDK, so the expected lists likely come from a JDK with older Unicode data. F&O 3.1 §1.1
leaves the Unicode version to the implementation and recommends the latest. exemplar uses JavaScript's own case mapping,
which follows the runtime's Unicode, 17.0 in Node 24. Every other character in the range matches. Saxon-JS 2 and 3
return the same as exemplar. The tests are unchanged in w3c/qt3tests today.

```xquery
fn:string-to-codepoints(fn:lower-case(fn:codepoints-to-string(880 to 1023)))
(: expected for U+037F: 895, itself; exemplar returns 1011, U+03F3 :)
fn:string-to-codepoints(fn:upper-case(fn:codepoints-to-string(880 to 1023)))
(: expected for U+03F3: 1011, itself; exemplar returns 895, U+037F :)
```

| Test               | File                          | Character             |
| ------------------ | ----------------------------- | --------------------- |
| `fn-lower-case-19` | `fn/lower-case.xml`, line 202 | U+037F, expected 895  |
| `fn-upper-case-19` | `fn/upper-case.xml`, line 202 | U+03F3, expected 1011 |

### QT3: 1 test that calls a function with an argument of the wrong type

The test is for a processor without XQuery. It finds `fn:load-xquery-module#1` with `function-lookup` and calls it with
the integer `0`, expecting `FOQM0006`, the error the function raises when no XQuery processor is available. But the
function's one parameter is an `xs:string`, and XPath converts and checks every argument of a call against its parameter
type before the function runs (XPath 3.1 §3.1.5.1). `0` is not a string, so the call raises `XPTY0004`, and the
function, which is where `FOQM0006` is raised, is never reached. XPath lets a processor choose which error to report
only when an expression raises more than one (§2.3.1, §2.3.3), and even then `XPTY0004` is allowed. The test beside it,
`fn-function-lookup-764`, calls `load-xquery-module#2` the same way with a string and a map, and exemplar raises
`FOQM0006` there; the tests of `load-xquery-module` itself, which are for XQuery, pass strings too. Saxon-JS 2 and 3
raise `XPTY0004` for this one too.

```xpath
function-lookup(fn:QName('http://www.w3.org/2005/xpath-functions', 'load-xquery-module'), 1)(0)
(: expected FOQM0006; exemplar raises XPTY0004, as 0 is not an xs:string :)
```

| Test                     | File                                | Expected   | exemplar   |
| ------------------------ | ----------------------------------- | ---------- | ---------- |
| `fn-function-lookup-761` | `fn/function-lookup.xml`, line 5328 | `FOQM0006` | `XPTY0004` |

### QT3: 9 durations that overflow only with a digit limit

The tests expect a duration of 768,614,336,404,564,651 years to overflow: `FODT0002`, or for `castable`, `false`. F&O
3.1 §19.2 raises that error for a cast only "if the value is too large or too small to be represented by the
implementation", and §9.7.1, for `avg`, only "If a processor limits the number of digits allowed in the representation
of xs:integer and xs:decimal". A processor without a limit, such as one with big integers, must accept the value.

```xpath
"-P768614336404564651Y" cast as xs:duration  (: expected FODT0002 :)
```

| Test                                  | File                                   |
| ------------------------------------- | -------------------------------------- |
| `cbcl-avg-003`                        | `fn/avg.xml`, line 2098                |
| `cbcl-cast-duration-001`              | `prod/CastExpr.derived.xml`, line 790  |
| `cbcl-cast-duration-002`              | `prod/CastExpr.derived.xml`, line 799  |
| `cbcl-cast-yearMonthDuration-001`     | `prod/CastExpr.derived.xml`, line 1388 |
| `cbcl-cast-yearMonthDuration-002`     | `prod/CastExpr.derived.xml`, line 1397 |
| `cbcl-castable-duration-001`          | `prod/CastableExpr.xml`, line 7542     |
| `cbcl-castable-duration-002`          | `prod/CastableExpr.xml`, line 7551     |
| `cbcl-castable-yearMonthDuration-001` | `prod/CastableExpr.xml`, line 8087     |
| `cbcl-castable-yearMonthDuration-002` | `prod/CastableExpr.xml`, line 8096     |

### QT3: 3 tests that need more digits than a processor must have

The tests use the year 654321. F&O 3.1 §9.1.1 asks only for "positive year values with a minimum of 4 digits (i.e.,
YYYY)", and §19.2 has a processor with that limit raise `FODT0001`, which no test accepts.

```xpath
format-date(xs:date("654321-01-01"), …)
```

| Test              | File                           |
| ----------------- | ------------------------------ |
| `format-date-038` | `fn/format-date.xml`, line 772 |
| `format-date-039` | `fn/format-date.xml`, line 781 |
| `format-date-040` | `fn/format-date.xml`, line 790 |

### QT3: 4 tests that need an exact Unicode collation

A collation URI of the Unicode Collation Algorithm may end in `fallback=no`, which makes a processor that lacks the
collation raise an error. These do not, so F&O 3.1 §5.3.3 lets the processor use another: "It might even, as a last
resort, fall back to using codepoint collation." The first two also need collation keys, which §5.3.8 calls "an
implementation-defined property of the collation". `compare-042` needs a space to count, which a collation "that is
known to differ from the UCA definition", allowed too, may ignore. None declares the suite's own dependency for such
tests, `advanced-uca-fallback`.

```xpath
let $C := "http://www.w3.org/2013/collation/UCA?lang=en;strength=primary"
return collation-key("abc", $C) eq collation-key("ABC", $C)  (: must be true :)
```

| Test                    | File                             |
| ----------------------- | -------------------------------- |
| `collation-key-008`     | `fn/collation-key.xml`, line 86  |
| `collation-key-009l`    | `fn/collation-key.xml`, line 110 |
| `compare-042`           | `fn/compare.xml`, line 816       |
| `fn-deep-equal-maps-14` | `fn/deep-equal.xml`, line 1229   |

### QT3: 3 tests that need there to be no default collection

`collection()` with no argument returns the default collection, and is an error only when there is none. XPath 3.1
§2.1.2 says "The value of default collection may be initialized by the implementation." It says the same of the default
URI collection, which `uri-collection()` returns. The tests accept only the error.

| Test                 | File                             |
| -------------------- | -------------------------------- |
| `collection-901`     | `fn/collection.xml`, line 470    |
| `uri-collection-901` | `fn/uri-collection.xml`, line 66 |
| `uri-collection-903` | `fn/uri-collection.xml`, line 75 |

### QT3: 2 tests that accept one of two errors

- `K2-SeqDocFunc-14` calls `doc(':/')`, which is no valid URI, and accepts only `FODC0005`. F&O 3.1 §14.6.1 makes that
  error optional, "A dynamic error may be raised", and also has `FODC0002`, for a document that "cannot be retrieved".
- `fn-function-lookup-764` calls `load-xquery-module("", map{})` without an XQuery processor, and accepts only
  `FOQM0006`, for the missing processor. The empty string is an error too, §16.3.1: "If $module-uri is a zero length
  string, a dynamic error is raised [err:FOQM0001]." When there are two errors, XPath 3.1 §2.3.1 says "any non-empty
  subset of these errors may be reported".

| Test                     | File                                | Accepts only | Also right |
| ------------------------ | ----------------------------------- | ------------ | ---------- |
| `K2-SeqDocFunc-14`       | `fn/doc.xml`, line 289              | `FODC0005`   | `FODC0002` |
| `fn-function-lookup-764` | `fn/function-lookup.xml`, line 5373 | `FOQM0006`   | `FOQM0001` |

### XSLT: 10 tests that accept one of two errors

Each stylesheet has two errors, and the test accepts only one of them. XSLT 3.0 §2.14 says "It is
implementation-dependent which of the several errors is signaled." In `package-200`, for example, the version is no
version range, and no package matches it either:

```xml
<xsl:use-package name="http://www.w3.org/xslt30tests/package-200" package-version="'1.0.0'"/>
<!-- expected XTSE3000, no such package; XTSE0020, not a permitted value, is right too -->
```

| Test              | File                                                 | Accepts only             | Also right | The other error                                                                       |
| ----------------- | ---------------------------------------------------- | ------------------------ | ---------- | ------------------------------------------------------------------------------------- |
| `package-021err`  | `decl/package/_package-test-set.xml`, line 647       | `XTSE3050`               | `XTSE0020` | the used package names a function `me:function1#0`, which is no name                  |
| `package-022err`  | `decl/package/_package-test-set.xml`, line 695       | `XTSE3050`               | `XTSE0020` | `xsl:accept component="function#0"` names no kind of component                        |
| `package-200`     | `decl/package/_package-test-set.xml`, line 1076      | `XTSE3000`               | `XTSE0020` | the version is `'1.0.0'`, quotes included, which is no version range (§3.5.2)         |
| `error-1660e`     | `misc/error/_error-test-set.xml`, line 9489          | `XTSE1660`               | `XTSE0020` | `strict` is no value `default-validation` may have                                    |
| `validation-0104` | `attr/validation/_validation-test-set.xml`, line 206 | `XTSE1660`               | `XTSE0020` | `strict` is no value `default-validation` may have                                    |
| `iterate-024`     | `insn/iterate/_iterate-test-set.xml`, line 354       | `XTSE0010`               | `XTSE0090` | an `xsl:param` has the unknown attribute `export`                                     |
| `key-092`         | `fn/key/_key-test-set.xml`, line 1719                | `XTSE0010`               | `XTSE1205` | `xsl:key` has both `use` and content (§20.2.1)                                        |
| `output-0187`     | `decl/output/_output-test-set.xml`, line 2633        | `SEPM0009`               | `SESU0013` | the output is XML 1.1, which a serializer need not support (Serialization 3.1 §5.1.1) |
| `output-0284`     | `decl/output/_output-test-set.xml`, line 4002        | `SEPM0016` or `XTSE0020` | `SESU0013` | the output is XML 1.1, which a serializer need not support (Serialization 3.1 §5.1.1) |
| `merge-077`       | `insn/merge/_merge-test-set.xml`, line 1266          | `XTDE3490`               | `XTDE2220` | the input is out of order unless spaces and hyphens are ignored (§15.5)               |

### XSLT: 2 tests that accept one of two codes for a duplicate key

Each has the same key twice in an XPath map constructor, and accepts only `XTDE3365`, the code of XSLT 3.0 §21.4. A
processor with the XPath 3.1 feature "must implement XPath 3.1" (§27.7), whose §3.11.1.1 has another: "If two or more
entries have the same key value then a dynamic error is raised [err:XQDY0137]."

| Test             | File                                                 |
| ---------------- | ---------------------------------------------------- |
| `si-fork-814`    | `strm/si-fork/_si-fork-test-set.xml`, line 838       |
| `sx-MapExpr-007` | `strm/sx-MapExpr/_sx-MapExpr-test-set.xml`, line 137 |

### XSLT: 1 test that must be rejected before its error can arise

`json-to-xml-typed-010` is for a processor that is not schema-aware, and expects `XTDE3245` from
`json-to-xml(…, map{'validate': true()})`. Its stylesheet also has `xsl:import-schema`, and XSLT 3.0 §27.2 says "A
non-schema-aware processor must signal a static error if a package includes an xsl:import-schema declaration." That is
`XTSE1650`, and the stylesheet never runs.

| Test                    | File                                                 |
| ----------------------- | ---------------------------------------------------- |
| `json-to-xml-typed-010` | `fn/json-to-xml/_json-to-xml-test-set.xml`, line 542 |

### XSLT: 7 tests that expect a code the specification gives to another error

Each test expects a code that XSLT 3.0 does not give to its error.

- `evaluate-042` runs `xsl:evaluate` on `$p1 + $p2` in a loop, binding `$p2` on the first run but not the second, and
  expects `XPST0008`, the XPath code for an undeclared variable. XSLT 3.0 §10.4 makes any static error in the expression
  `xsl:evaluate` compiles a dynamic error, `XTDE3160`. The test's comment says it tests caching: Saxon-HE reuses the
  expression compiled on the first run, so it finds the missing variable only while evaluating. Started at a run that
  binds no `$p2`, Saxon-HE raises `XTDE3160` too.
- `extension-functions-0105` names the XML Schema namespace in `extension-element-prefixes`, uses an element in it, and
  expects `XTSE0800`, a code XSLT 3.0 no longer has. §24 makes a reserved namespace there `XTSE0085`, used or not, and
  `math-3702`, a later test of the same rule, expects `XTSE0085`. Saxon-HE raises `XTSE0085` first; Saxon-JS raises only
  `XTSE0085`.
- `static-013` gives a parameter a default of the wrong type, and expects `XTDE0050`, the code for a mandatory parameter
  with no value. §9.2.2 says "An explicit default for a parameter is indicated by the presence of either a select
  attribute or a non-empty sequence constructor", so this one is not mandatory, and the wrong type is `XTTE0590`
  (§9.2.1).
- `static-012` and `error-0610d` give no value to a stylesheet parameter with `as="xs:integer"` and no default, and
  expect `XTDE0700`. §9.2.2 calls such a parameter implicitly mandatory, and §2.3.2 makes it `XTDE0050` when "a
  stylesheet declares a visible stylesheet parameter that is explicitly or implicitly mandatory" and no value is
  supplied. `XTDE0700` is for "a template that has an explicitly mandatory or implicitly mandatory parameter" (§9.2.2).
  The working group settled this in [bug 28355](https://www.w3.org/Bugs/Public/show_bug.cgi?id=28355) on 23 April 2015,
  after both tests were last changed.
- `error-0600a` gives a template parameter of type `xs:integer` the default `3.5`, and expects `XTTE0600`, a code XSLT
  3.0 no longer has. §9.2.1 says "the default value is used as the supplied value", and gives `XTTE0590` to a supplied
  value that cannot be converted.
- `collations-1006` names a Unicode collation in `default-collation`, and accepts only `FOCH0002` from a processor that
  lacks it. §3.7.1 makes a `default-collation` that "contains no URI that the implementation recognizes as a collation
  URI" the static error `XTSE0125`, and §13.4 says of a missing Unicode collation that "the error code should be the
  same as if the collation URI were not recognized".

```xml
<xsl:transform version="3.0" extension-element-prefixes="xs" xmlns:xs="http://www.w3.org/2001/XMLSchema" …>
  …<xs:special><xsl:fallback/></xs:special>…   <!-- expected XTSE0800; exemplar raises XTSE0085 -->
</xsl:transform>
```

| Test                       | File                                                                | Expected   | Right answer |
| -------------------------- | ------------------------------------------------------------------- | ---------- | ------------ |
| `evaluate-042`             | `insn/evaluate/_evaluate-test-set.xml`, line 751                    | `XPST0008` | `XTDE3160`   |
| `extension-functions-0105` | `fn/extension-functions/_extension-functions-test-set.xml`, line 81 | `XTSE0800` | `XTSE0085`   |
| `static-013`               | `attr/static/_static-test-set.xml`, line 506                        | `XTDE0050` | `XTTE0590`   |
| `static-012`               | `attr/static/_static-test-set.xml`, line 467                        | `XTDE0700` | `XTDE0050`   |
| `error-0610d`              | `misc/error/_error-test-set.xml`, line 4343                         | `XTDE0700` | `XTDE0050`   |
| `error-0600a`              | `misc/error/_error-test-set.xml`, line 4243                         | `XTTE0600` | `XTTE0590`   |
| `collations-1006`          | `misc/collations/_collations-test-set.xml`, line 735                | `FOCH0002` | `XTSE0125`   |

### XSLT: 1 test that starts at a private template

The test runs the named template `main` of an `xsl:package`, and expects `XPTY0004` from the accumulator it reads. In an
`xsl:package`, a named template with no `visibility` attribute is private, and a run can start only at a public or final
one (XSLT 3.0 §2.3.4), so exemplar raises `XTDE0040` before the template runs. The suite made the initial templates of
most of its other packages public in 2019; this one was missed. Saxon-HE passes only because it raises the type error
while it compiles the accumulator, before the run starts.

```xml
<xsl:package version="3.0" declared-modes="no">
  <xsl:template match="/" name="main">…</xsl:template>   <!-- private: no visibility attribute -->
</xsl:package>
```

| Test              | File                                                   | Expected   | exemplar   |
| ----------------- | ------------------------------------------------------ | ---------- | ---------- |
| `accumulator-038` | `decl/accumulator/_accumulator-test-set.xml`, line 761 | `XPTY0004` | `XTDE0040` |

### XSLT: 1 test that expects one parser's XInclude base URIs

The source includes `dir/data2.xml`, whose root element is `<para xml:base="dir5/data.xml">`. The element's base URI is
therefore `dir/dir5/data.xml`. XInclude 1.0 §4.5.5 keeps it so, by giving the included element a new `xml:base`: "If an
xml:base attribute information item is already present, it is replaced by the new attribute." The test expects what the
JDK's parser does instead: it keeps `xml:base="dir5/data.xml"`, now resolved against the including document. The catalog
itself says "Xerces doesn't appear to do this".

| Who                                      | Base URI of the included `para` |
| ---------------------------------------- | ------------------------------- |
| The specification, exemplar, and libxml2 | `fn/base-uri/dir/dir5/data.xml` |
| The test, and the JDK                    | `fn/base-uri/dir5/data.xml`     |

| Test           | File                                           |
| -------------- | ---------------------------------------------- |
| `base-uri-052` | `fn/base-uri/_base-uri-test-set.xml`, line 938 |

### XSLT: 2 tests that need what only one place supplies

- `merge-097` reads `uri-collection('.?select=merge-097-*.xml')`, a collection of files chosen by a pattern. Its catalog
  note says the URI is in one processor's format, "and is therefore not interoperable"; the test declares no collection,
  so the runner supplies none.
- `evaluate-048` reads `https://www.saxonica.com/welcome/welcome.xml` with `fn:document` inside `xsl:evaluate`, and
  expects either the page or `XTDE3160`. The page is not well-formed XML, so no processor gets it, and `xsl:evaluate`
  need not offer `fn:document` (XSLT 3.0 §10.4.1). Where it does not, as in exemplar, `function-lookup` finds none, and
  calling the empty sequence it gives is `XPTY0004`; where it does, the page is `FODC0002`.

| Test           | File                                             | Expected                | exemplar   |
| -------------- | ------------------------------------------------ | ----------------------- | ---------- |
| `merge-097`    | `insn/merge/_merge-test-set.xml`, line 1603      | 8 merged items          | `FODC0002` |
| `evaluate-048` | `insn/evaluate/_evaluate-test-set.xml`, line 834 | the page, or `XTDE3160` | `XPTY0004` |

### XSLT: 16 tests that need one order for nodes of separate trees

The `/` operator puts nodes in document order, which for nodes of separate trees is up to the processor: XPath 3.1
§2.4.1 says "The relative order of nodes in distinct trees is stable but implementation-dependent". These tests use `/`
over copies, or over nodes that each stand alone, and expect one order.

```xml
<!-- static-032: my:getNodeKind returns a new text node each time, and / sorts them -->
<result kinds="{string-join($keys/my:getNodeKind(.), ' ')}"/>
```

| Test                     | File                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------- |
| `static-032`             | `attr/static/_static-test-set.xml`, line 922                                       |
| `sf-copy-of-004`         | `strm/sf-copy-of/_sf-copy-of-test-set.xml`, line 28                                |
| `sf-deep-equal-009`      | `strm/sf-deep-equal/_sf-deep-equal-test-set.xml`, line 261                         |
| `sf-snapshot-0201`       | `strm/sf-snapshot/_sf-snapshot-test-set.xml`, line 127                             |
| `si-copy-004`            | `strm/si-copy/_si-copy-test-set.xml`, line 60                                      |
| `si-copy-of-004`         | `strm/si-copy-of/_si-copy-of-test-set.xml`, line 59                                |
| `si-document-004`        | `strm/si-document/_si-document-test-set.xml`, line 60                              |
| `si-element-004`         | `strm/si-element/_si-element-test-set.xml`, line 67                                |
| `si-group-033`           | `strm/si-for-each-group/_si-for-each-group-test-set.xml`, line 721                 |
| `si-iterate-036`         | `strm/si-iterate/_si-iterate-test-set.xml`, line 200                               |
| `si-result-document-004` | `strm/si-result-document/_si-result-document-test-set.xml`, line 60                |
| `sx-for-004`             | `strm/sx-ForExpr/_sx-ForExpr-test-set.xml`, line 50                                |
| `sx-square-array-018`    | `strm/sx-SquareArrayConstructor/_sx-SquareArrayConstructor-test-set.xml`, line 162 |
| `sx-square-array-019`    | `strm/sx-SquareArrayConstructor/_sx-SquareArrayConstructor-test-set.xml`, line 175 |
| `sx-square-array-117`    | `strm/sx-SquareArrayConstructor/_sx-SquareArrayConstructor-test-set.xml`, line 523 |
| `sx-square-array-118`    | `strm/sx-SquareArrayConstructor/_sx-SquareArrayConstructor-test-set.xml`, line 536 |

### XSLT: 1 test that expects `/` to keep a reversed order

The test reverses some sections and takes their `id` attributes with `/`, and expects them still reversed. XPath 3.1
§3.3.1.1 puts the nodes `/` selects back in order: "The resulting node sequence is returned in document order."

```xpath
reverse(snapshot(/chapter)//section)/@id
```

| Test             | File                                                |
| ---------------- | --------------------------------------------------- |
| `sf-reverse-001` | `strm/sf-reverse/_sf-reverse-test-set.xml`, line 10 |

### XSLT: 7 tests that need an optional feature without declaring it

The suite lets a test declare what it needs, as `id-001` does for fragment identifiers and `number-0812` for German, and
leaves out processors without it. These need something the specification leaves to the processor, but do not say so.

- **Fragment identifiers,** as in `doc.xml#part`. For stylesheets, XSLT 3.0 §3.11.1 leaves open "whether fragment
  identifiers are supported"; the suite itself marks both `include` tests `missing-dependency-embedded`. For documents,
  F&O 3.1 §14.6.1 says "The effect of a fragment identifier in the supplied URI is implementation-defined." In
  `document()`, they depend on the media type, and §20.1 says "The set of media types recognized by a processor is
  implementation-defined."
- **An exact collation.** The URI of `sort-079` does not say `fallback=no`, so §13.4 lets a processor "fall back to
  using codepoint collation".
- **German numbers.** §12.4 says "The set of languages for which numbering is supported is implementation-defined."

| Test            | File                                            | Needs                                             | Left open by           |
| --------------- | ----------------------------------------------- | ------------------------------------------------- | ---------------------- |
| `include-0102`  | `decl/include/_include-test-set.xml`, line 49   | fragment identifiers in `xsl:include`             | §3.11.1                |
| `include-0103`  | `decl/include/_include-test-set.xml`, line 66   | fragment identifiers in `xsl:include`             | §3.11.1                |
| `docbook-003`   | `misc/docbook/_docbook-test-set.xml`, line 54   | fragment identifiers in `xsl:source-document`     | §18.1, F&O 3.1 §14.6.1 |
| `docbook-004`   | `misc/docbook/_docbook-test-set.xml`, line 72   | fragment identifiers in `xsl:source-document`     | §18.1, F&O 3.1 §14.6.1 |
| `document-1503` | `fn/document/_document-test-set.xml`, line 1168 | fragment identifiers in `document()`              | §20.1                  |
| `sort-079`      | `insn/sort/_sort-test-set.xml`, line 1457       | an exact Unicode collation, without `fallback=no` | §13.4                  |
| `number-2506`   | `insn/number/_number-test-set.xml`, line 1739   | numbers in German words                           | §12.4                  |

### XSLT: 8 tests that refuse another allowed result

- `stream-available-004` and `005` ask whether a file can be streamed that starts well but is not well-formed further
  on, and accept only true. XSLT 3.0 §18.1.3 lets a processor say false if it "detected some other condition that would
  prevent a call on xsl:source-document with streamable="yes" executing successfully".
- `try-034` writes a lot of output with `rollback-output="no"`, then fails, and expects that the error cannot be caught.
  §8.3.1 says "it is implementation-dependent whether an attempt to catch this error using xsl:catch will be
  successful". `error-3530a`, the same case, accepts both.
- `stream-006` and `non-stream-006` read a document with an invalid URI, and accept only `FODC0005`. F&O 3.1 §14.6.1
  makes that error optional, "A dynamic error may be raised", and `FODC0002` is right too.
- The `sf-xml-to-json` tests need a space before some `{` and `[` in indented JSON. §22.4 says of such space: "The
  specification imposes no constraints on how this is done."

| Test                   | File                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `stream-available-004` | `fn/stream-available/_stream-available-test-set.xml`, line 54  |
| `stream-available-005` | `fn/stream-available/_stream-available-test-set.xml`, line 67  |
| `try-034`              | `insn/try/_try-test-set.xml`, line 608                         |
| `stream-006`           | `insn/source-document/_source-document-test-set.xml`, line 102 |
| `non-stream-006`       | `insn/source-document/_source-document-test-set.xml`, line 584 |
| `sf-xml-to-json-002`   | `strm/sf-xml-to-json/_sf-xml-to-json-test-set.xml`, line 22    |
| `sf-xml-to-json-003`   | `strm/sf-xml-to-json/_sf-xml-to-json-test-set.xml`, line 39    |
| `sf-xml-to-json-007`   | `strm/sf-xml-to-json/_sf-xml-to-json-test-set.xml`, line 91    |

### XSLT: 1 test whose future date has passed

The test checks that a date in the past is before the current time and that one in the future is not. The second date is
fixed at 23 December 2026, 13:13, and the test expects `false` for it. Since that moment the right answer is `true`, so
every correct processor now fails the test.

```xml
<xsl:variable name="now" select="current-dateTime()"/>
<xsl:value-of select="xs:dateTime('2026-12-23T13:13:00') &lt;= $now"/>  <!-- the test expects false -->
```

| Test       | File                                                                            | Expected                          | Right answer since then          |
| ---------- | ------------------------------------------------------------------------------- | --------------------------------- | -------------------------------- |
| `date-018` | `type/date/_date-test-set.xml`, line 268, and `type/date/date-018.xsl`, line 15 | `<out>true</out><out>false</out>` | `<out>true</out><out>true</out>` |

## Tests that do not apply

### XML suite: 313 tests of name rules the Fifth Edition removed

Until its Fourth Edition, XML 1.0 listed, in Appendix B, exactly which Unicode characters may appear in names:
productions 84 to 89, `Letter`, `BaseChar`, `Ideographic`, `CombiningChar`, `Digit` and `Extender`. The Fifth Edition of
2008 replaced these lists with broad ranges, so that names may use almost any letter, including those added to Unicode
since. These tests check that a character outside the old lists is rejected, which no longer holds. The suite's index
marks each of them `EDITION="1 2 3 4"`, and the runner leaves out any test whose editions do not include the fifth.

```xml
<!-- ibm85n03.xml: Ĳ (U+0132) was not a BaseChar, so this PI target was an error -->
<!DOCTYPE animal [
<!ELEMENT animal ANY>
<?Ĳ an illegal char #x132 in PITarget ?>
]>
<animal/>
```

Under the Fifth Edition, `Ĳ` may start a name, and exemplar accepts the document. One test in the group is of another
kind: `x-rmt-008` declares `version="1.7"`, which the Fourth Edition rejected and the Fifth accepts as a document to be
read as XML 1.0.

The reports count each test once per configuration, as 312 `not-wf` tests and 1 `error` test.

<details>
<summary>Appendix B, production 85, BaseChar: 196 tests</summary>

| Test                           | File                                   |
| ------------------------------ | -------------------------------------- |
| `ibm-not-wf-P85-ibm85n03.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n03.xml`  |
| `ibm-not-wf-P85-ibm85n04.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n04.xml`  |
| `ibm-not-wf-P85-ibm85n05.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n05.xml`  |
| `ibm-not-wf-P85-ibm85n06.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n06.xml`  |
| `ibm-not-wf-P85-ibm85n07.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n07.xml`  |
| `ibm-not-wf-P85-ibm85n08.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n08.xml`  |
| `ibm-not-wf-P85-ibm85n09.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n09.xml`  |
| `ibm-not-wf-P85-ibm85n10.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n10.xml`  |
| `ibm-not-wf-P85-ibm85n100.xml` | `xmlconf/ibm/not-wf/P85/ibm85n100.xml` |
| `ibm-not-wf-P85-ibm85n101.xml` | `xmlconf/ibm/not-wf/P85/ibm85n101.xml` |
| `ibm-not-wf-P85-ibm85n102.xml` | `xmlconf/ibm/not-wf/P85/ibm85n102.xml` |
| `ibm-not-wf-P85-ibm85n103.xml` | `xmlconf/ibm/not-wf/P85/ibm85n103.xml` |
| `ibm-not-wf-P85-ibm85n104.xml` | `xmlconf/ibm/not-wf/P85/ibm85n104.xml` |
| `ibm-not-wf-P85-ibm85n105.xml` | `xmlconf/ibm/not-wf/P85/ibm85n105.xml` |
| `ibm-not-wf-P85-ibm85n106.xml` | `xmlconf/ibm/not-wf/P85/ibm85n106.xml` |
| `ibm-not-wf-P85-ibm85n107.xml` | `xmlconf/ibm/not-wf/P85/ibm85n107.xml` |
| `ibm-not-wf-P85-ibm85n108.xml` | `xmlconf/ibm/not-wf/P85/ibm85n108.xml` |
| `ibm-not-wf-P85-ibm85n109.xml` | `xmlconf/ibm/not-wf/P85/ibm85n109.xml` |
| `ibm-not-wf-P85-ibm85n11.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n11.xml`  |
| `ibm-not-wf-P85-ibm85n110.xml` | `xmlconf/ibm/not-wf/P85/ibm85n110.xml` |
| `ibm-not-wf-P85-ibm85n111.xml` | `xmlconf/ibm/not-wf/P85/ibm85n111.xml` |
| `ibm-not-wf-P85-ibm85n112.xml` | `xmlconf/ibm/not-wf/P85/ibm85n112.xml` |
| `ibm-not-wf-P85-ibm85n113.xml` | `xmlconf/ibm/not-wf/P85/ibm85n113.xml` |
| `ibm-not-wf-P85-ibm85n114.xml` | `xmlconf/ibm/not-wf/P85/ibm85n114.xml` |
| `ibm-not-wf-P85-ibm85n115.xml` | `xmlconf/ibm/not-wf/P85/ibm85n115.xml` |
| `ibm-not-wf-P85-ibm85n116.xml` | `xmlconf/ibm/not-wf/P85/ibm85n116.xml` |
| `ibm-not-wf-P85-ibm85n117.xml` | `xmlconf/ibm/not-wf/P85/ibm85n117.xml` |
| `ibm-not-wf-P85-ibm85n118.xml` | `xmlconf/ibm/not-wf/P85/ibm85n118.xml` |
| `ibm-not-wf-P85-ibm85n119.xml` | `xmlconf/ibm/not-wf/P85/ibm85n119.xml` |
| `ibm-not-wf-P85-ibm85n12.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n12.xml`  |
| `ibm-not-wf-P85-ibm85n120.xml` | `xmlconf/ibm/not-wf/P85/ibm85n120.xml` |
| `ibm-not-wf-P85-ibm85n121.xml` | `xmlconf/ibm/not-wf/P85/ibm85n121.xml` |
| `ibm-not-wf-P85-ibm85n122.xml` | `xmlconf/ibm/not-wf/P85/ibm85n122.xml` |
| `ibm-not-wf-P85-ibm85n123.xml` | `xmlconf/ibm/not-wf/P85/ibm85n123.xml` |
| `ibm-not-wf-P85-ibm85n124.xml` | `xmlconf/ibm/not-wf/P85/ibm85n124.xml` |
| `ibm-not-wf-P85-ibm85n125.xml` | `xmlconf/ibm/not-wf/P85/ibm85n125.xml` |
| `ibm-not-wf-P85-ibm85n126.xml` | `xmlconf/ibm/not-wf/P85/ibm85n126.xml` |
| `ibm-not-wf-P85-ibm85n127.xml` | `xmlconf/ibm/not-wf/P85/ibm85n127.xml` |
| `ibm-not-wf-P85-ibm85n128.xml` | `xmlconf/ibm/not-wf/P85/ibm85n128.xml` |
| `ibm-not-wf-P85-ibm85n129.xml` | `xmlconf/ibm/not-wf/P85/ibm85n129.xml` |
| `ibm-not-wf-P85-ibm85n13.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n13.xml`  |
| `ibm-not-wf-P85-ibm85n130.xml` | `xmlconf/ibm/not-wf/P85/ibm85n130.xml` |
| `ibm-not-wf-P85-ibm85n131.xml` | `xmlconf/ibm/not-wf/P85/ibm85n131.xml` |
| `ibm-not-wf-P85-ibm85n132.xml` | `xmlconf/ibm/not-wf/P85/ibm85n132.xml` |
| `ibm-not-wf-P85-ibm85n133.xml` | `xmlconf/ibm/not-wf/P85/ibm85n133.xml` |
| `ibm-not-wf-P85-ibm85n134.xml` | `xmlconf/ibm/not-wf/P85/ibm85n134.xml` |
| `ibm-not-wf-P85-ibm85n135.xml` | `xmlconf/ibm/not-wf/P85/ibm85n135.xml` |
| `ibm-not-wf-P85-ibm85n136.xml` | `xmlconf/ibm/not-wf/P85/ibm85n136.xml` |
| `ibm-not-wf-P85-ibm85n137.xml` | `xmlconf/ibm/not-wf/P85/ibm85n137.xml` |
| `ibm-not-wf-P85-ibm85n138.xml` | `xmlconf/ibm/not-wf/P85/ibm85n138.xml` |
| `ibm-not-wf-P85-ibm85n139.xml` | `xmlconf/ibm/not-wf/P85/ibm85n139.xml` |
| `ibm-not-wf-P85-ibm85n14.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n14.xml`  |
| `ibm-not-wf-P85-ibm85n140.xml` | `xmlconf/ibm/not-wf/P85/ibm85n140.xml` |
| `ibm-not-wf-P85-ibm85n141.xml` | `xmlconf/ibm/not-wf/P85/ibm85n141.xml` |
| `ibm-not-wf-P85-ibm85n142.xml` | `xmlconf/ibm/not-wf/P85/ibm85n142.xml` |
| `ibm-not-wf-P85-ibm85n143.xml` | `xmlconf/ibm/not-wf/P85/ibm85n143.xml` |
| `ibm-not-wf-P85-ibm85n144.xml` | `xmlconf/ibm/not-wf/P85/ibm85n144.xml` |
| `ibm-not-wf-P85-ibm85n145.xml` | `xmlconf/ibm/not-wf/P85/ibm85n145.xml` |
| `ibm-not-wf-P85-ibm85n146.xml` | `xmlconf/ibm/not-wf/P85/ibm85n146.xml` |
| `ibm-not-wf-P85-ibm85n147.xml` | `xmlconf/ibm/not-wf/P85/ibm85n147.xml` |
| `ibm-not-wf-P85-ibm85n148.xml` | `xmlconf/ibm/not-wf/P85/ibm85n148.xml` |
| `ibm-not-wf-P85-ibm85n149.xml` | `xmlconf/ibm/not-wf/P85/ibm85n149.xml` |
| `ibm-not-wf-P85-ibm85n15.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n15.xml`  |
| `ibm-not-wf-P85-ibm85n150.xml` | `xmlconf/ibm/not-wf/P85/ibm85n150.xml` |
| `ibm-not-wf-P85-ibm85n151.xml` | `xmlconf/ibm/not-wf/P85/ibm85n151.xml` |
| `ibm-not-wf-P85-ibm85n152.xml` | `xmlconf/ibm/not-wf/P85/ibm85n152.xml` |
| `ibm-not-wf-P85-ibm85n153.xml` | `xmlconf/ibm/not-wf/P85/ibm85n153.xml` |
| `ibm-not-wf-P85-ibm85n154.xml` | `xmlconf/ibm/not-wf/P85/ibm85n154.xml` |
| `ibm-not-wf-P85-ibm85n155.xml` | `xmlconf/ibm/not-wf/P85/ibm85n155.xml` |
| `ibm-not-wf-P85-ibm85n156.xml` | `xmlconf/ibm/not-wf/P85/ibm85n156.xml` |
| `ibm-not-wf-P85-ibm85n157.xml` | `xmlconf/ibm/not-wf/P85/ibm85n157.xml` |
| `ibm-not-wf-P85-ibm85n158.xml` | `xmlconf/ibm/not-wf/P85/ibm85n158.xml` |
| `ibm-not-wf-P85-ibm85n159.xml` | `xmlconf/ibm/not-wf/P85/ibm85n159.xml` |
| `ibm-not-wf-P85-ibm85n16.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n16.xml`  |
| `ibm-not-wf-P85-ibm85n160.xml` | `xmlconf/ibm/not-wf/P85/ibm85n160.xml` |
| `ibm-not-wf-P85-ibm85n161.xml` | `xmlconf/ibm/not-wf/P85/ibm85n161.xml` |
| `ibm-not-wf-P85-ibm85n162.xml` | `xmlconf/ibm/not-wf/P85/ibm85n162.xml` |
| `ibm-not-wf-P85-ibm85n163.xml` | `xmlconf/ibm/not-wf/P85/ibm85n163.xml` |
| `ibm-not-wf-P85-ibm85n164.xml` | `xmlconf/ibm/not-wf/P85/ibm85n164.xml` |
| `ibm-not-wf-P85-ibm85n165.xml` | `xmlconf/ibm/not-wf/P85/ibm85n165.xml` |
| `ibm-not-wf-P85-ibm85n166.xml` | `xmlconf/ibm/not-wf/P85/ibm85n166.xml` |
| `ibm-not-wf-P85-ibm85n167.xml` | `xmlconf/ibm/not-wf/P85/ibm85n167.xml` |
| `ibm-not-wf-P85-ibm85n168.xml` | `xmlconf/ibm/not-wf/P85/ibm85n168.xml` |
| `ibm-not-wf-P85-ibm85n169.xml` | `xmlconf/ibm/not-wf/P85/ibm85n169.xml` |
| `ibm-not-wf-P85-ibm85n17.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n17.xml`  |
| `ibm-not-wf-P85-ibm85n170.xml` | `xmlconf/ibm/not-wf/P85/ibm85n170.xml` |
| `ibm-not-wf-P85-ibm85n171.xml` | `xmlconf/ibm/not-wf/P85/ibm85n171.xml` |
| `ibm-not-wf-P85-ibm85n172.xml` | `xmlconf/ibm/not-wf/P85/ibm85n172.xml` |
| `ibm-not-wf-P85-ibm85n173.xml` | `xmlconf/ibm/not-wf/P85/ibm85n173.xml` |
| `ibm-not-wf-P85-ibm85n174.xml` | `xmlconf/ibm/not-wf/P85/ibm85n174.xml` |
| `ibm-not-wf-P85-ibm85n175.xml` | `xmlconf/ibm/not-wf/P85/ibm85n175.xml` |
| `ibm-not-wf-P85-ibm85n176.xml` | `xmlconf/ibm/not-wf/P85/ibm85n176.xml` |
| `ibm-not-wf-P85-ibm85n177.xml` | `xmlconf/ibm/not-wf/P85/ibm85n177.xml` |
| `ibm-not-wf-P85-ibm85n178.xml` | `xmlconf/ibm/not-wf/P85/ibm85n178.xml` |
| `ibm-not-wf-P85-ibm85n179.xml` | `xmlconf/ibm/not-wf/P85/ibm85n179.xml` |
| `ibm-not-wf-P85-ibm85n18.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n18.xml`  |
| `ibm-not-wf-P85-ibm85n180.xml` | `xmlconf/ibm/not-wf/P85/ibm85n180.xml` |
| `ibm-not-wf-P85-ibm85n181.xml` | `xmlconf/ibm/not-wf/P85/ibm85n181.xml` |
| `ibm-not-wf-P85-ibm85n182.xml` | `xmlconf/ibm/not-wf/P85/ibm85n182.xml` |
| `ibm-not-wf-P85-ibm85n183.xml` | `xmlconf/ibm/not-wf/P85/ibm85n183.xml` |
| `ibm-not-wf-P85-ibm85n184.xml` | `xmlconf/ibm/not-wf/P85/ibm85n184.xml` |
| `ibm-not-wf-P85-ibm85n185.xml` | `xmlconf/ibm/not-wf/P85/ibm85n185.xml` |
| `ibm-not-wf-P85-ibm85n186.xml` | `xmlconf/ibm/not-wf/P85/ibm85n186.xml` |
| `ibm-not-wf-P85-ibm85n187.xml` | `xmlconf/ibm/not-wf/P85/ibm85n187.xml` |
| `ibm-not-wf-P85-ibm85n188.xml` | `xmlconf/ibm/not-wf/P85/ibm85n188.xml` |
| `ibm-not-wf-P85-ibm85n189.xml` | `xmlconf/ibm/not-wf/P85/ibm85n189.xml` |
| `ibm-not-wf-P85-ibm85n19.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n19.xml`  |
| `ibm-not-wf-P85-ibm85n190.xml` | `xmlconf/ibm/not-wf/P85/ibm85n190.xml` |
| `ibm-not-wf-P85-ibm85n191.xml` | `xmlconf/ibm/not-wf/P85/ibm85n191.xml` |
| `ibm-not-wf-P85-ibm85n192.xml` | `xmlconf/ibm/not-wf/P85/ibm85n192.xml` |
| `ibm-not-wf-P85-ibm85n193.xml` | `xmlconf/ibm/not-wf/P85/ibm85n193.xml` |
| `ibm-not-wf-P85-ibm85n194.xml` | `xmlconf/ibm/not-wf/P85/ibm85n194.xml` |
| `ibm-not-wf-P85-ibm85n195.xml` | `xmlconf/ibm/not-wf/P85/ibm85n195.xml` |
| `ibm-not-wf-P85-ibm85n196.xml` | `xmlconf/ibm/not-wf/P85/ibm85n196.xml` |
| `ibm-not-wf-P85-ibm85n197.xml` | `xmlconf/ibm/not-wf/P85/ibm85n197.xml` |
| `ibm-not-wf-P85-ibm85n198.xml` | `xmlconf/ibm/not-wf/P85/ibm85n198.xml` |
| `ibm-not-wf-P85-ibm85n20.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n20.xml`  |
| `ibm-not-wf-P85-ibm85n21.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n21.xml`  |
| `ibm-not-wf-P85-ibm85n22.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n22.xml`  |
| `ibm-not-wf-P85-ibm85n23.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n23.xml`  |
| `ibm-not-wf-P85-ibm85n24.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n24.xml`  |
| `ibm-not-wf-P85-ibm85n25.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n25.xml`  |
| `ibm-not-wf-P85-ibm85n26.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n26.xml`  |
| `ibm-not-wf-P85-ibm85n27.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n27.xml`  |
| `ibm-not-wf-P85-ibm85n28.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n28.xml`  |
| `ibm-not-wf-P85-ibm85n29.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n29.xml`  |
| `ibm-not-wf-P85-ibm85n30.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n30.xml`  |
| `ibm-not-wf-P85-ibm85n31.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n31.xml`  |
| `ibm-not-wf-P85-ibm85n32.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n32.xml`  |
| `ibm-not-wf-P85-ibm85n33.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n33.xml`  |
| `ibm-not-wf-P85-ibm85n34.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n34.xml`  |
| `ibm-not-wf-P85-ibm85n35.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n35.xml`  |
| `ibm-not-wf-P85-ibm85n36.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n36.xml`  |
| `ibm-not-wf-P85-ibm85n37.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n37.xml`  |
| `ibm-not-wf-P85-ibm85n38.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n38.xml`  |
| `ibm-not-wf-P85-ibm85n39.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n39.xml`  |
| `ibm-not-wf-P85-ibm85n40.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n40.xml`  |
| `ibm-not-wf-P85-ibm85n41.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n41.xml`  |
| `ibm-not-wf-P85-ibm85n42.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n42.xml`  |
| `ibm-not-wf-P85-ibm85n43.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n43.xml`  |
| `ibm-not-wf-P85-ibm85n44.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n44.xml`  |
| `ibm-not-wf-P85-ibm85n45.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n45.xml`  |
| `ibm-not-wf-P85-ibm85n46.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n46.xml`  |
| `ibm-not-wf-P85-ibm85n47.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n47.xml`  |
| `ibm-not-wf-P85-ibm85n48.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n48.xml`  |
| `ibm-not-wf-P85-ibm85n49.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n49.xml`  |
| `ibm-not-wf-P85-ibm85n50.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n50.xml`  |
| `ibm-not-wf-P85-ibm85n51.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n51.xml`  |
| `ibm-not-wf-P85-ibm85n52.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n52.xml`  |
| `ibm-not-wf-P85-ibm85n53.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n53.xml`  |
| `ibm-not-wf-P85-ibm85n54.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n54.xml`  |
| `ibm-not-wf-P85-ibm85n55.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n55.xml`  |
| `ibm-not-wf-P85-ibm85n56.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n56.xml`  |
| `ibm-not-wf-P85-ibm85n57.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n57.xml`  |
| `ibm-not-wf-P85-ibm85n58.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n58.xml`  |
| `ibm-not-wf-P85-ibm85n59.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n59.xml`  |
| `ibm-not-wf-P85-ibm85n60.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n60.xml`  |
| `ibm-not-wf-P85-ibm85n61.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n61.xml`  |
| `ibm-not-wf-P85-ibm85n62.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n62.xml`  |
| `ibm-not-wf-P85-ibm85n63.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n63.xml`  |
| `ibm-not-wf-P85-ibm85n64.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n64.xml`  |
| `ibm-not-wf-P85-ibm85n65.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n65.xml`  |
| `ibm-not-wf-P85-ibm85n66.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n66.xml`  |
| `ibm-not-wf-P85-ibm85n67.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n67.xml`  |
| `ibm-not-wf-P85-ibm85n68.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n68.xml`  |
| `ibm-not-wf-P85-ibm85n69.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n69.xml`  |
| `ibm-not-wf-P85-ibm85n70.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n70.xml`  |
| `ibm-not-wf-P85-ibm85n71.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n71.xml`  |
| `ibm-not-wf-P85-ibm85n72.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n72.xml`  |
| `ibm-not-wf-P85-ibm85n73.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n73.xml`  |
| `ibm-not-wf-P85-ibm85n74.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n74.xml`  |
| `ibm-not-wf-P85-ibm85n75.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n75.xml`  |
| `ibm-not-wf-P85-ibm85n76.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n76.xml`  |
| `ibm-not-wf-P85-ibm85n77.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n77.xml`  |
| `ibm-not-wf-P85-ibm85n78.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n78.xml`  |
| `ibm-not-wf-P85-ibm85n79.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n79.xml`  |
| `ibm-not-wf-P85-ibm85n80.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n80.xml`  |
| `ibm-not-wf-P85-ibm85n81.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n81.xml`  |
| `ibm-not-wf-P85-ibm85n82.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n82.xml`  |
| `ibm-not-wf-P85-ibm85n83.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n83.xml`  |
| `ibm-not-wf-P85-ibm85n84.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n84.xml`  |
| `ibm-not-wf-P85-ibm85n85.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n85.xml`  |
| `ibm-not-wf-P85-ibm85n86.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n86.xml`  |
| `ibm-not-wf-P85-ibm85n87.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n87.xml`  |
| `ibm-not-wf-P85-ibm85n88.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n88.xml`  |
| `ibm-not-wf-P85-ibm85n89.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n89.xml`  |
| `ibm-not-wf-P85-ibm85n90.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n90.xml`  |
| `ibm-not-wf-P85-ibm85n91.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n91.xml`  |
| `ibm-not-wf-P85-ibm85n92.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n92.xml`  |
| `ibm-not-wf-P85-ibm85n93.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n93.xml`  |
| `ibm-not-wf-P85-ibm85n94.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n94.xml`  |
| `ibm-not-wf-P85-ibm85n95.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n95.xml`  |
| `ibm-not-wf-P85-ibm85n96.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n96.xml`  |
| `ibm-not-wf-P85-ibm85n97.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n97.xml`  |
| `ibm-not-wf-P85-ibm85n98.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n98.xml`  |
| `ibm-not-wf-P85-ibm85n99.xml`  | `xmlconf/ibm/not-wf/P85/ibm85n99.xml`  |

</details>

<details>
<summary>Appendix B, production 86, Ideographic: 4 tests</summary>

| Test                          | File                                  |
| ----------------------------- | ------------------------------------- |
| `ibm-not-wf-P86-ibm86n01.xml` | `xmlconf/ibm/not-wf/P86/ibm86n01.xml` |
| `ibm-not-wf-P86-ibm86n02.xml` | `xmlconf/ibm/not-wf/P86/ibm86n02.xml` |
| `ibm-not-wf-P86-ibm86n03.xml` | `xmlconf/ibm/not-wf/P86/ibm86n03.xml` |
| `ibm-not-wf-P86-ibm86n04.xml` | `xmlconf/ibm/not-wf/P86/ibm86n04.xml` |

</details>

<details>
<summary>Appendix B, production 87, CombiningChar: 84 tests</summary>

| Test                          | File                                  |
| ----------------------------- | ------------------------------------- |
| `ibm-not-wf-P87-ibm87n01.xml` | `xmlconf/ibm/not-wf/P87/ibm87n01.xml` |
| `ibm-not-wf-P87-ibm87n02.xml` | `xmlconf/ibm/not-wf/P87/ibm87n02.xml` |
| `ibm-not-wf-P87-ibm87n03.xml` | `xmlconf/ibm/not-wf/P87/ibm87n03.xml` |
| `ibm-not-wf-P87-ibm87n04.xml` | `xmlconf/ibm/not-wf/P87/ibm87n04.xml` |
| `ibm-not-wf-P87-ibm87n05.xml` | `xmlconf/ibm/not-wf/P87/ibm87n05.xml` |
| `ibm-not-wf-P87-ibm87n06.xml` | `xmlconf/ibm/not-wf/P87/ibm87n06.xml` |
| `ibm-not-wf-P87-ibm87n07.xml` | `xmlconf/ibm/not-wf/P87/ibm87n07.xml` |
| `ibm-not-wf-P87-ibm87n08.xml` | `xmlconf/ibm/not-wf/P87/ibm87n08.xml` |
| `ibm-not-wf-P87-ibm87n09.xml` | `xmlconf/ibm/not-wf/P87/ibm87n09.xml` |
| `ibm-not-wf-P87-ibm87n10.xml` | `xmlconf/ibm/not-wf/P87/ibm87n10.xml` |
| `ibm-not-wf-P87-ibm87n11.xml` | `xmlconf/ibm/not-wf/P87/ibm87n11.xml` |
| `ibm-not-wf-P87-ibm87n12.xml` | `xmlconf/ibm/not-wf/P87/ibm87n12.xml` |
| `ibm-not-wf-P87-ibm87n13.xml` | `xmlconf/ibm/not-wf/P87/ibm87n13.xml` |
| `ibm-not-wf-P87-ibm87n14.xml` | `xmlconf/ibm/not-wf/P87/ibm87n14.xml` |
| `ibm-not-wf-P87-ibm87n15.xml` | `xmlconf/ibm/not-wf/P87/ibm87n15.xml` |
| `ibm-not-wf-P87-ibm87n16.xml` | `xmlconf/ibm/not-wf/P87/ibm87n16.xml` |
| `ibm-not-wf-P87-ibm87n17.xml` | `xmlconf/ibm/not-wf/P87/ibm87n17.xml` |
| `ibm-not-wf-P87-ibm87n18.xml` | `xmlconf/ibm/not-wf/P87/ibm87n18.xml` |
| `ibm-not-wf-P87-ibm87n19.xml` | `xmlconf/ibm/not-wf/P87/ibm87n19.xml` |
| `ibm-not-wf-P87-ibm87n20.xml` | `xmlconf/ibm/not-wf/P87/ibm87n20.xml` |
| `ibm-not-wf-P87-ibm87n21.xml` | `xmlconf/ibm/not-wf/P87/ibm87n21.xml` |
| `ibm-not-wf-P87-ibm87n22.xml` | `xmlconf/ibm/not-wf/P87/ibm87n22.xml` |
| `ibm-not-wf-P87-ibm87n23.xml` | `xmlconf/ibm/not-wf/P87/ibm87n23.xml` |
| `ibm-not-wf-P87-ibm87n24.xml` | `xmlconf/ibm/not-wf/P87/ibm87n24.xml` |
| `ibm-not-wf-P87-ibm87n25.xml` | `xmlconf/ibm/not-wf/P87/ibm87n25.xml` |
| `ibm-not-wf-P87-ibm87n26.xml` | `xmlconf/ibm/not-wf/P87/ibm87n26.xml` |
| `ibm-not-wf-P87-ibm87n27.xml` | `xmlconf/ibm/not-wf/P87/ibm87n27.xml` |
| `ibm-not-wf-P87-ibm87n28.xml` | `xmlconf/ibm/not-wf/P87/ibm87n28.xml` |
| `ibm-not-wf-P87-ibm87n29.xml` | `xmlconf/ibm/not-wf/P87/ibm87n29.xml` |
| `ibm-not-wf-P87-ibm87n30.xml` | `xmlconf/ibm/not-wf/P87/ibm87n30.xml` |
| `ibm-not-wf-P87-ibm87n31.xml` | `xmlconf/ibm/not-wf/P87/ibm87n31.xml` |
| `ibm-not-wf-P87-ibm87n32.xml` | `xmlconf/ibm/not-wf/P87/ibm87n32.xml` |
| `ibm-not-wf-P87-ibm87n33.xml` | `xmlconf/ibm/not-wf/P87/ibm87n33.xml` |
| `ibm-not-wf-P87-ibm87n34.xml` | `xmlconf/ibm/not-wf/P87/ibm87n34.xml` |
| `ibm-not-wf-P87-ibm87n35.xml` | `xmlconf/ibm/not-wf/P87/ibm87n35.xml` |
| `ibm-not-wf-P87-ibm87n36.xml` | `xmlconf/ibm/not-wf/P87/ibm87n36.xml` |
| `ibm-not-wf-P87-ibm87n37.xml` | `xmlconf/ibm/not-wf/P87/ibm87n37.xml` |
| `ibm-not-wf-P87-ibm87n38.xml` | `xmlconf/ibm/not-wf/P87/ibm87n38.xml` |
| `ibm-not-wf-P87-ibm87n39.xml` | `xmlconf/ibm/not-wf/P87/ibm87n39.xml` |
| `ibm-not-wf-P87-ibm87n40.xml` | `xmlconf/ibm/not-wf/P87/ibm87n40.xml` |
| `ibm-not-wf-P87-ibm87n41.xml` | `xmlconf/ibm/not-wf/P87/ibm87n41.xml` |
| `ibm-not-wf-P87-ibm87n42.xml` | `xmlconf/ibm/not-wf/P87/ibm87n42.xml` |
| `ibm-not-wf-P87-ibm87n43.xml` | `xmlconf/ibm/not-wf/P87/ibm87n43.xml` |
| `ibm-not-wf-P87-ibm87n44.xml` | `xmlconf/ibm/not-wf/P87/ibm87n44.xml` |
| `ibm-not-wf-P87-ibm87n45.xml` | `xmlconf/ibm/not-wf/P87/ibm87n45.xml` |
| `ibm-not-wf-P87-ibm87n46.xml` | `xmlconf/ibm/not-wf/P87/ibm87n46.xml` |
| `ibm-not-wf-P87-ibm87n47.xml` | `xmlconf/ibm/not-wf/P87/ibm87n47.xml` |
| `ibm-not-wf-P87-ibm87n48.xml` | `xmlconf/ibm/not-wf/P87/ibm87n48.xml` |
| `ibm-not-wf-P87-ibm87n49.xml` | `xmlconf/ibm/not-wf/P87/ibm87n49.xml` |
| `ibm-not-wf-P87-ibm87n50.xml` | `xmlconf/ibm/not-wf/P87/ibm87n50.xml` |
| `ibm-not-wf-P87-ibm87n51.xml` | `xmlconf/ibm/not-wf/P87/ibm87n51.xml` |
| `ibm-not-wf-P87-ibm87n52.xml` | `xmlconf/ibm/not-wf/P87/ibm87n52.xml` |
| `ibm-not-wf-P87-ibm87n53.xml` | `xmlconf/ibm/not-wf/P87/ibm87n53.xml` |
| `ibm-not-wf-P87-ibm87n54.xml` | `xmlconf/ibm/not-wf/P87/ibm87n54.xml` |
| `ibm-not-wf-P87-ibm87n55.xml` | `xmlconf/ibm/not-wf/P87/ibm87n55.xml` |
| `ibm-not-wf-P87-ibm87n56.xml` | `xmlconf/ibm/not-wf/P87/ibm87n56.xml` |
| `ibm-not-wf-P87-ibm87n57.xml` | `xmlconf/ibm/not-wf/P87/ibm87n57.xml` |
| `ibm-not-wf-P87-ibm87n58.xml` | `xmlconf/ibm/not-wf/P87/ibm87n58.xml` |
| `ibm-not-wf-P87-ibm87n59.xml` | `xmlconf/ibm/not-wf/P87/ibm87n59.xml` |
| `ibm-not-wf-P87-ibm87n60.xml` | `xmlconf/ibm/not-wf/P87/ibm87n60.xml` |
| `ibm-not-wf-P87-ibm87n61.xml` | `xmlconf/ibm/not-wf/P87/ibm87n61.xml` |
| `ibm-not-wf-P87-ibm87n62.xml` | `xmlconf/ibm/not-wf/P87/ibm87n62.xml` |
| `ibm-not-wf-P87-ibm87n63.xml` | `xmlconf/ibm/not-wf/P87/ibm87n63.xml` |
| `ibm-not-wf-P87-ibm87n64.xml` | `xmlconf/ibm/not-wf/P87/ibm87n64.xml` |
| `ibm-not-wf-P87-ibm87n66.xml` | `xmlconf/ibm/not-wf/P87/ibm87n66.xml` |
| `ibm-not-wf-P87-ibm87n67.xml` | `xmlconf/ibm/not-wf/P87/ibm87n67.xml` |
| `ibm-not-wf-P87-ibm87n68.xml` | `xmlconf/ibm/not-wf/P87/ibm87n68.xml` |
| `ibm-not-wf-P87-ibm87n69.xml` | `xmlconf/ibm/not-wf/P87/ibm87n69.xml` |
| `ibm-not-wf-P87-ibm87n70.xml` | `xmlconf/ibm/not-wf/P87/ibm87n70.xml` |
| `ibm-not-wf-P87-ibm87n71.xml` | `xmlconf/ibm/not-wf/P87/ibm87n71.xml` |
| `ibm-not-wf-P87-ibm87n72.xml` | `xmlconf/ibm/not-wf/P87/ibm87n72.xml` |
| `ibm-not-wf-P87-ibm87n73.xml` | `xmlconf/ibm/not-wf/P87/ibm87n73.xml` |
| `ibm-not-wf-P87-ibm87n74.xml` | `xmlconf/ibm/not-wf/P87/ibm87n74.xml` |
| `ibm-not-wf-P87-ibm87n75.xml` | `xmlconf/ibm/not-wf/P87/ibm87n75.xml` |
| `ibm-not-wf-P87-ibm87n76.xml` | `xmlconf/ibm/not-wf/P87/ibm87n76.xml` |
| `ibm-not-wf-P87-ibm87n77.xml` | `xmlconf/ibm/not-wf/P87/ibm87n77.xml` |
| `ibm-not-wf-P87-ibm87n78.xml` | `xmlconf/ibm/not-wf/P87/ibm87n78.xml` |
| `ibm-not-wf-P87-ibm87n79.xml` | `xmlconf/ibm/not-wf/P87/ibm87n79.xml` |
| `ibm-not-wf-P87-ibm87n80.xml` | `xmlconf/ibm/not-wf/P87/ibm87n80.xml` |
| `ibm-not-wf-P87-ibm87n81.xml` | `xmlconf/ibm/not-wf/P87/ibm87n81.xml` |
| `ibm-not-wf-P87-ibm87n82.xml` | `xmlconf/ibm/not-wf/P87/ibm87n82.xml` |
| `ibm-not-wf-P87-ibm87n83.xml` | `xmlconf/ibm/not-wf/P87/ibm87n83.xml` |
| `ibm-not-wf-P87-ibm87n84.xml` | `xmlconf/ibm/not-wf/P87/ibm87n84.xml` |
| `ibm-not-wf-P87-ibm87n85.xml` | `xmlconf/ibm/not-wf/P87/ibm87n85.xml` |

</details>

<details>
<summary>Appendix B, production 88, Digit: 13 tests</summary>

| Test                          | File                                  |
| ----------------------------- | ------------------------------------- |
| `ibm-not-wf-P88-ibm88n03.xml` | `xmlconf/ibm/not-wf/P88/ibm88n03.xml` |
| `ibm-not-wf-P88-ibm88n04.xml` | `xmlconf/ibm/not-wf/P88/ibm88n04.xml` |
| `ibm-not-wf-P88-ibm88n05.xml` | `xmlconf/ibm/not-wf/P88/ibm88n05.xml` |
| `ibm-not-wf-P88-ibm88n06.xml` | `xmlconf/ibm/not-wf/P88/ibm88n06.xml` |
| `ibm-not-wf-P88-ibm88n08.xml` | `xmlconf/ibm/not-wf/P88/ibm88n08.xml` |
| `ibm-not-wf-P88-ibm88n09.xml` | `xmlconf/ibm/not-wf/P88/ibm88n09.xml` |
| `ibm-not-wf-P88-ibm88n10.xml` | `xmlconf/ibm/not-wf/P88/ibm88n10.xml` |
| `ibm-not-wf-P88-ibm88n11.xml` | `xmlconf/ibm/not-wf/P88/ibm88n11.xml` |
| `ibm-not-wf-P88-ibm88n12.xml` | `xmlconf/ibm/not-wf/P88/ibm88n12.xml` |
| `ibm-not-wf-P88-ibm88n13.xml` | `xmlconf/ibm/not-wf/P88/ibm88n13.xml` |
| `ibm-not-wf-P88-ibm88n14.xml` | `xmlconf/ibm/not-wf/P88/ibm88n14.xml` |
| `ibm-not-wf-P88-ibm88n15.xml` | `xmlconf/ibm/not-wf/P88/ibm88n15.xml` |
| `ibm-not-wf-P88-ibm88n16.xml` | `xmlconf/ibm/not-wf/P88/ibm88n16.xml` |

</details>

<details>
<summary>Appendix B, production 89, Extender: 10 tests</summary>

| Test                          | File                                  |
| ----------------------------- | ------------------------------------- |
| `ibm-not-wf-P89-ibm89n03.xml` | `xmlconf/ibm/not-wf/P89/ibm89n03.xml` |
| `ibm-not-wf-P89-ibm89n04.xml` | `xmlconf/ibm/not-wf/P89/ibm89n04.xml` |
| `ibm-not-wf-P89-ibm89n05.xml` | `xmlconf/ibm/not-wf/P89/ibm89n05.xml` |
| `ibm-not-wf-P89-ibm89n06.xml` | `xmlconf/ibm/not-wf/P89/ibm89n06.xml` |
| `ibm-not-wf-P89-ibm89n07.xml` | `xmlconf/ibm/not-wf/P89/ibm89n07.xml` |
| `ibm-not-wf-P89-ibm89n08.xml` | `xmlconf/ibm/not-wf/P89/ibm89n08.xml` |
| `ibm-not-wf-P89-ibm89n09.xml` | `xmlconf/ibm/not-wf/P89/ibm89n09.xml` |
| `ibm-not-wf-P89-ibm89n10.xml` | `xmlconf/ibm/not-wf/P89/ibm89n10.xml` |
| `ibm-not-wf-P89-ibm89n11.xml` | `xmlconf/ibm/not-wf/P89/ibm89n11.xml` |
| `ibm-not-wf-P89-ibm89n12.xml` | `xmlconf/ibm/not-wf/P89/ibm89n12.xml` |

</details>

<details>
<summary>Names in section 2.3: 5 tests</summary>

| Test            | File                                |
| --------------- | ----------------------------------- |
| `not-wf-sa-140` | `xmlconf/xmltest/not-wf/sa/140.xml` |
| `not-wf-sa-141` | `xmlconf/xmltest/not-wf/sa/141.xml` |
| `rmt-014`       | `xmlconf/eduni/xml-1.1/014.xml`     |
| `rmt-016`       | `xmlconf/eduni/xml-1.1/016.xml`     |
| `rmt-019`       | `xmlconf/eduni/xml-1.1/019.xml`     |

</details>

<details>
<summary>Version numbers: 1 test</summary>

| Test        | File                              |
| ----------- | --------------------------------- |
| `x-rmt-008` | `xmlconf/eduni/errata-4e/008.xml` |

</details>

### DOM suite: 70 tests that need XML Schema

These tests ask for a document validated against an XML Schema, and then for the types the schema gives elements and
attributes. exemplar validates against DTDs only, so the test builder refuses the request, and the test counts as
unsupported.

```js
setImplementationAttribute('schemaValidating', true); // exemplar has no XML Schema validator
// …
typeName = doc.getElementsByTagName('acronym').item(2).getAttributeNode('id').schemaTypeInfo.typeName;
assertEquals('typeinfogettypename03_1', 'ID', typeName);
// ID is the type files/hc_staff.xsd gives the attribute
```

Each of these pages calls `setImplementationAttribute("schemaValidating", true)`. They will run once exemplar validates
against XML Schema. Another 17 such tests are [disputed](#disputed-tests).

<details>
<summary>70 tests</summary>

| Test                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- |
| [`attrgetschematypeinfo03`](https://www.w3.org/2004/04/ecmascript/level3/core/attrgetschematypeinfo03.html)         |
| [`attrgetschematypeinfo04`](https://www.w3.org/2004/04/ecmascript/level3/core/attrgetschematypeinfo04.html)         |
| [`attrgetschematypeinfo05`](https://www.w3.org/2004/04/ecmascript/level3/core/attrgetschematypeinfo05.html)         |
| [`attrgetschematypeinfo07`](https://www.w3.org/2004/04/ecmascript/level3/core/attrgetschematypeinfo07.html)         |
| [`attrgetschematypeinfo08`](https://www.w3.org/2004/04/ecmascript/level3/core/attrgetschematypeinfo08.html)         |
| [`documentnormalizedocument12`](https://www.w3.org/2004/04/ecmascript/level3/core/documentnormalizedocument12.html) |
| [`elementgetschematypeinfo04`](https://www.w3.org/2004/04/ecmascript/level3/core/elementgetschematypeinfo04.html)   |
| [`elementgetschematypeinfo05`](https://www.w3.org/2004/04/ecmascript/level3/core/elementgetschematypeinfo05.html)   |
| [`elementgetschematypeinfo06`](https://www.w3.org/2004/04/ecmascript/level3/core/elementgetschematypeinfo06.html)   |
| [`typeinfogettypename03`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfogettypename03.html)             |
| [`typeinfogettypenamespace01`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfogettypenamespace01.html)   |
| [`typeinfogettypenamespace03`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfogettypenamespace03.html)   |
| [`typeinfogettypenamespace04`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfogettypenamespace04.html)   |
| [`typeinfoisderivedfrom02`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom02.html)         |
| [`typeinfoisderivedfrom03`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom03.html)         |
| [`typeinfoisderivedfrom04`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom04.html)         |
| [`typeinfoisderivedfrom05`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom05.html)         |
| [`typeinfoisderivedfrom06`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom06.html)         |
| [`typeinfoisderivedfrom07`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom07.html)         |
| [`typeinfoisderivedfrom08`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom08.html)         |
| [`typeinfoisderivedfrom09`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom09.html)         |
| [`typeinfoisderivedfrom10`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom10.html)         |
| [`typeinfoisderivedfrom11`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom11.html)         |
| [`typeinfoisderivedfrom12`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom12.html)         |
| [`typeinfoisderivedfrom13`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom13.html)         |
| [`typeinfoisderivedfrom14`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom14.html)         |
| [`typeinfoisderivedfrom20`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom20.html)         |
| [`typeinfoisderivedfrom22`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom22.html)         |
| [`typeinfoisderivedfrom23`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom23.html)         |
| [`typeinfoisderivedfrom24`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom24.html)         |
| [`typeinfoisderivedfrom25`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom25.html)         |
| [`typeinfoisderivedfrom26`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom26.html)         |
| [`typeinfoisderivedfrom27`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom27.html)         |
| [`typeinfoisderivedfrom28`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom28.html)         |
| [`typeinfoisderivedfrom29`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom29.html)         |
| [`typeinfoisderivedfrom30`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom30.html)         |
| [`typeinfoisderivedfrom31`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom31.html)         |
| [`typeinfoisderivedfrom32`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom32.html)         |
| [`typeinfoisderivedfrom33`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom33.html)         |
| [`typeinfoisderivedfrom34`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom34.html)         |
| [`typeinfoisderivedfrom35`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom35.html)         |
| [`typeinfoisderivedfrom36`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom36.html)         |
| [`typeinfoisderivedfrom37`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom37.html)         |
| [`typeinfoisderivedfrom38`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom38.html)         |
| [`typeinfoisderivedfrom39`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom39.html)         |
| [`typeinfoisderivedfrom42`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom42.html)         |
| [`typeinfoisderivedfrom43`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom43.html)         |
| [`typeinfoisderivedfrom44`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom44.html)         |
| [`typeinfoisderivedfrom45`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom45.html)         |
| [`typeinfoisderivedfrom46`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom46.html)         |
| [`typeinfoisderivedfrom47`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom47.html)         |
| [`typeinfoisderivedfrom48`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom48.html)         |
| [`typeinfoisderivedfrom49`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom49.html)         |
| [`typeinfoisderivedfrom50`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom50.html)         |
| [`typeinfoisderivedfrom51`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom51.html)         |
| [`typeinfoisderivedfrom52`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom52.html)         |
| [`typeinfoisderivedfrom53`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom53.html)         |
| [`typeinfoisderivedfrom54`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom54.html)         |
| [`typeinfoisderivedfrom55`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom55.html)         |
| [`typeinfoisderivedfrom56`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom56.html)         |
| [`typeinfoisderivedfrom57`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom57.html)         |
| [`typeinfoisderivedfrom60`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom60.html)         |
| [`typeinfoisderivedfrom61`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom61.html)         |
| [`typeinfoisderivedfrom62`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom62.html)         |
| [`typeinfoisderivedfrom64`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom64.html)         |
| [`typeinfoisderivedfrom65`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom65.html)         |
| [`typeinfoisderivedfrom69`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom69.html)         |
| [`typeinfoisderivedfrom70`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom70.html)         |
| [`typeinfoisderivedfrom71`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom71.html)         |
| [`typeinfoisderivedfrom72`](https://www.w3.org/2004/04/ecmascript/level3/core/typeinfoisderivedfrom72.html)         |

</details>

### XInclude suite: 21 tests

**15 use the `xpointer()` scheme**, which selects parts of a document with XPath expressions. exemplar supports the
`element()` scheme and shorthand pointers, and `xpointer()` waits for XPath.

```xml
<xinclude:include href="../ents/books.xml" xpointer="xpointer(//chapter)"/>
```

| Test                     | File                                                           |
| ------------------------ | -------------------------------------------------------------- |
| `imaq-include-xml-03`    | `XIncl20060927/Imaq/test/XInclude/docs/nodes.xml`              |
| `FourThought-include-04` | `XIncl20060927/FourThought/test/XInclude/docs/ft-include4.xml` |
| `FourThought-include-05` | `XIncl20060927/FourThought/test/XInclude/docs/ft-include5.xml` |
| `FourThought-include-06` | `XIncl20060927/FourThought/test/XInclude/docs/ft-include6.xml` |
| `FourThought-include-07` | `XIncl20060927/FourThought/test/XInclude/docs/ft-include7.xml` |
| `Nist-include-18`        | `XIncl20060927/Nist/test/docs/nist-include-18.xml`             |
| `Nist-include-19`        | `XIncl20060927/Nist/test/docs/nist-include-19.xml`             |
| `Nist-include-20`        | `XIncl20060927/Nist/test/docs/nist-include-20.xml`             |
| `Nist-include-23`        | `XIncl20060927/Nist/test/docs/nist-include-23.xml`             |
| `Nist-include-24`        | `XIncl20060927/Nist/test/docs/nist-include-24.xml`             |
| `Nist-include-25`        | `XIncl20060927/Nist/test/docs/nist-include-25.xml`             |
| `Nist-include-51`        | `XIncl20060927/Nist/test/docs/nist-include-51.xml`             |
| `Nist-include-52`        | `XIncl20060927/Nist/test/docs/nist-include-52.xml`             |
| `Nist-include-53`        | `XIncl20060927/Nist/test/docs/nist-include-53.xml`             |
| `Nist-include-54`        | `XIncl20060927/Nist/test/docs/nist-include-54.xml`             |

**2 expect an entity reference to stay unexpanded** in the result. The suite's expected output keeps `&e;` as a
reference, but exemplar's results are compared in a canonical form, and every canonical form expands references, so the
two cannot be compared. `Nist-include-48` also uses `xpointer()`.

```xml
<!-- the expected result of Nist-include-49 -->
<doc xml:base="../ents/extref.xml">&e;</doc>
```

| Test              | File                                               |
| ----------------- | -------------------------------------------------- |
| `Nist-include-48` | `XIncl20060927/Nist/test/docs/nist-include-48.xml` |
| `Nist-include-49` | `XIncl20060927/Nist/test/docs/nist-include-49.xml` |

**4 ask a live web server for a language or media type**, through `accept` and `accept-language`. The runner reads only
the suite's own files, so it cannot reproduce what the server answers.

```xml
<xi:include href="http://www.cafeconleche.org/tests/data.txt" parse="text" accept-language="fr"/>
```

| Test        | File                                            |
| ----------- | ----------------------------------------------- |
| `harold-87` | `XIncl20060927/Harold/test/acceptfrench.xml`    |
| `harold-88` | `XIncl20060927/Harold/test/acceptenglish.xml`   |
| `harold-89` | `XIncl20060927/Harold/test/acceptplaintext.xml` |
| `harold-90` | `XIncl20060927/Harold/test/accepthtml.xml`      |

### `xml:id` suite: 2 tests that need XML Schema

These declare `xml:id` in an XML Schema and expect the schema's type to be checked. The suite's notes say they need a
schema-aware processor.

| Test         | File                         |
| ------------ | ---------------------------- |
| `declar_002` | `tests/004_schema.xml`       |
| `baddcl_002` | `tests/006_errschemabad.xml` |

### Canonical XML: the examples and cases that need XPath

The Canonical XML examples run as unit tests, from the recommendations' own text, and the cases below wait for XPath,
because each one canonicalizes a part of a document that an XPath expression selects:

- example 3.7, Document Subsets, of Canonical XML 1.0 (`https://www.w3.org/TR/2001/REC-xml-c14n-20010315`) and of
  Canonical XML 1.1 (`https://www.w3.org/TR/xml-c14n11/`), and 1.1's example 3.8, Document Subsets and XML Attributes;
- the examples of Exclusive XML Canonicalization (`https://www.w3.org/TR/xml-exc-c14n/`);
- the 21 Canonical XML 1.1 cases in section 3.2 of `https://www.w3.org/TR/xmldsig2ed-tests/`: `c14n11/xmllang-1` to
  `-4`, `c14n11/xmlspace-1` to `-4`, `c14n11/xmlid-1` and `-2`, `c14n11/xmlbase-prop-1` to `-7`,
  `c14n11/xmlbase-c14n11spec-102`, `c14n11/xmlbase-c14n11spec2-102`, `c14n11/xmlbase-c14n11spec3-103` and
  `c14n11/xmlbase-annexa`.

They count in no report, since no suite runs them.

## Catalog corrections

### XML suite: 2 tests whose index names the wrong section

Under `validating`, an invalid test must report a validity error from a section or production its index entry's
`SECTIONS` names. In these two, the index names a part of the spec the document does not break, so the runner checks
each against the section of the constraint it does break, which is the one exemplar reports. `CATALOG_CORRECTIONS` in
[`src/xmlts/catalog.ts`](src/xmlts/catalog.ts) holds these corrections and those below.

```xml
<!-- ibm41i02.xml: attr3 is fixed, so its only allowed value is "fixed" -->
<!ATTLIST b attr3 CDATA #FIXED "fixed">
<b attr1="value1" attr2="abc" attr3="shoudbefixed">attr3 value not fixed</b>
```

| Test                           | File                                   | Index entry                                  | Index names                          | Corrected to, the constraint the document breaks                                                                 |
| ------------------------------ | -------------------------------------- | -------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `ibm-invalid-P41-ibm41i02.xml` | `xmlconf/ibm/invalid/P41/ibm41i02.xml` | `xmlconf/ibm/ibm_oasis_invalid.xml`, line 75 | 3.1, Attribute Value Type            | Fixed Attribute Default (3.3.2): `attr3` is `#FIXED "fixed"` but given another value, which is still valid CDATA |
| `o-p75pass1`                   | `xmlconf/oasis/p75pass1.xml`           | `xmlconf/oasis/oasis.xml`, line 460          | 4.2.2 and [75], external identifiers | Element Valid (3): the DTD declares no element, so `<doc/>` is undeclared                                        |

### XML suite: 3 tests whose index names no external entity

Each of these documents is broken on purpose, but the broken part is in a second file the document points to. The
suite's index says the test needs no other file (`ENTITIES="none"`), so under `standalone`, where a parser opens no
other file, the runner would still require a rejection. The suite's own `testcases.dtd` says "errors (even
well-formedness errors) can't be seen without reading external parameter or general entities". The runner takes
`ENTITIES` as the last column gives it, so that accepting passes too under `standalone`. Under `external` and
`validating` the parser must still reject all three.

```xml
<!-- ibm77n14.xml: nothing wrong in this file -->
<?xml version='1.1'?>
<!DOCTYPE root SYSTEM "ibm77n14.dtd">
<root>
</root>
```

```xml
<!-- ibm77n14.dtd: the error, an element name that starts with a digit -->
<!ELEMENT 0node EMPTY>
```

| Test                              | Files                                                         | Index entry                                    | Where the fault is                                                            | `ENTITIES` corrected to |
| --------------------------------- | ------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------- |
| `ibm-1-1-not-wf-P77-ibm77n13.xml` | `xmlconf/ibm/xml-1.1/not-wf/P77/ibm77n13.xml`, `.dtd`, `.ent` | `xmlconf/ibm/xml-1.1/ibm_not-wf.xml`, line 645 | `ibm77n13.ent` is XML 1.1, which an XML 1.0 document may not include          | `both`                  |
| `ibm-1-1-not-wf-P77-ibm77n14.xml` | `xmlconf/ibm/xml-1.1/not-wf/P77/ibm77n14.xml`, `.dtd`         | `xmlconf/ibm/xml-1.1/ibm_not-wf.xml`, line 650 | `ibm77n14.dtd` declares an element named `0node`                              | `parameter`             |
| `ibm-1-1-not-wf-P77-ibm77n15.xml` | `xmlconf/ibm/xml-1.1/not-wf/P77/ibm77n15.xml`, `.dtd`, `.ent` | `xmlconf/ibm/xml-1.1/ibm_not-wf.xml`, line 656 | `ibm77n15.ent` holds the character U+007F, which XML 1.1 does not allow there | `both`                  |

### XSLT: 3 tests that compare a prefix the processor invents

The result of each has a namespace prefix that the stylesheet does not choose, so the processor makes one up, and XSLT
3.0 §5.7.3 calls the namespace nodes added this way "implementation-dependent". The suite's `assert-xml` has a setting
for this, `ignore-prefixes="true"`, which these three leave out. The runner sets it for them, by `INVENTED_PREFIX_TESTS`
in [`src/xslt30/assertions.ts`](src/xslt30/assertions.ts), and still compares namespaces and the rest of the result.

```xml
<p_0:item xmlns:p="http://q.uri/" xmlns:p_0="http://p.uri/"/>  <!-- namespace-2614: any prefix but p is right -->
```

| Test                   | File                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `attribute-0004`       | `insn/attribute/_attribute-test-set.xml`, line 130             |
| `namespace-2614`       | `type/namespace/_namespace-test-set.xml`, line 1535            |
| `namespace-alias-1903` | `decl/namespace-alias/_namespace-alias-test-set.xml`, line 234 |
