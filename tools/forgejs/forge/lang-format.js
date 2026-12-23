/* Format tokens a chat component can actually parse.
 *
 * `TextComponentTranslation.initializeFromFormat` parses the *translated* string
 * itself and accepts `%s` with an optional argument index — anything else is
 * thrown as "Unsupported format". A jar that ships `%1$d` in a .lang row
 * (DurabilityTooltip did, until it switched to `%s` for issue #40) therefore
 * reaches the component parser and dies, taking the whole tooltip handler with
 * it: the row is fine for `String.format` and fatal for the component.
 *
 * Mojang met the same problem when lang files moved to JSON and rewrote the
 * same tokens the same way: keep the index, make the conversion the one the
 * parser supports. `%s`, `%%` and plain text are left alone, and the rewrite
 * happens when a jar's rows are read, so every consumer of the row — the
 * component parser above and the I18n mounts — sees the same text.
 */
'use strict';

/* `%(index$)?(width.precision)?[d|f]` — the conversions String.format accepts
 * for numbers and the component parser does not. */
const COMPONENT_FORMAT = /%(\d+\$)?[\d.]*[df]/g;

/** the row as the chat component parser should receive it */
function rewriteComponentFormats(text) {
  return String(text).replace(COMPONENT_FORMAT, '%$1s');
}

module.exports = { rewriteComponentFormats, COMPONENT_FORMAT };
