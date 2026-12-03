// The Whop Pixel and the Vercel Analytics queue for the hub, byte for byte as the pitch page carries them
// (scripts/build-swarm-site.mjs writes the same code into every built Swarm page). tests/hub-pixel.test.mjs compares
// both with the build script and the built pitch, so neither can drift. Pure: no run-time imports.

/**
 * The Whop Pixel (Jesus, November 20, 2026) for account biz_qENtbnvHPGkjkS, as Whop's dashboard gives it, without its
 * <script> tags. app/(swarm)/layout.tsx renders it once inside <head>. Do not reformat it.
 */
export const WHOP_PIXEL_JS =
  "!function(w,d,s,u,n,a,b){if(w[n])return;a=w[n]={q:[],t:+new Date,s:[],o:u,track:function(){a.q.push([+new Date].concat([].slice.call(arguments)))},setScope:function(){a.s=[].slice.call(arguments).filter(function(x){return typeof x===\"string\"});a.q.push([+new Date,\"setScope\"].concat(a.s))},scope:function(){var c=[].slice.call(arguments);return{track:function(){a.q.push([+new Date].concat([].slice.call(arguments)).concat([{__scope:c}]))}}}};b=d.createElement(s);b.async=1;b.src=u+\"/s.js\";d.getElementsByTagName(s)[0].parentNode.insertBefore(b,d.getElementsByTagName(s)[0])}(window,document,\"script\",\"https://t.whop.tw\",\"whop\");whop.setScope(\"biz_qENtbnvHPGkjkS\");whop.track(\"page\");";

/** The pitch page's inline Vercel Analytics queue (drops the hash and query from page views), without its tags. */
export const ANALYTICS_QUEUE_JS = "\n  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };\n  window.va(\"beforeSend\", function (event) {\n    const url = new URL(event.url);\n    url.hash = \"\";\n    url.search = \"\";\n    return { ...event, url: url.href };\n  });\n";

/** The analytics loader route (app/(swarm)/swarm-analytics.js), loaded with defer after the queue. */
export const ANALYTICS_SRC = "/swarm-analytics.js";
