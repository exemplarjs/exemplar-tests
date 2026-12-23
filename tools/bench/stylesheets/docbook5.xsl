<?xml version="1.0" encoding="UTF-8"?>
<!--
  DocBook 5 to HTML, for the OpenStack manuals and the FreeBSD documentation.

  Sections, and the figures, tables, examples and procedures that have titles, are numbered by
  accumulators, so that a cross-reference can read the number of its target wherever that is.
-->
<xsl:stylesheet version="3.0"
                xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
                xmlns:xs="http://www.w3.org/2001/XMLSchema"
                xmlns:map="http://www.w3.org/2005/xpath-functions/map"
                xmlns:xlink="http://www.w3.org/1999/xlink"
                xmlns:xi="http://www.w3.org/2001/XInclude"
                xmlns:local="urn:exemplar:bench:docbook"
                xpath-default-namespace="http://docbook.org/ns/docbook"
                exclude-result-prefixes="#all"
                expand-text="yes">

  <xsl:output method="html" html-version="5" indent="no" encoding="UTF-8"/>

  <xsl:mode on-no-match="shallow-skip" use-accumulators="#all"/>
  <xsl:mode name="toc" on-no-match="deep-skip"/>
  <xsl:mode name="title" on-no-match="text-only-copy"/>

  <!-- How many levels of sections the table of contents lists -->
  <xsl:param name="toc-depth" as="xs:integer" select="3"/>

  <xsl:key name="id" match="*[@xml:id]" use="@xml:id"/>
  <xsl:key name="glossary" match="glossentry" use="normalize-space(glossterm)"/>

  <!-- The divisions that take a number, and the formal objects numbered within a chapter -->
  <xsl:variable name="formal-labels" as="map(xs:string, xs:string)"
                select="map{'figure': 'Figure', 'table': 'Table', 'example': 'Example', 'procedure': 'Procedure'}"/>

  <!-- The class each inline element is written with, and the HTML element that carries it -->
  <xsl:variable name="inline-elements" as="map(xs:string, xs:string)" select="map{
    'command': 'code', 'filename': 'code', 'literal': 'code', 'option': 'code', 'parameter': 'code',
    'varname': 'code', 'function': 'code', 'code': 'code', 'systemitem': 'code', 'package': 'code',
    'userinput': 'kbd', 'keycap': 'kbd', 'prompt': 'samp', 'computeroutput': 'samp',
    'replaceable': 'var', 'emphasis': 'em', 'citetitle': 'cite', 'quote': 'q', 'acronym': 'abbr',
    'application': 'span', 'guilabel': 'span', 'guibutton': 'span', 'guimenu': 'span',
    'trademark': 'span', 'phrase': 'span', 'firstterm': 'dfn'
  }"/>

  <!--
    Section numbers: one counter for each open division, then a zero for the next level down.
    Starting a division adds one to the last counter and opens the level below; ending it closes that level.
  -->
  <xsl:accumulator name="section-number" as="xs:integer*" initial-value="0">
    <xsl:accumulator-rule match="chapter | appendix | section | sect1 | sect2 | sect3 | sect4 | sect5"
                          phase="start" select="$value[position() lt last()], $value[last()] + 1, 0"/>
    <xsl:accumulator-rule match="chapter | appendix | section | sect1 | sect2 | sect3 | sect4 | sect5"
                          phase="end" select="$value[position() lt last()]"/>
  </xsl:accumulator>

  <!-- Formal objects: how many of each kind so far in the chapter, which a new chapter starts again -->
  <xsl:accumulator name="formal-number" as="map(xs:string, xs:integer)" initial-value="map{}">
    <xsl:accumulator-rule match="chapter | appendix | article" select="map{}"/>
    <xsl:accumulator-rule match="figure[title] | table[title | caption] | example[title] | procedure[title]"
                          select="map:put($value, local-name(), (map:get($value, local-name()), 0)[1] + 1)"/>
  </xsl:accumulator>

  <!-- Footnotes: numbered through the document -->
  <xsl:accumulator name="footnote-number" as="xs:integer" initial-value="0">
    <xsl:accumulator-rule match="footnote" select="$value + 1"/>
  </xsl:accumulator>

  <!-- A division's number, such as 2.1.3; empty for one outside the numbered divisions -->
  <xsl:function name="local:section-number" as="xs:string">
    <xsl:param name="division" as="element()"/>
    <xsl:variable name="counters" select="$division/accumulator-before('section-number')"/>
    <xsl:sequence select="string-join($counters[position() lt last()], '.')"/>
  </xsl:function>

  <!-- A formal object's label and number, such as Figure 3.2 -->
  <xsl:function name="local:formal-label" as="xs:string">
    <xsl:param name="object" as="element()"/>
    <xsl:variable name="chapter" select="$object/accumulator-before('section-number')[1]"/>
    <xsl:variable name="number" select="$object/accumulator-before('formal-number')(local-name($object))"/>
    <xsl:sequence select="$formal-labels(local-name($object)) || ' ' || string-join(($chapter[. gt 0], $number), '.')"/>
  </xsl:function>

  <!-- The id an element is linked to by: its own, or one made for it -->
  <xsl:function name="local:id" as="xs:string">
    <xsl:param name="element" as="element()"/>
    <xsl:sequence select="($element/@xml:id, generate-id($element))[1]"/>
  </xsl:function>

  <!-- What a cross-reference to an element says: its label and number, then its title -->
  <xsl:function name="local:reference-text" as="xs:string">
    <xsl:param name="target" as="element()"/>
    <xsl:variable name="title" select="normalize-space(($target/title, $target/info/title, $target/caption)[1])"/>
    <xsl:choose>
      <xsl:when test="map:contains($formal-labels, local-name($target)) and $target/(title | caption)">
        <xsl:sequence select="local:formal-label($target) || ', ' || $title"/>
      </xsl:when>
      <xsl:when test="$target/self::chapter">Chapter {local:section-number($target)}, {$title}</xsl:when>
      <xsl:when test="$target/self::appendix">Appendix {local:section-number($target)}, {$title}</xsl:when>
      <xsl:when test="local:section-number($target) != ''">Section {local:section-number($target)}, {$title}</xsl:when>
      <xsl:when test="$title != ''">{$title}</xsl:when>
      <xsl:otherwise>{local-name($target)}</xsl:otherwise>
    </xsl:choose>
  </xsl:function>

  <!-- The class attribute of an element: its name, and its role when it has one -->
  <xsl:function name="local:class" as="attribute(class)">
    <xsl:param name="element" as="element()"/>
    <xsl:attribute name="class" select="local-name($element), $element/@role"/>
  </xsl:function>

  <!-- The document: a page with its title, a table of contents, the content, then footnotes and an index -->
  <xsl:template match="/">
    <xsl:variable name="root" select="*"/>
    <html lang="{($root/@xml:lang, 'en')[1]}">
      <head>
        <title>
          <xsl:apply-templates select="($root/title, $root/info/title)[1]" mode="title"/>
        </title>
      </head>
      <body class="{local-name($root)}">
        <xsl:apply-templates select="$root"/>
        <xsl:call-template name="footnotes"/>
        <xsl:call-template name="index"/>
      </body>
    </html>
  </xsl:template>

  <xsl:template match="book | article">
    <header>
      <h1>
        <xsl:apply-templates select="(title, info/title)[1]" mode="title"/>
      </h1>
      <xsl:apply-templates select="info/(author | authorgroup | copyright | abstract | releaseinfo | pubdate)"/>
    </header>
    <xsl:if test="chapter | appendix | section | sect1">
      <nav class="toc">
        <ol>
          <xsl:apply-templates select="chapter | appendix | section | sect1 | part/chapter" mode="toc">
            <xsl:with-param name="depth" select="1" tunnel="yes"/>
          </xsl:apply-templates>
        </ol>
      </nav>
    </xsl:if>
    <xsl:apply-templates select="* except (title | info)"/>
  </xsl:template>

  <xsl:template match="part">
    <section class="part">
      <h1>
        <xsl:apply-templates select="(title, info/title)[1]" mode="title"/>
      </h1>
      <xsl:apply-templates select="* except (title | info)"/>
    </section>
  </xsl:template>

  <!-- A line of the table of contents, with the lines of the divisions inside it down to the depth asked for -->
  <xsl:template match="chapter | appendix | section | sect1 | sect2 | sect3" mode="toc">
    <xsl:param name="depth" as="xs:integer" tunnel="yes"/>
    <xsl:variable name="inner" select="section | sect1 | sect2 | sect3"/>
    <li>
      <a href="#{local:id(.)}">
        <span class="number">{local:section-number(.)}</span>
        <xsl:text> </xsl:text>
        <xsl:apply-templates select="(title, info/title)[1]" mode="title"/>
      </a>
      <xsl:if test="$inner and $depth lt $toc-depth">
        <ol>
          <xsl:apply-templates select="$inner" mode="toc">
            <xsl:with-param name="depth" select="$depth + 1" tunnel="yes"/>
          </xsl:apply-templates>
        </ol>
      </xsl:if>
    </li>
  </xsl:template>

  <!-- A numbered division: its heading at the level of its depth, then its content -->
  <xsl:template match="chapter | appendix | section | sect1 | sect2 | sect3 | sect4 | sect5 | simplesect | preface">
    <xsl:variable name="number" select="local:section-number(.)"/>
    <xsl:variable name="level" select="min((count(ancestor-or-self::*[self::chapter | self::appendix | self::section
                                         | self::sect1 | self::sect2 | self::sect3 | self::sect4 | self::sect5]) + 1, 6))"/>
    <section id="{local:id(.)}">
      <xsl:sequence select="local:class(.)"/>
      <xsl:element name="h{$level}">
        <xsl:if test="$number != ''">
          <span class="number">{$number}</span>
          <xsl:text> </xsl:text>
        </xsl:if>
        <xsl:apply-templates select="(title, info/title)[1]" mode="title"/>
      </xsl:element>
      <xsl:apply-templates select="* except (title | info)"/>
    </section>
  </xsl:template>

  <!-- Titles are written by what they title; in title mode their inline content is kept -->
  <xsl:template match="title | info"/>
  <xsl:template match="title | caption" mode="title">
    <xsl:apply-templates mode="#current"/>
  </xsl:template>
  <xsl:template match="footnote | indexterm" mode="title"/>

  <xsl:template match="author | editor">
    <p class="author">
      <xsl:value-of select="(personname/(firstname, surname), firstname, surname, orgname)" separator=" "/>
      <xsl:if test="affiliation/address/email | email"> &lt;{(affiliation/address/email, email)[1]}&gt;</xsl:if>
    </p>
  </xsl:template>

  <xsl:template match="authorgroup">
    <div class="authors">
      <xsl:apply-templates select="author | editor"/>
    </div>
  </xsl:template>

  <xsl:template match="copyright">
    <p class="copyright">Copyright © {string-join(year, ', ')} {string-join(holder, ', ')}</p>
  </xsl:template>

  <xsl:template match="abstract | releaseinfo | pubdate | legalnotice">
    <div>
      <xsl:sequence select="local:class(.)"/>
      <xsl:apply-templates/>
    </div>
  </xsl:template>

  <!-- Blocks -->
  <xsl:template match="para | simpara | formalpara">
    <p>
      <xsl:if test="@xml:id">
        <xsl:attribute name="id" select="@xml:id"/>
      </xsl:if>
      <xsl:apply-templates select="title" mode="title"/>
      <xsl:apply-templates select="node() except title"/>
    </p>
  </xsl:template>

  <xsl:template match="formalpara/para">
    <xsl:apply-templates/>
  </xsl:template>

  <xsl:template match="itemizedlist | orderedlist | simplelist | substeps">
    <xsl:element name="{if (self::itemizedlist or self::simplelist) then 'ul' else 'ol'}">
      <xsl:sequence select="local:class(.)"/>
      <xsl:apply-templates select="listitem | member | step"/>
    </xsl:element>
  </xsl:template>

  <xsl:template match="listitem | member | step">
    <li>
      <xsl:apply-templates/>
    </li>
  </xsl:template>

  <xsl:template match="variablelist | glosslist | glossary | glossdiv">
    <xsl:apply-templates select="title" mode="title"/>
    <dl>
      <xsl:sequence select="local:class(.)"/>
      <xsl:apply-templates select="varlistentry | glossentry | glossdiv/glossentry"/>
    </dl>
  </xsl:template>

  <xsl:template match="varlistentry">
    <dt>
      <xsl:for-each select="term">
        <xsl:if test="position() gt 1">, </xsl:if>
        <xsl:apply-templates/>
      </xsl:for-each>
    </dt>
    <dd>
      <xsl:apply-templates select="listitem/node()"/>
    </dd>
  </xsl:template>

  <xsl:template match="glossentry">
    <dt id="{local:id(.)}">
      <xsl:apply-templates select="glossterm/node()"/>
    </dt>
    <dd>
      <xsl:apply-templates select="glossdef/node() | glosssee"/>
    </dd>
  </xsl:template>

  <xsl:template match="glosssee | glossseealso">
    <xsl:variable name="target" select="(key('id', @otherterm), key('glossary', normalize-space(.)))[1]"/>
    <p class="see">See <a href="#{($target ! local:id(.), '')[1]}">{($target/glossterm, .)[1] ! normalize-space(.)}</a>.</p>
  </xsl:template>

  <!-- A procedure with a title is a formal object, numbered like a figure -->
  <xsl:template match="procedure">
    <div class="procedure" id="{local:id(.)}">
      <xsl:if test="title">
        <p class="title">
          <b>{local:formal-label(.)}. </b>
          <xsl:apply-templates select="title" mode="title"/>
        </p>
      </xsl:if>
      <ol>
        <xsl:apply-templates select="step"/>
      </ol>
    </div>
  </xsl:template>

  <xsl:template match="screen | programlisting | literallayout | synopsis">
    <pre>
      <xsl:sequence select="local:class(.)"/>
      <xsl:if test="@language">
        <xsl:attribute name="data-language" select="@language"/>
      </xsl:if>
      <xsl:apply-templates/>
    </pre>
  </xsl:template>

  <xsl:template match="note | warning | caution | important | tip">
    <aside>
      <xsl:sequence select="local:class(.)"/>
      <p class="title">
        <xsl:choose>
          <xsl:when test="title">
            <xsl:apply-templates select="title" mode="title"/>
          </xsl:when>
          <xsl:otherwise>{upper-case(substring(local-name(), 1, 1))}{substring(local-name(), 2)}</xsl:otherwise>
        </xsl:choose>
      </p>
      <xsl:apply-templates select="* except title"/>
    </aside>
  </xsl:template>

  <xsl:template match="blockquote | sidebar | example | informalexample">
    <div id="{local:id(.)}">
      <xsl:sequence select="local:class(.)"/>
      <xsl:if test="self::example[title]">
        <p class="title">
          <b>{local:formal-label(.)}. </b>
          <xsl:apply-templates select="title" mode="title"/>
        </p>
      </xsl:if>
      <xsl:apply-templates select="* except title"/>
    </div>
  </xsl:template>

  <!-- Questions and answers, numbered by their place among the questions of their set -->
  <xsl:template match="qandaset">
    <div class="qandaset">
      <xsl:apply-templates select="qandaentry | qandadiv"/>
    </div>
  </xsl:template>

  <xsl:template match="qandadiv">
    <h3>
      <xsl:apply-templates select="title" mode="title"/>
    </h3>
    <xsl:apply-templates select="qandaentry"/>
  </xsl:template>

  <xsl:template match="qandaentry">
    <xsl:variable name="number" as="xs:integer">
      <xsl:number count="qandaentry" level="any" from="qandaset"/>
    </xsl:variable>
    <div class="qandaentry" id="{local:id(.)}">
      <div class="question">
        <b>{$number}. </b>
        <xsl:apply-templates select="question/node()"/>
      </div>
      <div class="answer">
        <xsl:apply-templates select="answer/node()"/>
      </div>
    </div>
  </xsl:template>

  <!-- Figures and media -->
  <xsl:template match="figure | informalfigure">
    <figure id="{local:id(.)}">
      <xsl:apply-templates select="* except title"/>
      <xsl:if test="title">
        <figcaption>
          <b>{local:formal-label(.)}. </b>
          <xsl:apply-templates select="title" mode="title"/>
        </figcaption>
      </xsl:if>
    </figure>
  </xsl:template>

  <xsl:template match="mediaobject | inlinemediaobject">
    <xsl:variable name="image" select="(imageobject[@role = 'html'], imageobject)[1]/imagedata"/>
    <img src="{$image/@fileref}" alt="{normalize-space((textobject/phrase, alt, ../title)[1])}">
      <xsl:if test="$image/(@width | @contentwidth)">
        <xsl:attribute name="width" select="$image/(@width, @contentwidth)[1]"/>
      </xsl:if>
    </img>
  </xsl:template>

  <!-- Tables in the HTML model, as the OpenStack manuals write them -->
  <xsl:template match="table[tr | thead/tr | tbody/tr] | informaltable[tr | thead/tr | tbody/tr]">
    <table id="{local:id(.)}">
      <xsl:sequence select="local:class(.)"/>
      <xsl:if test="caption | title">
        <caption>
          <b>{local:formal-label(.)}. </b>
          <xsl:apply-templates select="(caption, title)[1]" mode="title"/>
        </caption>
      </xsl:if>
      <xsl:apply-templates select="col | colgroup | thead | tbody | tfoot | tr"/>
    </table>
  </xsl:template>

  <xsl:template match="col | colgroup | thead | tbody | tfoot | tr | td | th">
    <xsl:element name="{local-name()}">
      <xsl:copy-of select="@colspan | @rowspan | @width | @align | @valign | @span"/>
      <xsl:apply-templates/>
    </xsl:element>
  </xsl:template>

  <!-- Tables in the CALS model, as the FreeBSD documentation writes them -->
  <xsl:template match="table | informaltable">
    <table id="{local:id(.)}">
      <xsl:sequence select="local:class(.)"/>
      <xsl:if test="title">
        <caption>
          <b>{local:formal-label(.)}. </b>
          <xsl:apply-templates select="title" mode="title"/>
        </caption>
      </xsl:if>
      <xsl:apply-templates select="tgroup"/>
    </table>
  </xsl:template>

  <xsl:template match="tgroup">
    <!-- Each column's place by its name, which a spanning entry names the first and last of -->
    <xsl:variable name="columns" as="map(xs:string, xs:integer)"
                  select="map:merge(for $c in colspec[@colname] return map{string($c/@colname): count($c/preceding-sibling::colspec) + 1})"/>
    <xsl:variable name="total" select="sum(colspec/@colwidth[ends-with(., '*')] ! xs:decimal((substring-before(., '*')[. != ''], '1')[1]))"/>
    <xsl:if test="colspec[@colwidth] and $total gt 0">
      <colgroup>
        <xsl:for-each select="colspec">
          <col>
            <xsl:if test="ends-with(@colwidth, '*')">
              <xsl:attribute name="style">width: {format-number(xs:decimal((substring-before(@colwidth, '*')[. != ''], '1')[1]) div $total, '0.#%')}</xsl:attribute>
            </xsl:if>
          </col>
        </xsl:for-each>
      </colgroup>
    </xsl:if>
    <xsl:apply-templates select="thead | tbody | tfoot">
      <xsl:with-param name="columns" select="$columns" tunnel="yes"/>
    </xsl:apply-templates>
  </xsl:template>

  <xsl:template match="tgroup/thead | tgroup/tbody | tgroup/tfoot">
    <xsl:element name="{local-name()}">
      <xsl:apply-templates select="row"/>
    </xsl:element>
  </xsl:template>

  <xsl:template match="row">
    <tr>
      <xsl:apply-templates select="entry"/>
    </tr>
  </xsl:template>

  <xsl:template match="entry">
    <xsl:param name="columns" as="map(xs:string, xs:integer)" tunnel="yes"/>
    <xsl:variable name="span" select="$columns(string(@nameend)) - $columns(string(@namest)) + 1"/>
    <xsl:element name="{if (ancestor::thead) then 'th' else 'td'}">
      <xsl:if test="$span gt 1">
        <xsl:attribute name="colspan" select="$span"/>
      </xsl:if>
      <xsl:if test="@morerows">
        <xsl:attribute name="rowspan" select="xs:integer(@morerows) + 1"/>
      </xsl:if>
      <xsl:copy-of select="@align | @valign"/>
      <xsl:apply-templates/>
    </xsl:element>
  </xsl:template>

  <!-- Inline elements: each written as the HTML element the map gives it, with its name as the class -->
  <xsl:template match="command | filename | literal | option | parameter | varname | function | code | systemitem | package
                       | userinput | keycap | prompt | computeroutput | replaceable | emphasis | citetitle | quote | acronym
                       | application | guilabel | guibutton | guimenu | trademark | phrase | firstterm">
    <xsl:element name="{if (self::emphasis[@role = ('bold', 'strong')]) then 'strong' else $inline-elements(local-name())}">
      <xsl:sequence select="local:class(.)"/>
      <xsl:apply-templates/>
    </xsl:element>
  </xsl:template>

  <xsl:template match="email">
    <a class="email" href="mailto:{.}">{.}</a>
  </xsl:template>

  <xsl:template match="citerefentry">
    <span class="citerefentry">{refentrytitle}({manvolnum})</span>
  </xsl:template>

  <xsl:template match="superscript | subscript">
    <xsl:element name="{if (self::superscript) then 'sup' else 'sub'}">
      <xsl:apply-templates/>
    </xsl:element>
  </xsl:template>

  <!-- Links: to an address, or to an element of the document by its id -->
  <xsl:template match="link[@xlink:href] | uri | ulink">
    <a href="{(@xlink:href, @url, .)[1]}">
      <xsl:apply-templates/>
      <xsl:if test="not(node())">{(@xlink:href, @url)[1]}</xsl:if>
    </a>
  </xsl:template>

  <xsl:template match="link[@linkend] | xref">
    <xsl:variable name="target" select="key('id', @linkend)[1]"/>
    <xsl:choose>
      <xsl:when test="empty($target)">
        <span class="broken-link">{@linkend}</span>
      </xsl:when>
      <xsl:otherwise>
        <a class="{local-name()}" href="#{local:id($target)}">
          <xsl:choose>
            <xsl:when test="self::link and node()">
              <xsl:apply-templates/>
            </xsl:when>
            <xsl:otherwise>{local:reference-text($target)}</xsl:otherwise>
          </xsl:choose>
        </a>
      </xsl:otherwise>
    </xsl:choose>
  </xsl:template>

  <!-- A glossary term in the text links to its entry, when the document has one -->
  <xsl:template match="glossterm[not(parent::glossentry)]">
    <xsl:variable name="entry" select="(key('id', @linkend), key('glossary', normalize-space(.)))[1]"/>
    <xsl:choose>
      <xsl:when test="$entry">
        <a class="glossterm" href="#{local:id($entry)}">
          <xsl:apply-templates/>
        </a>
      </xsl:when>
      <xsl:otherwise>
        <i class="glossterm">
          <xsl:apply-templates/>
        </i>
      </xsl:otherwise>
    </xsl:choose>
  </xsl:template>

  <!-- A part of the document kept in another file, which this transform does not read -->
  <xsl:template match="xi:include">
    <xsl:comment> include {@href} </xsl:comment>
  </xsl:template>

  <!-- A footnote leaves its number where it stands; its text is written at the end -->
  <xsl:template match="footnote">
    <xsl:variable name="number" select="accumulator-after('footnote-number')"/>
    <sup class="footnote">
      <a id="fnref-{$number}" href="#fn-{$number}">[{$number}]</a>
    </sup>
  </xsl:template>

  <xsl:template name="footnotes">
    <xsl:variable name="footnotes" select="//footnote"/>
    <xsl:if test="$footnotes">
      <section class="footnotes">
        <ol>
          <xsl:for-each select="$footnotes">
            <xsl:variable name="number" select="accumulator-after('footnote-number')"/>
            <li id="fn-{$number}">
              <xsl:apply-templates/>
              <a href="#fnref-{$number}">↩</a>
            </li>
          </xsl:for-each>
        </ol>
      </section>
    </xsl:if>
  </xsl:template>

  <!-- An index term marks its place, for the index to link back to -->
  <xsl:template match="indexterm">
    <a class="indexterm" id="ix-{generate-id()}"/>
  </xsl:template>

  <!-- The index: the terms under their first letters, each with its secondary terms and the places it is used -->
  <xsl:template name="index">
    <xsl:variable name="terms" select="//indexterm[primary]"/>
    <xsl:if test="$terms">
      <section class="index">
        <h1>Index</h1>
        <xsl:for-each-group select="$terms" group-by="upper-case(substring(normalize-space(primary), 1, 1))">
          <xsl:sort select="current-grouping-key()"/>
          <h2>{current-grouping-key()}</h2>
          <dl>
            <xsl:for-each-group select="current-group()" group-by="normalize-space(primary)">
              <xsl:sort select="lower-case(current-grouping-key())"/>
              <dt>
                <xsl:text>{current-grouping-key()}</xsl:text>
                <xsl:call-template name="index-places">
                  <xsl:with-param name="terms" select="current-group()[not(secondary)]"/>
                </xsl:call-template>
              </dt>
              <xsl:for-each-group select="current-group()[secondary]" group-by="normalize-space(secondary)">
                <xsl:sort select="lower-case(current-grouping-key())"/>
                <dd>
                  <xsl:text>{current-grouping-key()}</xsl:text>
                  <xsl:call-template name="index-places">
                    <xsl:with-param name="terms" select="current-group()"/>
                  </xsl:call-template>
                </dd>
              </xsl:for-each-group>
            </xsl:for-each-group>
          </dl>
        </xsl:for-each-group>
      </section>
    </xsl:if>
  </xsl:template>

  <!-- The places a term is used: a link to each, named by the number of the section it is in -->
  <xsl:template name="index-places">
    <xsl:param name="terms" as="element(indexterm)*"/>
    <xsl:for-each select="$terms">
      <xsl:variable name="division" select="ancestor::*[self::chapter | self::appendix | self::section | self::sect1
                                             | self::sect2 | self::sect3][1]"/>
      <xsl:text>{if (position() eq 1) then ' ' else ', '}</xsl:text>
      <a href="#ix-{generate-id()}">{($division ! local:section-number(.)[. != ''], position())[1]}</a>
    </xsl:for-each>
  </xsl:template>

</xsl:stylesheet>
