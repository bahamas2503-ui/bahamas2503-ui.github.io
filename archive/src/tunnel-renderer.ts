import atlas from './entrance.webp'

// Gallery Tunnel — Originkit. Instead of building separate meshes, intersect
// each viewing ray with the four walls in one fullscreen draw.
const vertex = `
  attribute vec2 position;
  void main() { gl_Position = vec4(position, 0., 1.); }
`

const fragment = `
  precision highp float;
  uniform sampler2D posters;
  uniform vec2 size;
  uniform float travel;
  uniform float columns;
  void main() {
    vec2 p = gl_FragCoord.xy / size * 2. - 1.;
    p.y = -p.y;
    float radius = max(abs(p.x), abs(p.y));
    vec3 paper = vec3(6. / 255.);
    if (radius < .20) { gl_FragColor = vec4(paper, 1.); return; }

    bool vertical = abs(p.x) > abs(p.y);
    float side = vertical ? (p.x < 0. ? 0. : 1.) : (p.y < 0. ? 2. : 3.);
    float along = (vertical ? p.y : p.x) / radius;
    float count = vertical ? 4. : columns;
    float slot = min(.99999, along * .5 + .5) * count;
    float depth = (1. / radius - 1.) / .32 + travel;
    float cell = floor(slot);
    float ring = floor(depth);

    vec2 uv = vec2(fract(depth), fract(slot));
    if (mod(side, 2.) > .5) uv.x = 1. - uv.x;
    if (!vertical) uv = uv.yx;
    vec3 color = paper;
    if (mod(cell + side + ring, 2.) < 1. && mod(cell * 3. + side * 5. + ring, 7.) != 1.) {
      // The public atlas contains only 24 fixed thumbnails in a 6 × 4 grid.
      float start = side * 2.;
      if (side == 3.) start = 4. + floor((columns + 1. - mod(ring, 2.)) * .5);
      float stride = columns > 7. ? 13. : 11.;
      float id = mod((start + floor(cell * .5) + ring * stride) * 7., 24.);
      vec2 tile = vec2(mod(id, 6.), floor(id / 6.));
      vec2 texel = (tile + clamp(uv, .003, .997)) / vec2(6., 4.);
      color = texture2D(posters, texel).rgb;
    }
    vec2 edge = min(uv, 1. - uv);
    if (!vertical) edge = edge.yx;
    float line = min(edge.x * radius * .32, edge.y * 2. / count) * radius * (vertical ? size.x : size.y);
    color = mix(color, vec3(.32), .68 * (1. - smoothstep(0., 2.4, line)));
    gl_FragColor = vec4(mix(paper, color, smoothstep(.20, .33, radius)), 1.);
  }
`

export function createTunnelRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false })
  if (!gl) return
  const program = gl.createProgram()
  if (!program) return
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) { gl.deleteProgram(program); return }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return
  }
  gl.useProgram(program)
  const triangle = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
  const size = gl.getUniformLocation(program, 'size')
  const columns = gl.getUniformLocation(program, 'columns')
  const travel = gl.getUniformLocation(program, 'travel')
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  let distance = .43
  let ready = false

  const draw = (value: number) => {
    distance = value
    if (!ready) return
    gl.uniform1f(travel, value)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const image = new Image()
  image.onload = () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    ready = true
    draw(distance)
    canvas.classList.add('ready')
  }
  image.onerror = () => canvas.dispatchEvent(new Event('error'))
  image.src = atlas

  return {
    draw,
    resize() {
      const ratio = Math.min(devicePixelRatio, 1.5)
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio))
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(size, canvas.width, canvas.height)
      gl.uniform1f(columns, Math.max(3, Math.min(10, Math.round(4 * canvas.width / canvas.height))))
      draw(distance)
    },
    dispose() {
      image.onload = image.onerror = null
      gl.deleteTexture(texture)
      gl.deleteBuffer(triangle)
      gl.deleteProgram(program)
    }
  }
}
