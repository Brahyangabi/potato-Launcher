/* SRG names the generated table does not carry.
 *
 * `data/mcp-1.12.2.json` is generated from MCP's own `methods.csv`, and it is the
 * authority for the 9,654 names it holds. A few compiled names a jar actually calls
 * are missing from it — not wrong, absent — and a missing name is worse than a
 * missing method: the port has the method under its MCP name, and cannot reach it
 * because nothing connects the two spellings.
 *
 * So this is the same shape as `field-aliases.js`: a short, explicit list, each
 * entry verified against the client rather than guessed. An entry earns its place
 * only when the client's own class has the member under the mapped name.
 *
 *   func_78480_b -> updateCameraAndRender
 *     `nmcr_EntityRenderer_updateCameraAndRender` is the client's own function.
 *     MCP stable_39 names it `updateCameraAndRender`; the generated table stops at
 *     `func_78479_a` (setupCameraTransform) and `func_78481_a` (getFOVModifier)
 *     around it, so the gap is in the table, not in the mapping.
 */

const METHOD_ALIASES = new Map([
  ['func_78480_b', 'updateCameraAndRender'],
  /* ResourceLocation: the jar calls getNamespace (func_110624_b) — a name the
   * generated table has — but this build's own code answers the same domain
   * question as getResourceDomain, so the two spellings are one method here. */
  ['func_110624_b', 'getResourceDomain']
]);

/** the MCP name for an SRG name the table lacks, or null */
function get(name) {
  return METHOD_ALIASES.get(String(name || '')) || null;
}

/** has(name) is what a report asks: is this a name the port can resolve at all */
function has(name) {
  return METHOD_ALIASES.has(String(name || ''));
}

module.exports = { METHOD_ALIASES, get, has };
