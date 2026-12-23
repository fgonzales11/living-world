// Building a town takes seconds. The heavy builders are written as generators that stop at many points, so that the next square can be built a few
// milliseconds at a time between the frames of the one being walked in (see prepare in app.js). Called in the ordinary way they run straight through.
/** Runs a job to its end at once. */
export function finish(job) { let r; do r = job.next(); while (!r.done); return r.value; }

/** A flat normal on every corner of plain triangles (what computeVertexNormals gives for them, without a vector object per corner). */
export function* flatNormals(pos) {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 9) {
    const x = pos[i + 3], y = pos[i + 4], z = pos[i + 5], ax = pos[i + 6] - x, ay = pos[i + 7] - y, az = pos[i + 8] - z, bx = pos[i] - x, by = pos[i + 1] - y, bz = pos[i + 2] - z;
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
    out[i] = out[i + 3] = out[i + 6] = nx; out[i + 1] = out[i + 4] = out[i + 7] = ny; out[i + 2] = out[i + 5] = out[i + 8] = nz;
    if (i % 180000 === 179991) yield 'normals';
  }
  return out;
}
