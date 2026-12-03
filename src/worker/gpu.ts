// Whether WebGL here runs on a real graphics processor. Browsers without one (headless Chromium,
// some virtual machines) fall back to a software rasteriser, on which the melody model is far
// too slow to offer.

/** Renderer names of the software WebGL implementations browsers fall back to. */
const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i;

/** True when a WebGL renderer string names a software implementation. */
export function isSoftwareRenderer(renderer: string): boolean {
  return SOFTWARE_RENDERERS.test(renderer);
}

/**
 * The WebGL 2 renderer string in this scope (window or worker), unmasked where the browser
 * allows it, or undefined when WebGL 2 is not available at all.
 */
export function webglRenderer(): string | undefined {
  if (typeof OffscreenCanvas === 'undefined') return undefined;
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
  if (!gl) return undefined;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer: unknown = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return typeof renderer === 'string' ? renderer : '';
}
