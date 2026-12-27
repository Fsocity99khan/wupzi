// Build-time only: renders the home page to HTML so crawlers that do not run JavaScript can read it.
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import Landing from "./pages/Landing";
import { FAQ, WHAT_IS_WUPZI } from "./pages/faq";

const TITLE = "Wupzi: Free QR Code Document Upload for Xerox & Print Shops";
const DESCRIPTION =
  "Customers scan your counter QR code and upload documents from their phone. No app, no WhatsApp number sharing. Free for Xerox and copy shops in India.";

// The server replaces __SITE_URL__ with the real address, so one build works on any domain.
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": "__SITE_URL__/#website", url: "__SITE_URL__/", name: "Wupzi", inLanguage: "en-IN" },
    {
      "@type": "SoftwareApplication", name: "Wupzi", url: "__SITE_URL__/", description: WHAT_IS_WUPZI,
      applicationCategory: "BusinessApplication", operatingSystem: "Web browser", image: "__SITE_URL__/og.png",
      offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
      audience: { "@type": "BusinessAudience", audienceType: "Xerox, photocopy and print shops" },
      areaServed: { "@type": "Country", name: "India" },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
};

export const head = `<title>${TITLE.replace("&", "&amp;")}</title>
    <meta name="description" content="${DESCRIPTION}" />
    <link rel="canonical" href="__SITE_URL__/" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Wupzi" />
    <meta property="og:locale" content="en_IN" />
    <meta property="og:url" content="__SITE_URL__/" />
    <meta property="og:title" content="${TITLE.replace("&", "&amp;")}" />
    <meta property="og:description" content="${DESCRIPTION}" />
    <meta property="og:image" content="__SITE_URL__/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>`;

export const body = renderToString(
  <StaticRouter location="/">
    <Landing />
  </StaticRouter>,
);
