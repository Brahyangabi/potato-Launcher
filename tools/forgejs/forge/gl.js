/* The LWJGL calls a jar makes that are not the client's own code.
 *
 * `org.lwjgl.opengl.GL11` is a thin java wrapper over OpenGL, and this client is
 * a thin java wrapper over WebGL: the same operations exist, under other names.
 * The constants (`GL_SRC_ALPHA`, `GL_RGBA`, …) are data and live in the runtime;
 * the *functions* need the client's own GPU state, so they live here, where the
 * page's symbol lookup is.
 *
 * 3dSkinLayers is the reason this file exists. It draws a player's skin as 3D
 * layers, which means it reads the skin texture's pixels back out of the GPU:
 *
 *     ByteBuffer buf = ByteBuffer.allocateDirect(w * h * 4);
 *     GL11.glGetTexImage(GL_TEXTURE_2D, 0, GL_RGBA, GL_UNSIGNED_BYTE, buf);
 *     ... walks the pixels with getInt(i) ...
 *
 * and then builds geometry from them. There is no `glGetTexImage` in WebGL, but
 * there is a framebuffer: attach the client's own texture to one and `readPixels`
 * does exactly what the call promised — the pixels of *that* texture, from the
 * GPU, not a copy this port invented.
 *
 * The client's GPU objects are the source of truth for both halves: the bound
 * texture (its `GlStateManager` keeps the bindings per active unit) and its size
 * (TeaVM's texture wrapper caches `$width5`/`$height6` on upload).
 */

const GL_TEXTURE_2D = 0x0de1;
const GL_RGBA = 0x1908;
const GL_RGB = 0x1907;
const GL_BGRA = 0x80e1;
const GL_UNSIGNED_BYTE = 0x1401;
const GL_PACK_ALIGNMENT = 0x0d05;
const GL_UNPACK_ALIGNMENT = 0x0cf5;
const GL_PACK_ROW_LENGTH = 0x0d02;
const GL_UNPACK_ROW_LENGTH = 0x0cf2;

/** put a tightly packed RGBA image the right way up, in place */
function flipRows(bytes, width, height) {
  const stride = width * 4;
  const row = new Uint8Array(stride);
  for (let top = 0, bottom = height - 1; top < bottom; top += 1, bottom -= 1) {
    const a = top * stride;
    const b = bottom * stride;
    row.set(bytes.subarray(a, a + stride));
    bytes.copyWithin(a, b, b + stride);
    bytes.set(row, b);
  }
}

/** a copy of the image turned upside down */
function mirrored(bytes, width, height) {
  const out = Uint8Array.from(bytes);
  flipRows(out, width, height);
  return out;
}

/**
 * The six places on a 64x64 skin that a 3D layer mod builds geometry from — the
 * hat, the jacket, the two sleeves, the two trouser legs — and how many opaque
 * pixels each of them holds.
 *
 * A part with no opaque pixels has nothing to extrude, so a mod that draws a 3D
 * head and flat arms out of a picture whose sleeve regions are empty is behaving
 * correctly: the geometry it built is everything the picture had. Counting the
 * pixels is the difference between that and a port that lost them.
 */
const SKIN_REGIONS = [
  ['hat', 32, 0, 32, 16],
  ['jacket', 16, 32, 24, 16],
  ['right sleeve', 40, 32, 16, 16],
  ['left sleeve', 48, 48, 16, 16],
  ['right trouser', 0, 32, 16, 16],
  ['left trouser', 0, 48, 16, 16]
];

function skinRegionCounts(bytes, width, height) {
  if (!bytes || width < 64 || height < 64) return null;
  const counts = {};
  for (const [name, x0, y0, w, h] of SKIN_REGIONS) {
    let opaque = 0;
    for (let y = y0; y < y0 + h; y += 1) {
      for (let x = x0; x < x0 + w; x += 1) {
        if (bytes[(x + y * width) * 4 + 3]) opaque += 1;
      }
    }
    counts[name] = opaque;
  }
  return counts;
}

