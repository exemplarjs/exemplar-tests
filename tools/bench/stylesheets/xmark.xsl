<?xml version="1.0" encoding="UTF-8"?>
<!--
  The XMark auction site as an HTML catalogue: a summary, the categories, the items of each region,
  the people, and the open and closed auctions.

  Items are numbered within their region and auctions through the site by accumulators, so that an
  auction, a watch or a sale can name the lot or auction it refers to by its number. Everything
  that refers to something else by id is joined to it through a key.
-->
<xsl:stylesheet version="3.0"
                xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
                xmlns:xs="http://www.w3.org/2001/XMLSchema"
                xmlns:map="http://www.w3.org/2005/xpath-functions/map"
                xmlns:local="urn:exemplar:bench:xmark"
                exclude-result-prefixes="#all"
                expand-text="yes">

  <xsl:output method="html" html-version="5" indent="no" encoding="UTF-8"/>

  <xsl:mode on-no-match="shallow-skip" use-accumulators="#all"/>
  <xsl:mode name="prose" on-no-match="shallow-skip"/>

  <!-- How many sales the summary lists as the highest -->
  <xsl:param name="top-sales" as="xs:integer" select="10"/>

  <xsl:decimal-format name="money" grouping-separator="," decimal-separator="."/>

  <xsl:key name="item" match="item" use="@id"/>
  <xsl:key name="person" match="person" use="@id"/>
  <xsl:key name="category" match="category" use="@id"/>
  <xsl:key name="open-auction" match="open_auction" use="@id"/>
  <xsl:key name="items-in-category" match="item" use="incategory/@category"/>
  <xsl:key name="auction-of-item" match="open_auction" use="itemref/@item"/>
  <xsl:key name="sale-of-item" match="closed_auction" use="itemref/@item"/>
  <xsl:key name="sales-by-seller" match="closed_auction" use="seller/@person"/>
  <xsl:key name="sales-by-buyer" match="closed_auction" use="buyer/@person"/>
  <xsl:key name="broader-categories" match="edge" use="@to"/>
  <xsl:key name="narrower-categories" match="edge" use="@from"/>

  <!-- The letter each region's lots are numbered under -->
  <xsl:variable name="region-letters" as="map(xs:string, xs:string)" select="map{
    'africa': 'F', 'asia': 'A', 'australia': 'U', 'europe': 'E', 'namerica': 'N', 'samerica': 'S'
  }"/>

  <!-- Lots: the items of a region, counted from one in each region -->
  <xsl:accumulator name="lot-number" as="xs:integer" initial-value="0">
    <xsl:accumulator-rule match="regions/*" select="0"/>
    <xsl:accumulator-rule match="item" select="$value + 1"/>
  </xsl:accumulator>

  <!-- Auctions: open and closed, each counted through the site -->
  <xsl:accumulator name="auction-number" as="xs:integer" initial-value="0">
    <xsl:accumulator-rule match="open_auctions | closed_auctions" select="0"/>
    <xsl:accumulator-rule match="open_auction | closed_auction" select="$value + 1"/>
  </xsl:accumulator>

  <!-- A lot's number: its region's letter, then its number in the region -->
  <xsl:function name="local:lot" as="xs:string">
    <xsl:param name="item" as="element(item)"/>
    <xsl:sequence select="$region-letters(local-name($item/..)) || $item/accumulator-before('lot-number')"/>
  </xsl:function>

  <!-- An amount of money, with its thousands separated -->
  <xsl:function name="local:money" as="xs:string">
    <xsl:param name="amount" as="xs:anyAtomicType?"/>
    <xsl:sequence select="if (empty($amount)) then '' else format-number(xs:decimal($amount), '#,##0.00', 'money')"/>
  </xsl:function>

  <!-- A date written as month/day/year, as a date -->
  <xsl:function name="local:date" as="xs:date">
    <xsl:param name="text" as="xs:string"/>
    <xsl:sequence select="xs:date(replace(normalize-space($text), '^(\d\d)/(\d\d)/(\d{4})$', '$3-$1-$2'))"/>
  </xsl:function>

  <!-- A link to a person, by name -->
  <xsl:function name="local:person-link" as="element()?">
    <xsl:param name="reference" as="attribute()?"/>
    <xsl:variable name="person" select="$reference/key('person', ., root(.))"/>
    <xsl:if test="exists($person)">
      <a class="person" href="#{$person/@id}">{$person/name}</a>
    </xsl:if>
  </xsl:function>

  <!-- A link to a lot, by number and name -->
  <xsl:function name="local:lot-link" as="element()?">
    <xsl:param name="reference" as="attribute()?"/>
    <xsl:variable name="item" select="$reference/key('item', ., root(.))"/>
    <xsl:if test="exists($item)">
      <a class="lot" href="#{$item/@id}">Lot {local:lot($item)}: {normalize-space($item/name)}</a>
    </xsl:if>
  </xsl:function>

  <xsl:template match="/site">
    <html lang="en">
      <head>
        <title>Auction catalogue</title>
      </head>
      <body>
        <h1>Auction catalogue</h1>
        <xsl:call-template name="summary"/>
        <xsl:apply-templates select="categories, regions, people, open_auctions, closed_auctions"/>
      </body>
    </html>
  </xsl:template>

  <!-- The summary: how much there is of everything, the sales of each month, and the highest sales -->
  <xsl:template name="summary">
    <xsl:variable name="sales" select="closed_auctions/closed_auction"/>
    <section id="summary">
      <h2>Summary</h2>
      <table class="regions">
        <thead>
          <tr>
            <th>Region</th>
            <th>Lots</th>
            <th>Featured</th>
            <th>On auction</th>
            <th>Sold</th>
          </tr>
        </thead>
        <tbody>
          <xsl:for-each select="regions/*">
            <tr>
              <th>{local-name()}</th>
              <td>{count(item)}</td>
              <td>{count(item[@featured = 'yes'])}</td>
              <td>{count(item[key('auction-of-item', @id)])}</td>
              <td>{count(item[key('sale-of-item', @id)])}</td>
            </tr>
          </xsl:for-each>
        </tbody>
      </table>
      <p class="totals">
        <xsl:text>{count(people/person)} people, {count(open_auctions/open_auction)} open auctions, </xsl:text>
        <xsl:text>{count($sales)} sales worth {local:money(sum($sales/price))} </xsl:text>
        <xsl:text>at an average of {local:money(avg($sales/price))}.</xsl:text>
      </p>
      <table class="months">
        <thead>
          <tr>
            <th>Month</th>
            <th>Sales</th>
            <th>Total</th>
            <th>Highest</th>
          </tr>
        </thead>
        <tbody>
          <xsl:for-each-group select="$sales" group-by="format-date(local:date(date), '[Y0001]-[M01]')">
            <xsl:sort select="current-grouping-key()"/>
            <tr>
              <th>{current-grouping-key()}</th>
              <td>{count(current-group())}</td>
              <td>{local:money(sum(current-group()/price))}</td>
              <td>{local:money(max(current-group()/price/xs:decimal(.)))}</td>
            </tr>
          </xsl:for-each-group>
        </tbody>
      </table>
      <h3>Highest sales</h3>
      <ol class="top-sales">
        <xsl:for-each select="$sales">
          <xsl:sort select="xs:decimal(price)" order="descending"/>
          <xsl:if test="position() le $top-sales">
            <li>
              <xsl:sequence select="local:lot-link(itemref/@item)"/>
              <xsl:text>, {local:money(price)}, bought by </xsl:text>
              <xsl:sequence select="local:person-link(buyer/@person)"/>
            </li>
          </xsl:if>
        </xsl:for-each>
      </ol>
      <h3>People by income</h3>
      <table class="incomes">
        <tbody>
          <xsl:for-each-group select="people/person" group-by="
              let $income := profile/@income/xs:decimal(.) return
              if (empty($income)) then 'not given'
              else if ($income lt 30000) then 'under 30,000'
              else if ($income lt 60000) then '30,000 to 60,000'
              else if ($income lt 100000) then '60,000 to 100,000'
              else 'over 100,000'">
            <!-- People with no income sort first, below any income -->
            <xsl:sort select="(min(current-group()/profile/@income/xs:decimal(.)), -1)[1]"/>
            <tr>
              <th>{current-grouping-key()}</th>
              <td>{count(current-group())}</td>
              <td>{count(current-group()[watches/watch])} watching auctions</td>
            </tr>
          </xsl:for-each-group>
        </tbody>
      </table>
    </section>
  </xsl:template>

  <!-- Categories: each with the categories above and below it, and how many lots it holds -->
  <xsl:template match="categories">
    <section id="categories">
      <h2>Categories</h2>
      <dl>
        <xsl:apply-templates select="category">
          <xsl:sort select="normalize-space(name)"/>
        </xsl:apply-templates>
      </dl>
    </section>
  </xsl:template>

  <xsl:template match="category">
    <xsl:variable name="broader" select="key('broader-categories', @id)/key('category', @from)"/>
    <xsl:variable name="narrower" select="key('narrower-categories', @id)/key('category', @to)"/>
    <dt id="{@id}">{normalize-space(name)}</dt>
    <dd>
      <xsl:apply-templates select="description" mode="prose"/>
      <p class="lots">{count(key('items-in-category', @id))} lots</p>
      <xsl:if test="$broader">
        <p class="broader">
          <xsl:text>Within: </xsl:text>
          <xsl:apply-templates select="$broader" mode="link"/>
        </p>
      </xsl:if>
      <xsl:if test="$narrower">
        <p class="narrower">
          <xsl:text>Includes: </xsl:text>
          <xsl:apply-templates select="$narrower" mode="link"/>
        </p>
      </xsl:if>
    </dd>
  </xsl:template>

  <xsl:template match="category" mode="link">
    <xsl:if test="position() gt 1">, </xsl:if>
    <a class="category" href="#{@id}">{normalize-space(name)}</a>
  </xsl:template>

  <!-- The lots, region by region -->
  <xsl:template match="regions">
    <section id="lots">
      <h2>Lots</h2>
      <xsl:apply-templates/>
    </section>
  </xsl:template>

  <xsl:template match="regions/*">
    <section id="{local-name()}" class="region">
      <h3>{local-name()} ({count(item)} lots)</h3>
      <xsl:apply-templates select="item"/>
    </section>
  </xsl:template>

  <xsl:template match="item">
    <xsl:variable name="auction" select="key('auction-of-item', @id)[1]"/>
    <xsl:variable name="sale" select="key('sale-of-item', @id)[1]"/>
    <article id="{@id}" class="lot{if (@featured = 'yes') then ' featured' else ''}">
      <h4>
        <span class="number">Lot {local:lot(.)}</span>
        <xsl:text> {normalize-space(name)}</xsl:text>
      </h4>
      <dl class="facts">
        <dt>Location</dt>
        <dd>{location}</dd>
        <dt>Quantity</dt>
        <dd>{quantity}</dd>
        <dt>Payment</dt>
        <dd>{(payment[normalize-space()], 'By arrangement')[1]}</dd>
        <dt>Shipping</dt>
        <dd>{shipping}</dd>
        <xsl:if test="incategory">
          <dt>Categories</dt>
          <dd>
            <xsl:apply-templates select="incategory/key('category', @category)" mode="link"/>
          </dd>
        </xsl:if>
        <xsl:choose>
          <xsl:when test="$auction">
            <dt>On auction</dt>
            <dd>
              <a href="#{$auction/@id}">Auction {$auction/accumulator-before('auction-number')}</a>
              <xsl:text>, now at {local:money($auction/current)}</xsl:text>
            </dd>
          </xsl:when>
          <xsl:when test="$sale">
            <dt>Sold</dt>
            <dd>
              <xsl:text>{local:money($sale/price)} on {format-date(local:date($sale/date), '[D1] [MNn] [Y0001]')}</xsl:text>
            </dd>
          </xsl:when>
        </xsl:choose>
      </dl>
      <xsl:apply-templates select="description" mode="prose"/>
      <xsl:apply-templates select="mailbox[mail]"/>
    </article>
  </xsl:template>

  <!-- The letters about a lot, the earliest first -->
  <xsl:template match="mailbox">
    <details class="mailbox">
      <summary>{count(mail)} letters</summary>
      <xsl:for-each select="mail">
        <xsl:sort select="local:date(date)"/>
        <div class="mail">
          <p class="envelope">
            <xsl:text>From {substring-before(from, ' mailto:')} to {substring-before(to, ' mailto:')}, </xsl:text>
            <time datetime="{local:date(date)}">{date}</time>
          </p>
          <xsl:apply-templates select="text" mode="prose"/>
        </div>
      </xsl:for-each>
    </details>
  </xsl:template>

  <!-- Prose: paragraphs, lists within lists, and the three kinds of emphasis -->
  <xsl:template match="description" mode="prose">
    <div class="description">
      <xsl:apply-templates mode="#current"/>
    </div>
  </xsl:template>

  <xsl:template match="text" mode="prose">
    <p>
      <xsl:apply-templates mode="#current"/>
    </p>
  </xsl:template>

  <xsl:template match="parlist" mode="prose">
    <ul>
      <xsl:apply-templates mode="#current"/>
    </ul>
  </xsl:template>

  <xsl:template match="listitem" mode="prose">
    <li>
      <xsl:apply-templates mode="#current"/>
    </li>
  </xsl:template>

  <xsl:template match="listitem/text" mode="prose">
    <xsl:apply-templates mode="#current"/>
  </xsl:template>

  <xsl:template match="bold | emph | keyword" mode="prose">
    <xsl:element name="{if (self::bold) then 'b' else if (self::emph) then 'em' else 'mark'}">
      <xsl:apply-templates mode="#current"/>
    </xsl:element>
  </xsl:template>

  <xsl:template match="text()" mode="prose">
    <xsl:value-of select="."/>
  </xsl:template>

  <!-- The people, by name: how to reach them, what interests them, and what they watch, sold and bought -->
  <xsl:template match="people">
    <section id="people">
      <h2>People</h2>
      <xsl:apply-templates select="person">
        <xsl:sort select="normalize-space(name)"/>
      </xsl:apply-templates>
    </section>
  </xsl:template>

  <xsl:template match="person">
    <xsl:variable name="sold" select="key('sales-by-seller', @id)"/>
    <xsl:variable name="bought" select="key('sales-by-buyer', @id)"/>
    <article id="{@id}" class="person">
      <h3>{name}</h3>
      <p class="contact">
        <a href="{emailaddress}">{substring-after(emailaddress, 'mailto:')}</a>
        <xsl:if test="phone">, {phone}</xsl:if>
        <xsl:if test="homepage">
          <xsl:text>, </xsl:text>
          <a href="{homepage}">home page</a>
        </xsl:if>
      </p>
      <xsl:apply-templates select="address, profile, watches"/>
      <xsl:if test="$sold or $bought">
        <p class="trade">
          <xsl:text>Sold {count($sold)} for {local:money(sum($sold/price))}; </xsl:text>
          <xsl:text>bought {count($bought)} for {local:money(sum($bought/price))}.</xsl:text>
        </p>
      </xsl:if>
    </article>
  </xsl:template>

  <xsl:template match="address">
    <address>{string-join((street, city, province, zipcode, country), ', ')}</address>
  </xsl:template>

  <xsl:template match="profile">
    <dl class="profile">
      <xsl:for-each select="education, gender, age, business, @income">
        <dt>{local-name()}</dt>
        <dd>{if (self::attribute(income)) then local:money(.) else .}</dd>
      </xsl:for-each>
      <xsl:if test="interest">
        <dt>interests</dt>
        <dd>
          <xsl:apply-templates select="interest/key('category', @category)" mode="link"/>
        </dd>
      </xsl:if>
    </dl>
  </xsl:template>

  <xsl:template match="watches">
    <p class="watches">
      <xsl:text>Watching: </xsl:text>
      <xsl:for-each select="watch/key('open-auction', @open_auction)">
        <xsl:if test="position() gt 1">, </xsl:if>
        <a href="#{@id}">auction {accumulator-before('auction-number')}</a>
      </xsl:for-each>
    </p>
  </xsl:template>

  <!-- The open auctions: what is for sale, by whom, and the bids so far with the price each took it to -->
  <xsl:template match="open_auctions">
    <section id="open-auctions">
      <h2>Open auctions</h2>
      <xsl:apply-templates/>
    </section>
  </xsl:template>

  <xsl:template match="open_auction">
    <article id="{@id}" class="auction">
      <h3>
        <span class="number">Auction {accumulator-before('auction-number')}</span>
        <xsl:text> </xsl:text>
        <xsl:sequence select="local:lot-link(itemref/@item)"/>
      </h3>
      <p class="terms">
        <xsl:text>Offered by </xsl:text>
        <xsl:sequence select="local:person-link(seller/@person)"/>
        <xsl:text>, {normalize-space(type)}, quantity {quantity}, starting at {local:money(initial)}</xsl:text>
        <xsl:if test="reserve">, reserve {local:money(reserve)}</xsl:if>
        <xsl:text>, from {interval/start} to {interval/end}.</xsl:text>
        <xsl:if test="privacy = 'Yes'"> Bidders are private.</xsl:if>
      </p>
      <xsl:if test="bidder">
        <table class="bids">
          <thead>
            <tr>
              <th>When</th>
              <th>Bidder</th>
              <th>Raise</th>
              <th>Price</th>
            </tr>
          </thead>
          <tbody>
            <xsl:iterate select="bidder">
              <xsl:param name="price" as="xs:decimal" select="xs:decimal(initial)"/>
              <xsl:variable name="raised" select="$price + xs:decimal(increase)"/>
              <tr>
                <td>{date} {time}</td>
                <td>
                  <xsl:sequence select="local:person-link(personref/@person)"/>
                </td>
                <td>{local:money(increase)}</td>
                <td>{local:money($raised)}</td>
              </tr>
              <xsl:next-iteration>
                <xsl:with-param name="price" select="$raised"/>
              </xsl:next-iteration>
            </xsl:iterate>
          </tbody>
        </table>
      </xsl:if>
      <p class="current">Current price {local:money(current)} after {count(bidder)} bids.</p>
      <xsl:apply-templates select="annotation"/>
    </article>
  </xsl:template>

  <xsl:template match="annotation">
    <blockquote class="annotation">
      <xsl:apply-templates select="description" mode="prose"/>
      <footer>
        <xsl:sequence select="local:person-link(author/@person)"/>
        <xsl:text>, happiness {happiness} of 10</xsl:text>
      </footer>
    </blockquote>
  </xsl:template>

  <!-- The closed auctions: one row for each sale, in the order they closed -->
  <xsl:template match="closed_auctions">
    <section id="closed-auctions">
      <h2>Closed auctions</h2>
      <table class="sales">
        <thead>
          <tr>
            <th>Sale</th>
            <th>Date</th>
            <th>Lot</th>
            <th>Seller</th>
            <th>Buyer</th>
            <th>Type</th>
            <th>Quantity</th>
            <th>Price</th>
          </tr>
        </thead>
        <tbody>
          <xsl:apply-templates select="closed_auction">
            <xsl:sort select="local:date(date)"/>
          </xsl:apply-templates>
        </tbody>
      </table>
    </section>
  </xsl:template>

  <xsl:template match="closed_auction">
    <tr>
      <td>{accumulator-before('auction-number')}</td>
      <td>
        <time datetime="{local:date(date)}">{date}</time>
      </td>
      <td>
        <xsl:sequence select="local:lot-link(itemref/@item)"/>
      </td>
      <td>
        <xsl:sequence select="local:person-link(seller/@person)"/>
      </td>
      <td>
        <xsl:sequence select="local:person-link(buyer/@person)"/>
      </td>
      <td>{normalize-space(type)}</td>
      <td>{quantity}</td>
      <td>{local:money(price)}</td>
    </tr>
  </xsl:template>

</xsl:stylesheet>
