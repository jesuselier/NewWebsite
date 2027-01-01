// Module hooks for a test that loads lib/hub/sources-net.ts itself in Node (tests/hub-bt-netday-loader.test.mjs): the
// app imports its modules without an extension and uses Next's server modules, which only run inside Next. Here a
// relative import from lib/hub/ or the members' pages without an extension resolves to its .ts file (Node strips the types, as for the pure
// modules), "@/lib/..." to that file, "server-only" to an empty module, and "next/cache" and "next/server" to tests/hub-node-stubs.mjs. Not a
// test file (tests/*.test.mjs only); registered with module.register by the test that needs it.
const STUBS = new URL("./hub-node-stubs.mjs", import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") return { url: "data:text/javascript,export%20%7B%7D%3B", shortCircuit: true };
  if (specifier === "next/cache" || specifier === "next/server") return { url: STUBS, shortCircuit: true };
  if (specifier.startsWith("@/lib/")) return nextResolve(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
  const fromHub = typeof context.parentURL === "string" && /\/lib\/hub\/|\/app\/\(swarm\)\//.test(context.parentURL);
  if (fromHub && /^\.\.?\//.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
  return nextResolve(specifier, context);
}