/**
 * How much of a picture actually arrived: the last row that has a pixel, and how
 * many pixels are painted at all.
 *
 * A read that returns half an image is the failure that looks like a mod bug —
 * "it draws the hat and nothing else" — because a mod that extrudes regions reads
 * whatever rows its regions fall on, and an empty bottom half leaves every part
 * below the hat with nothing to build. Whether the picture is whole is a property
 * of the read, so the read says it.
 */
function pictureShape(bytes, width, height) {
  if (!bytes || !width || !height) return null;
  let painted = 0;
  let lastRow = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (bytes[(x + y * width) * 4 + 3]) {
        painted += 1;
        if (y > lastRow) lastRow = y;
      }
    }
  }
  return { painted: painted, pixels: width * height, lastRow: lastRow, rows: height };
}

function createGl(options) {
  const opts = options || {};
  const bridge = opts.bridge || null;
  const look = name => (bridge && typeof bridge.lookup === 'function' ? bridge.lookup(name) : null);

  /* what `glPixelStorei` set. Nothing here needs it — every read this file makes is
   * tightly packed — but a mod reads back what it set, and a call that silently
   * forgot the alignment would be a lie about state. */
  const pack = { alignment: 4, rowLength: 0 };
  const unpack = { alignment: 4, rowLength: 0 };

  /** the texture bound to the active unit, as the client's own state says */
  function boundTexture() {
    const bound = look('nleo_GlStateManager_boundTexture');
    const active = look('nleo_GlStateManager_activeTexture');
    if (!bound || !bound.data) return 0;
    const unit = typeof active === 'number' ? active : 0;
    return bound.data[unit] | 0;
  }

  /**
   * The client's wrapper for a texture id.
   *
   * The build keeps its textures in a `GLObjectMap` whose ids are 1-based, and its
   * own getter is a resumable TeaVM function — so the map is read the way the
   * client's getter reads it (`values[id - 1]`), with no call into the VM from
   * here. The wrapper carries the raw WebGL texture in `$ptr0` (the field the
   * client hands to `bindTexture`) and the size it recorded at upload.
   */
  function textureOf(id) {
    const numeric = id | 0;
    const map = look('nleo_EaglercraftGPU_mapTexturesGL');
    const values = map && map.$values4 && map.$values4.data;
    const size = map && map.$size6;
    if (values && typeof size === 'number') {
      const at = numeric - 1;
      return (at >= 0 && at < size) ? (values[at] || null) : null;
    }
    /* an older build without that map: ask the client's own getter */
    const get = look('nleo_EaglercraftGPU_getNativeTexture');
    if (typeof get !== 'function') return null;
    try {
      return get(numeric) || null;
    } catch (error) {
      return null;
    }
  }

  /**
   * The raw WebGL texture inside the client's wrapper.
   *
   * This build names it `$ptr0` — it is what `bindTexture` hands the context — and
   * looking for anything else means every read fails while the texture is right
   * there, so both spellings are accepted rather than one assumed.
   */
  function rawTextureOf(wrapper) {
    if (!wrapper) return null;
    if (wrapper.$ptr0) return wrapper.$ptr0;
    if (wrapper.$texture) return wrapper.$texture;
    return null;
  }

  function context() {
    if (opts.context) return opts.context;
    const ctx = look('nlei_PlatformOpenGL_ctx');
    return ctx || null;
  }

  /**
   * The pixels of one texture level, RGBA, tightly packed, top row first.
   *
   * WebGL cannot read a texture; it can read a framebuffer. Attaching the texture
   * to a framebuffer of our own and reading from it is the same bytes the texture
   * holds, and the client's own framebuffer binding is put back afterwards so a
   * caller mid-frame does not find its target changed.
   */
  function readTexture(glTexture, width, height) {
    const gl = context();
    if (!gl || !glTexture) throw new Error('runtime: this page has no WebGL context to read a texture through');
    const previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const framebuffer = gl.createFramebuffer();
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glTexture, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('runtime: the client\'s texture cannot be read back (framebuffer status 0x'
          + Number(status).toString(16) + ')');
      }
      const out = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
      /* No flip. `readPixels` starts at the framebuffer's bottom-left, and the row
       * that sits there is texel row 0 — the first row the client uploaded, which is
       * the top row of the image. So the bytes come out in the order the texture
       * holds them, which is the order `glGetTexImage` gives a mod: row for row the
       * same picture, `v = 0` first. Flipping here would hand 3dSkinLayers its own
       * skin upside down and move every region it extrudes into another one. */
      return out;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, previous || null);
      gl.deleteFramebuffer(framebuffer);
    }
  }

  /** the storage a mod's buffer keeps, so a GL read can write into it */
  function storageOf(buffer) {
    if (!buffer) return null;
    if (buffer.bytes instanceof Uint8Array) return buffer.bytes;
    if (buffer instanceof Uint8Array) return buffer;
    return null;
  }

  function copyInto(bytes, target, format) {
    const capacity = target.length;
    if (format === GL_RGBA) {
      if (capacity < bytes.length) {
        throw new Error('runtime: glGetTexImage needs ' + bytes.length + ' bytes and the buffer holds ' + capacity);
      }
      target.set(bytes);
      return;
    }
    const channels = format === GL_RGB ? 3 : format === GL_BGRA ? 4 : 0;
    if (!channels) {
      throw new Error('runtime: glGetTexImage cannot read format 0x' + Number(format).toString(16)
        + ' — this build reads RGBA, RGB and BGRA');
    }
    if (capacity < (bytes.length / 4) * channels) {
      throw new Error('runtime: glGetTexImage needs ' + ((bytes.length / 4) * channels)
        + ' bytes and the buffer holds ' + capacity);
    }
    for (let i = 0, at = 0; i < bytes.length; i += 4, at += channels) {
      if (channels === 3) {
        target[at] = bytes[i];
        target[at + 1] = bytes[i + 1];
        target[at + 2] = bytes[i + 2];
      } else {
        target[at] = bytes[i + 2];
        target[at + 1] = bytes[i + 1];
        target[at + 2] = bytes[i];
        target[at + 3] = bytes[i + 3];
      }
    }
  }

  /* What the last texture read actually read: which client texture, how big, and
   * its top-left pixel. A mod that builds geometry out of a skin asks the GPU for
   * the skin; if it gets a 256x256 atlas instead of a 64x64 skin, the shape it
   * builds is the wrong picture, and that is invisible from outside the GL seam.
   * The record is a fact for the panel, not a behaviour change. */
  const reads = { count: 0, last: null };

  const functions = {
    /**
     * `glGetTexImage(target, level, format, type, pixels)` — the texture's own
     * pixels, into the mod's buffer.
     *
     * The pixels are the client's: the id is whatever its `GlStateManager` has
     * bound on the active unit, and the size is what the client recorded when it
     * uploaded that texture. Nothing is synthesised, so a skin the client never
     * loaded comes back as the error it is rather than as a black square.
     */
    glGetTexImage(target, level, format, type, pixels) {
      if ((target | 0) !== GL_TEXTURE_2D) {
        throw new Error('runtime: glGetTexImage on target 0x' + Number(target).toString(16)
          + ' — this build reads texture 2D');
      }
      if ((level | 0) !== 0) {
        throw new Error('runtime: glGetTexImage at mip level ' + level + ' — this build reads level 0');
      }
      if ((type | 0) !== GL_UNSIGNED_BYTE) {
        throw new Error('runtime: glGetTexImage of type 0x' + Number(type).toString(16)
          + ' — this build reads bytes');
      }
      const storage = storageOf(pixels);
      if (!storage) throw new Error('runtime: glGetTexImage needs a buffer it can write into');

      const id = boundTexture();
      const texture = id ? textureOf(id) : null;
      if (!texture) {
        throw new Error('runtime: glGetTexImage with no texture bound (the client has no texture ' + id + ')');
      }
      const glTexture = rawTextureOf(texture);
      if (!glTexture) {
        throw new Error('runtime: the client\'s texture ' + id + ' has no GPU handle to read');
      }
      const width = texture.$width5 | 0;
      const height = texture.$height6 | 0;
      if (!width || !height) {
        throw new Error('runtime: the client has no size for texture ' + id
          + ', so its pixels cannot be read back');
      }
      const pixelsOut = readTexture(glTexture, width, height);
      reads.count += 1;
      reads.last = {
        id: id,
        width: width,
        height: height,
        /* the first opaque pixel, so the report can say what the picture is */
        sample: [pixelsOut[0], pixelsOut[1], pixelsOut[2], pixelsOut[3]],
        /* the picture itself: which way up a skin comes back is a question only the
         * picture answers, so the report can show it instead of describing it */
        pixels: pixelsOut,
        mirror: mirrored(pixelsOut, width, height),
        /* counted both ways up: which regions hold pixels is what decides whether a
         * part has anything to extrude, and the pair also says which way the read
         * put the picture */
        regions: skinRegionCounts(pixelsOut, width, height),
        mirrorRegions: skinRegionCounts(mirrored(pixelsOut, width, height), width, height),
        shape: pictureShape(pixelsOut, width, height)
      };
      copyInto(pixelsOut, storage, format | 0);
      return undefined;
    },

    /* pack/unpack state. The value is remembered and nothing else: every read and
     * write this port makes is tightly packed, and saying so is better than
     * pretending a row length changed something. */
    glPixelStorei(name, value) {
      const what = name | 0;
      const number = value | 0;
      if (what === GL_PACK_ALIGNMENT) pack.alignment = number;
      else if (what === GL_UNPACK_ALIGNMENT) unpack.alignment = number;
      else if (what === GL_PACK_ROW_LENGTH) pack.rowLength = number;
      else if (what === GL_UNPACK_ROW_LENGTH) unpack.rowLength = number;
      return undefined;
    },

    /* `GL11.glGetInteger(GL_MAX_TEXTURE_SIZE, IntBuffer)` — a mod asking the
     * driver a question. The client's own context answers it. */
    glGetInteger(name, out) {
      const gl = context();
      if (!gl) throw new Error('runtime: glGetInteger needs the client\'s GL context');
      if (!out || typeof out.writeInt !== 'function') {
        throw new Error('runtime: glGetInteger needs an IntBuffer to write into');
      }
      out.writeInt(0, gl.getParameter(name | 0) | 0);
      return undefined;
    }
  };

  /**
   * What a texture id holds, said in one line's worth: its size and its first pixel.
   *
   * The picture on screen is decided by which texture is bound when the geometry is
   * drawn, and every way of getting that wrong looks the same from outside — a skin
   * drawn with the HUD's icon atlas is "the wrong picture" with no error anywhere.
   * So a caller that cares can ask this and get a fact. Reading the pixels is best
   * effort: a texture the GPU will not part with reports the size it claims and says
   * why the pixels were not available, rather than failing the caller that only
   * wanted to know what was bound.
   */
  function describeTexture(id) {
    const numeric = id | 0;
    const texture = numeric ? textureOf(numeric) : null;
    if (!texture) return { id: numeric, found: false };
    const width = texture.$width5 | 0;
    const height = texture.$height6 | 0;
    const out = { id: numeric, found: true, width: width, height: height, sample: null, why: null };
    const glTexture = rawTextureOf(texture);
    if (!glTexture) { out.why = 'no GPU handle'; return out; }
    if (!width || !height) { out.why = 'no recorded size'; return out; }
    try {
      const pixels = readTexture(glTexture, width, height);
      out.sample = [pixels[0], pixels[1], pixels[2], pixels[3]];
    } catch (error) {
      out.why = String((error && error.message) || error);
    }
    return out;
  }

  return {
    /* the last `glGetTexImage`, for the report */
    textureReads: () => ({ count: reads.count, last: reads.last }),
    /* what a texture id actually holds, for a report that has to name the picture */
    describeTexture,
    functions,
    pack,
    unpack,
    readTexture,
    mirrored,
    skinRegionCounts,
    pictureShape,
    textureOf,
    rawTextureOf,
    boundTexture,
    context,
    constants: { GL_TEXTURE_2D, GL_RGBA, GL_RGB, GL_BGRA, GL_UNSIGNED_BYTE }
  };
}

module.exports = { createGl, mirrored, skinRegionCounts, pictureShape, GL_TEXTURE_2D, GL_RGBA, GL_RGB, GL_BGRA, GL_UNSIGNED_BYTE };
