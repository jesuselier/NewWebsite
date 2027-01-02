/** An answer that comes packed (gzip) and is opened here: Next takes the header off that would have the browser do it. Null: it was no answer; throws in a browser that can't open it. */
export async function opened(r: Response): Promise<Uint8Array | null> {
  if (!r.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  return b[0] === 0x1f && b[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : b;
}
