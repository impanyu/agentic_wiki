// JSON-LD for a page's <script type="application/ld+json">: the value serialized safely for HTML.
export const jsonLd=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c');
