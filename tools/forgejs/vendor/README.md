# ForgeJS vendored dependencies

- `pako-2.1.0.min.js` is the unmodified `dist/pako.min.js` from npm `pako@2.1.0` (license in `pako.LICENSE`). Crisps uses it to read and rewrite gzip-compressed world metadata without depending on browser compression streams. Restore still checks archive paths, CRCs, and inflated size. The launcher includes this local file in the ForgeJS page; no runtime CDN is used.
