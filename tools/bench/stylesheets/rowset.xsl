<?xml version="1.0" encoding="UTF-8"?>
<!--
  An ADO rowset of newspaper advertisement placements as an HTML report: the columns the rowset
  declares, a summary for each day and each salesperson, then every page with the advertisements
  placed on it.

  A row keeps its fields in attributes, which some rowsets put in the namespace of the table each
  came from, so a field is always read by its local name. Rows are numbered by an accumulator, which
  also keeps the depth booked so far, and an advertisement placed more than once names its other
  placements by those numbers.
-->
<xsl:stylesheet version="3.0"
                xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
                xmlns:xs="http://www.w3.org/2001/XMLSchema"
                xmlns:map="http://www.w3.org/2005/xpath-functions/map"
                xmlns:s="uuid:BDC6E3F0-6DA3-11d1-A2A3-00AA00C14882"
                xmlns:dt="uuid:C2F41010-65B3-11d1-A29F-00AA00C14882"
                xmlns:rs="urn:schemas-microsoft-com:rowset"
                xmlns:z="#RowsetSchema"
                xmlns:local="urn:exemplar:bench:rowset"
                exclude-result-prefixes="#all"
                expand-text="yes">

  <xsl:output method="html" html-version="5" indent="no" encoding="UTF-8"/>

  <xsl:mode on-no-match="shallow-skip" use-accumulators="#all"/>

  <!-- How many salespeople the summary lists, and how many units of position make a millimetre -->
  <xsl:param name="top-salespeople" as="xs:integer" select="25"/>
  <xsl:param name="units-per-millimetre" as="xs:integer" select="1000"/>

  <xsl:key name="placements" match="z:row" use="local:field(., 'ADNUMBER')"/>

  <!-- Rows: how many so far, and the depth they have booked between them -->
  <xsl:accumulator name="placed" as="map(xs:string, xs:decimal)" initial-value="map{'rows': 0.0, 'depth': 0.0}">
    <xsl:accumulator-rule match="z:row" select="map{
      'rows': $value?rows + 1,
      'depth': $value?depth + local:number(., 'BHEIGHT')
    }"/>
  </xsl:accumulator>

  <!-- A field of a row, by its local name; empty when the row does not have it -->
  <xsl:function name="local:field" as="xs:string?">
    <xsl:param name="row" as="element()"/>
    <xsl:param name="name" as="xs:string"/>
    <xsl:sequence select="$row/@*[local-name() = $name]/string()"/>
  </xsl:function>

  <!-- A numeric field of a row; zero when the row does not have it -->
  <xsl:function name="local:number" as="xs:decimal">
    <xsl:param name="row" as="element()"/>
    <xsl:param name="name" as="xs:string"/>
    <xsl:sequence select="(local:field($row, $name)[. castable as xs:decimal] ! xs:decimal(.), 0.0)[1]"/>
  </xsl:function>

  <!-- A length in position units, as millimetres -->
  <xsl:function name="local:millimetres" as="xs:string">
    <xsl:param name="units" as="xs:decimal"/>
    <xsl:sequence select="format-number($units div $units-per-millimetre, '#,##0.0')"/>
  </xsl:function>

  <!-- The area a row books, in square millimetres -->
  <xsl:function name="local:area" as="xs:decimal">
    <xsl:param name="row" as="element()"/>
    <xsl:sequence select="local:number($row, 'BHEIGHT') * local:number($row, 'BWIDTH')
                          div ($units-per-millimetre * $units-per-millimetre)"/>
  </xsl:function>

  <!-- A row's number in the rowset -->
  <xsl:function name="local:row-number" as="xs:integer">
    <xsl:param name="row" as="element()"/>
    <xsl:sequence select="xs:integer($row/accumulator-before('placed')?rows)"/>
  </xsl:function>

  <!-- Rows grouped by a field, each group a map of its key and rows, the largest first and ties by key -->
  <xsl:function name="local:groups-by-size" as="map(*)*">
    <xsl:param name="rows" as="element()*"/>
    <xsl:param name="field" as="xs:string"/>
    <xsl:variable name="groups" as="map(*)*">
      <xsl:for-each-group select="$rows" group-by="local:field(., $field)">
        <xsl:sequence select="map { 'key': current-grouping-key(), 'rows': current-group() }"/>
      </xsl:for-each-group>
    </xsl:variable>
    <xsl:perform-sort select="$groups">
      <xsl:sort select="count(?rows)" order="descending"/>
      <xsl:sort select="?key"/>
    </xsl:perform-sort>
  </xsl:function>

  <xsl:template match="/">
    <xsl:variable name="rows" select="*/rs:data/z:row"/>
    <html lang="en">
      <head>
        <title>Advertisement placements</title>
      </head>
      <body>
        <h1>Advertisement placements</h1>
        <p class="totals">
          <xsl:text>{count($rows)} placements of {count(distinct-values($rows ! local:field(., 'ADNUMBER')))} </xsl:text>
          <xsl:text>advertisements, booking {local:millimetres(($rows[last()]/accumulator-after('placed')?depth, 0)[1])} mm of depth.</xsl:text>
        </p>
        <xsl:apply-templates select="*/s:Schema"/>
        <xsl:call-template name="days">
          <xsl:with-param name="rows" select="$rows"/>
        </xsl:call-template>
        <xsl:call-template name="salespeople">
          <xsl:with-param name="rows" select="$rows"/>
        </xsl:call-template>
        <xsl:call-template name="pages">
          <xsl:with-param name="rows" select="$rows"/>
        </xsl:call-template>
      </body>
    </html>
  </xsl:template>

  <!-- The columns the rowset declares, in their order, with the type and the table each comes from -->
  <xsl:template match="s:Schema">
    <section id="columns">
      <h2>Columns</h2>
      <table class="columns">
        <thead>
          <tr>
            <th>Number</th>
            <th>Name</th>
            <th>Type</th>
            <th>Length</th>
            <th>Table</th>
            <th>Nullable</th>
          </tr>
        </thead>
        <tbody>
          <xsl:for-each select="s:ElementType/s:AttributeType">
            <xsl:sort select="xs:integer(@rs:number)"/>
            <tr>
              <td>{@rs:number}</td>
              <th>{@name}</th>
              <td>{s:datatype/@dt:type}{s:datatype/@rs:dbtype ! concat(' (', ., ')')}</td>
              <td>{s:datatype/@dt:maxLength}</td>
              <td>{@rs:basetable}</td>
              <td>{if (@rs:nullable = 'true' or s:datatype/@rs:maybenull = 'true') then 'yes' else 'no'}</td>
            </tr>
          </xsl:for-each>
        </tbody>
      </table>
    </section>
  </xsl:template>

  <!-- Each day of publication: its placements, its pages and the area booked -->
  <xsl:template name="days">
    <xsl:param name="rows" as="element()*"/>
    <xsl:variable name="total-area" select="sum($rows ! local:area(.))"/>
    <section id="days">
      <h2>Days</h2>
      <table class="days">
        <thead>
          <tr>
            <th>Day</th>
            <th>Placements</th>
            <th>Pages</th>
            <th>Area, mm²</th>
            <th>Share</th>
          </tr>
        </thead>
        <tbody>
          <xsl:for-each-group select="$rows" group-by="xs:date(xs:dateTime(local:field(., 'CCIDATE')))">
            <xsl:sort select="current-grouping-key()"/>
            <xsl:variable name="area" select="sum(current-group() ! local:area(.))"/>
            <tr>
              <th>
                <a href="#day-{current-grouping-key()}">{format-date(current-grouping-key(), '[FNn], [D1] [MNn] [Y0001]')}</a>
              </th>
              <td>{count(current-group())}</td>
              <td>{count(distinct-values(current-group() ! local:field(., 'PAGENAME')))}</td>
              <td>{format-number($area, '#,##0')}</td>
              <td>{format-number($area div $total-area, '0.0%')}</td>
            </tr>
          </xsl:for-each-group>
        </tbody>
      </table>
    </section>
  </xsl:template>

  <!-- The salespeople with the most placements, and the classes each sold most -->
  <xsl:template name="salespeople">
    <xsl:param name="rows" as="element()*"/>
    <section id="salespeople">
      <h2>Salespeople</h2>
      <table class="salespeople">
        <thead>
          <tr>
            <th>Salesperson</th>
            <th>Number</th>
            <th>Placements</th>
            <th>Advertisers</th>
            <th>Area, mm²</th>
            <th>Most sold classes</th>
          </tr>
        </thead>
        <tbody>
          <xsl:for-each select="local:groups-by-size($rows, 'SALESPERSONNUMBER')[position() le $top-salespeople]">
            <xsl:variable name="placements" as="element()*" select="?rows"/>
            <tr>
              <th>{local:field($placements[1], 'SALESPERSONNAME')}</th>
              <td>{?key}</td>
              <td>{count($placements)}</td>
              <td>{count(distinct-values($placements ! local:field(., 'ADVERTISERACCOUNT')))}</td>
              <td>{format-number(sum($placements ! local:area(.)), '#,##0')}</td>
              <td>{string-join(local:groups-by-size($placements, 'CLASS')[position() le 3]
                               ! (?key || ' (' || count(?rows) || ')'), ', ')}</td>
            </tr>
          </xsl:for-each>
        </tbody>
      </table>
    </section>
  </xsl:template>

  <!-- Every page of every day, with its placements from the top of the page down -->
  <xsl:template name="pages">
    <xsl:param name="rows" as="element()*"/>
    <xsl:for-each-group select="$rows" group-by="xs:date(xs:dateTime(local:field(., 'CCIDATE')))">
      <xsl:sort select="current-grouping-key()"/>
      <section id="day-{current-grouping-key()}" class="day">
        <h2>{format-date(current-grouping-key(), '[D1] [MNn] [Y0001]')}</h2>
        <xsl:for-each-group select="current-group()" group-by="local:field(., 'PAGENAME')">
          <xsl:sort select="current-grouping-key()"/>
          <section class="page">
            <h3>Page {current-grouping-key()} ({local:field(., 'PAGENUMBER')}), {count(current-group())} placements</h3>
            <table class="placements">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Advertisement</th>
                  <th>Class</th>
                  <th>Advertiser</th>
                  <th>Salesperson</th>
                  <th>Position, mm</th>
                  <th>Size, mm</th>
                  <th>Colour</th>
                  <th>Also placed</th>
                </tr>
              </thead>
              <tbody>
                <xsl:apply-templates select="current-group()">
                  <xsl:sort select="local:number(., 'YPOSITION')"/>
                  <xsl:sort select="local:number(., 'XPOSITION')"/>
                </xsl:apply-templates>
              </tbody>
            </table>
          </section>
        </xsl:for-each-group>
      </section>
    </xsl:for-each-group>
  </xsl:template>

  <xsl:template match="z:row">
    <xsl:variable name="others" select="key('placements', local:field(., 'ADNUMBER')) except ."/>
    <tr id="row-{local:row-number(.)}">
      <td>{local:row-number(.)}</td>
      <th>{local:field(., 'ADNUMBER')}</th>
      <td>{local:field(., 'CLASS')}/{local:field(., 'TSNLSUBCLASS')}</td>
      <td>{(local:field(., 'ADVERTISERNAME'), local:field(., 'ADVERTISERACCOUNT'))[1]}</td>
      <td>{local:field(., 'SALESPERSONNAME')}</td>
      <td>{local:millimetres(local:number(., 'XPOSITION'))}, {local:millimetres(local:number(., 'YPOSITION'))}</td>
      <td>{local:millimetres(local:number(., 'BWIDTH'))} × {local:millimetres(local:number(., 'BHEIGHT'))}</td>
      <td>{local:field(., 'BOOKEDCOLOURINFO')}</td>
      <td>
        <xsl:for-each select="$others">
          <xsl:if test="position() gt 1">, </xsl:if>
          <a href="#row-{local:row-number(.)}">row {local:row-number(.)}</a>
        </xsl:for-each>
      </td>
    </tr>
  </xsl:template>

</xsl:stylesheet>
