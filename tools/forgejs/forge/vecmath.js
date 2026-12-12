/* LWJGL's vecmath: the vectors a mod's geometry is written in.
 *
 * 3dSkinLayers does not draw cubes with the client's model classes — it builds its
 * own vertices and pushes them through immediate mode, and the arithmetic in
 * between is LWJGL's: `new Vector3f(x, y, z)`, `cubeVertex.x`, `polygon.getX()`.
 * Those classes ship with LWJGL, not with Minecraft, so no build of the client
 * contains them and a jar that uses them stops at the first constructor unless the
 * port answers.
 *
 * So these are written in LWJGL 2's own terms, including its habits that are easy
 * to get wrong:
 *
 *   - `add(right)`, `sub(right)`, `negate()`, `normalise()`, `scale(s)` mutate the
 *     receiver and also return it, while the `…(right, dest)` forms write into
 *     `dest` and allocate one when it is null. A mod chains them, and a port that
 *     returns a fresh vector would silently drop every mutation.
 *   - `getX()`/`setX(float)` exist beside the public `x` field, and a jar uses both
 *     on the same object.
 *   - floats are floats: results are rounded to single precision the way LWJGL's
 *     `float` arithmetic is, because a mod compares a normalised vector against a
 *     literal and the two agree only at 32-bit precision.
 *
 * Numbers only. Nothing here reads the client, and nothing here invents geometry —
 * a `Vector3f` is exactly the three numbers the mod passed in.
 */

/** java's `float`: a value rounded to 32 bits, which is what LWJGL stores */
const f32 = value => Math.fround(Number(value) || 0);

class Vector3f {
  constructor(x, y, z) {
    if (x instanceof Vector3f) {
      this.x = x.x; this.y = x.y; this.z = x.z;
    } else {
      this.x = f32(x); this.y = f32(y); this.z = f32(z);
    }
    this.$javaClass = 'org.lwjgl.util.vector.Vector3f';
  }

  getX() { return this.x; }
  getY() { return this.y; }
  getZ() { return this.z; }
  setX(value) { this.x = f32(value); }
  setY(value) { this.y = f32(value); }
  setZ(value) { this.z = f32(value); }

  /** `Vector3f.set(float)` — every component to one value */
  set(x, y, z) {
    if (x instanceof Vector3f) return this.set(x.x, x.y, x.z);
    if (y === undefined) return this.set(x, x, x);
    this.x = f32(x); this.y = f32(y); this.z = f32(z);
    return this;
  }

  add(right) {
    if (!right) return this;
    if (right === this) {
      const x = this.x, y = this.y, z = this.z;
      this.x = f32(x + x); this.y = f32(y + y); this.z = f32(z + z);
      return this;
    }
    this.x = f32(this.x + right.x); this.y = f32(this.y + right.y); this.z = f32(this.z + right.z);
    return this;
  }

  sub(right) {
    if (!right) return this;
    this.x = f32(this.x - right.x); this.y = f32(this.y - right.y); this.z = f32(this.z - right.z);
    return this;
  }

  negate() {
    this.x = f32(-this.x); this.y = f32(-this.y); this.z = f32(-this.z);
    return this;
  }

  /** `scale(float)` — the receiver is scaled and answered */
  scale(factor) {
    const s = f32(factor);
    this.x = f32(this.x * s); this.y = f32(this.y * s); this.z = f32(this.z * s);
    return this;
  }

  translate(x, y, z) {
    if (x instanceof Vector3f) {
      this.x = f32(this.x + x.x); this.y = f32(this.y + x.y); this.z = f32(this.z + x.z);
      return this;
    }
    this.x = f32(this.x + (Number(x) || 0));
    this.y = f32(this.y + (Number(y) || 0));
    this.z = f32(this.z + (Number(z) || 0));
    return this;
  }

  lengthSquared() {
    return f32(this.x * this.x + this.y * this.y + this.z * this.z);
  }

  length() {
    return f32(Math.sqrt(this.lengthSquared()));
  }

  dot(right) {
    return f32(this.x * right.x + this.y * right.y + this.z * right.z);
  }

  cross(right) {
    const x = this.x, y = this.y, z = this.z;
    this.x = f32(y * right.z - right.y * z);
    this.y = f32(z * right.x - right.z * x);
    this.z = f32(x * right.y - right.x * y);
    return this;
  }

  /** in place, and owed to the caller — LWJGL returns the same object */
  normalise() {
    const length = Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
    if (length === 0) return this;                  /* a zero vector has no direction */
    this.x = f32(this.x / length);
    this.y = f32(this.y / length);
    this.z = f32(this.z / length);
    return this;
  }

  copy() {
    return new Vector3f(this.x, this.y, this.z);
  }

  equals(other) {
    if (other === this) return true;
    if (!(other instanceof Vector3f)) return false;
    return this.x === other.x && this.y === other.y && this.z === other.z;
  }

  hashCode() {
    /* LWJGL's own: 31-steps over the bit patterns */
    let result = 1;
    [this.x, this.y, this.z].forEach(value => {
      result = (31 * result + (new Float32Array([value])[0] | 0)) | 0;
    });
    return result;
  }

  toString() {
    return 'Vector3f[x=' + this.x + ',y=' + this.y + ',z=' + this.z + ']';
  }
}

const CLASSES = {
  'org.lwjgl.util.vector.Vector3f': Vector3f
};

module.exports = { Vector3f, CLASSES };
