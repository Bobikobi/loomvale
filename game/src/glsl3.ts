/**
 * GLSL ES 1.00 shaders run on the game's WebGL2 context (game.ts webgl2). Phaser 4 and the game write their shaders in GLSL ES 1.00, which WebGL2 still compiles,
 * all but one feature: the derivatives (`dFdx`, `dFdy`) that Phaser's smooth pixel art sampling (DefineBlockyTexCoord) takes from the extension
 * GL_OES_standard_derivatives, which a WebGL2 context does not offer to a 1.00 shader. So a shader that takes derivatives, and the vertex shader linked with it, are
 * said again in GLSL ES 3.00, where derivatives are core: the same statements and the same arithmetic, only the words of the dialect changed. Every other shader
 * is compiled as written.
 */

/** Words free in GLSL ES 1.00 but reserved in 3.00, renamed where a shader uses them as names (Phaser's `vec4 sample`, `vec4 texture`). */
const RESERVED_3 = ['sample', 'patch', 'subroutine', 'coherent', 'resource', 'atomic_uint', 'noperspective', 'readonly', 'writeonly', 'restrict', 'partition', 'active', 'common', 'smooth', 'flat', 'centroid', 'layout', 'filter', 'uint', 'uvec2', 'uvec3', 'uvec4'];

/** A uniform, attribute or varying is looked up by its name from the outside (Phaser's program wrapper): one named by a renamed word is refused, not silently renamed. */
function interfaceNames(src: string): string[] {
  return [...src.matchAll(/\b(?:uniform|attribute|varying)\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+(\w+)/g)].map((m) => m[1]!);
}

/** The fragment shader's colour output in 3.00, standing in for gl_FragColor. */
export const FRAG_OUT = 'glsl3_FragColor';

/** One GLSL ES 1.00 source as GLSL ES 3.00 (`vertex` for a vertex shader). */
export function toGlsl3(src: string, vertex: boolean): string {
  if (/^\s*#version\s+300\s+es/.test(src)) return src;
  // the version line must be the first: an old one goes, the derivatives' extension line goes (core in 3.00)
  const bad = interfaceNames(src).filter((n) => n === 'texture' || RESERVED_3.includes(n));
  if (bad.length) throw new Error(`glsl3: a shader's outside name is a word GLSL ES 3.00 reserves (${bad.join(', ')}): renaming it would hide it from the program's lookups`);
  let s = src.replace(/^[ \t]*#version[^\n]*\n?/m, '').replace(/^[ \t]*#extension\s+GL_OES_standard_derivatives[^\n]*\n?/gm, '');
  for (const w of RESERVED_3) s = s.replace(new RegExp(`\\b${w}\\b`, 'g'), `${w}_`);
  // `texture` used as a name (not called) would hide 3.00's texture(): renamed before the 1.00 calls take that name
  s = s.replace(/\btexture\b(?!\s*\()/g, 'texture_');
  s = s.replace(/\btexture2D(Lod)?\s*\(/g, (_m, lod: string | undefined) => (lod ? 'textureLod(' : 'texture('));
  s = s.replace(/\btextureCube(Lod)?\s*\(/g, (_m, lod: string | undefined) => (lod ? 'textureLod(' : 'texture('));
  s = s.replace(/\btexture2D(Proj)\s*\(/g, 'textureProj(');
  if (vertex) {
    s = s.replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, 'out');
  } else {
    s = s.replace(/\bvarying\b/g, 'in');
    s = s.replace(/\bgl_FragColor\b/g, FRAG_OUT).replace(/\bgl_FragData\s*\[\s*0\s*\]/g, FRAG_OUT);
    if (s.includes(FRAG_OUT)) s = `out mediump vec4 ${FRAG_OUT};\n${s}`;
  }
  return `#version 300 es\n${s}`;
}

/** Whether a GLSL ES 1.00 source takes derivatives (the one feature WebGL2 does not give a 1.00 shader). */
export function needsGlsl3(src: string): boolean {
  return !/^\s*#version\s+300\s+es/.test(src) && /GL_OES_standard_derivatives|\b(dFdx|dFdy|fwidth)\s*\(/.test(src);
}

/**
 * Makes `gl` say in 3.00 (toGlsl3) only the shaders that need it: a fragment shader that takes derivatives, and the vertex shader it is linked with (a program's
 * two shaders must speak one version). Every other shader stays as written, so what it draws cannot change.
 */
export function speakGlsl3(gl: WebGL2RenderingContext): void {
  const source = gl.shaderSource.bind(gl);
  const compile = gl.compileShader.bind(gl);
  const link = gl.linkProgram.bind(gl);
  const said = new WeakMap<WebGLShader, { src: string; three: boolean }>();
  gl.shaderSource = (shader: WebGLShader, src: string) => {
    const three = needsGlsl3(src);
    said.set(shader, { src, three });
    source(shader, three ? toGlsl3(src, gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.VERTEX_SHADER) : src);
  };
  gl.linkProgram = (program: WebGLProgram) => {
    const shaders = gl.getAttachedShaders(program) ?? [];
    if (shaders.some((s) => said.get(s)?.three))
      for (const s of shaders) {
        const w = said.get(s);
        if (!w || w.three) continue;
        said.set(s, { src: w.src, three: true });
        source(s, toGlsl3(w.src, gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER));
        compile(s);
      }
    link(program);
  };
}
