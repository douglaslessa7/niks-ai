package br.com.niksai.facetracker

import android.graphics.Bitmap
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES30
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.Choreographer
import android.view.Surface
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.ShortBuffer

// Desenho do scan em OpenGL ES 3 — tradução do `Renderer` (Metal) de `ios/NiksFaceMPView.swift`:
// câmera em "cover", oclusor (só profundidade), malha em linhas de 1 px SOMADAS à imagem,
// brilhos (pontos) e a linha de scan. Superfície e textura em sRGB, como o
// `.bgra8Unorm_srgb` do iPhone: a soma das linhas acontece em espaço linear.
class MPRenderer(private val grid: MPGrid, private val pointPx: Float) {

  class Mesh(
    val nodes: FloatArray,      // n × (x, y, toward, intensidade), x/y em dp
    val glints: ShortArray,
    val scan: FloatArray,       // pares de pontos (segmentos), 4 floats cada
    val occluder: FloatArray,   // 468 × 4
  )

  /** O que desenhar agora. Chamado no fio do GL a cada vsync. */
  interface Source {
    /** Quadro novo (em pé e espelhado) para virar textura, ou null se não mudou. */
    fun takeFrame(): Bitmap?
    /** Malha para o quadro atual (ou null sem rosto). */
    fun mesh(): Mesh?
    /** Tamanho da view em dp. */
    fun viewSizeDp(): Pair<Float, Float>
  }

  private val thread = HandlerThread("niks-mp-gl").apply { start() }
  private val handler = Handler(thread.looper)
  private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
  private var context: EGLContext = EGL14.EGL_NO_CONTEXT
  private var surface: EGLSurface = EGL14.EGL_NO_SURFACE
  private var widthPx = 0
  private var heightPx = 0
  private var running = false
  private var source: Source? = null

  private var bgProgram = 0
  private var lineProgram = 0
  private var pointProgram = 0
  private var texture = 0
  private var texW = 0
  private var texH = 0
  private var uploadBuffer: ByteBuffer? = null

  private val edgeBuf: ShortBuffer = shorts(grid.edges)
  private val triBuf: ShortBuffer = shorts(grid.tris)

  fun start(st: SurfaceTexture, w: Int, h: Int, src: Source) {
    handler.post {
      source = src
      widthPx = w; heightPx = h
      if (!setupEgl(st)) return@post
      setupGl()
      running = true
      Choreographer.getInstance().postFrameCallback(frameCallback)
    }
  }

  fun resize(w: Int, h: Int) { handler.post { widthPx = w; heightPx = h } }

  fun stop() {
    handler.post {
      running = false
      teardown()
    }
    thread.quitSafely()
  }

  private val frameCallback = object : Choreographer.FrameCallback {
    override fun doFrame(frameTimeNanos: Long) {
      if (!running) return
      try { drawFrame() } catch (e: Exception) { Log.w(TAG, "falha ao desenhar", e) }
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  // ── EGL ───────────────────────────────────────────────────────────────────────

  private fun setupEgl(st: SurfaceTexture): Boolean {
    display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    val v = IntArray(2)
    if (!EGL14.eglInitialize(display, v, 0, v, 1)) return false
    val attribs = intArrayOf(
      EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
      EGL14.EGL_DEPTH_SIZE, 24,
      EGL14.EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
      EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
      EGL14.EGL_NONE,
    )
    val configs = arrayOfNulls<EGLConfig>(1)
    val n = IntArray(1)
    if (!EGL14.eglChooseConfig(display, attribs, 0, configs, 0, 1, n, 0) || n[0] == 0) return false
    val config = configs[0]
    context = EGL14.eglCreateContext(
      display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0,
    )
    if (context == EGL14.EGL_NO_CONTEXT) return false
    val win = Surface(st)
    // Superfície sRGB (mistura em espaço linear, como o iPhone). Sem a extensão, superfície comum.
    val exts = EGL14.eglQueryString(display, EGL14.EGL_EXTENSIONS) ?: ""
    val srgb = exts.contains("EGL_KHR_gl_colorspace")
    surface = EGL14.eglCreateWindowSurface(
      display, config, win,
      if (srgb) intArrayOf(EGL_GL_COLORSPACE_KHR, EGL_GL_COLORSPACE_SRGB_KHR, EGL14.EGL_NONE) else intArrayOf(EGL14.EGL_NONE), 0,
    )
    if (surface == EGL14.EGL_NO_SURFACE) {
      surface = EGL14.eglCreateWindowSurface(display, config, win, intArrayOf(EGL14.EGL_NONE), 0)
    }
    if (surface == EGL14.EGL_NO_SURFACE) return false
    return EGL14.eglMakeCurrent(display, surface, surface, context)
  }

  private fun teardown() {
    if (display == EGL14.EGL_NO_DISPLAY) return
    if (texture != 0) GLES30.glDeleteTextures(1, intArrayOf(texture), 0)
    EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
    if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(display, surface)
    if (context != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, context)
    EGL14.eglTerminate(display)
    display = EGL14.EGL_NO_DISPLAY; context = EGL14.EGL_NO_CONTEXT; surface = EGL14.EGL_NO_SURFACE
    texture = 0
  }

  // ── GL ────────────────────────────────────────────────────────────────────────

  private fun setupGl() {
    bgProgram = program(BG_VS, BG_FS)
    lineProgram = program(MESH_VS, LINE_FS)
    pointProgram = program(MESH_VS, POINT_FS)
    val t = IntArray(1)
    GLES30.glGenTextures(1, t, 0)
    texture = t[0]
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE)
    GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
  }

  private fun upload(bmp: Bitmap) {
    val bytes = bmp.byteCount
    val buf = uploadBuffer?.takeIf { it.capacity() >= bytes } ?: ByteBuffer.allocateDirect(bytes).also { uploadBuffer = it }
    buf.clear()
    bmp.copyPixelsToBuffer(buf)
    buf.position(0)
    GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture)
    GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 4)
    if (bmp.width != texW || bmp.height != texH) {
      texW = bmp.width; texH = bmp.height
      GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_SRGB8_ALPHA8, texW, texH, 0, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, buf)
    } else {
      GLES30.glTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, 0, texW, texH, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, buf)
    }
  }

  private fun drawFrame() {
    val src = source ?: return
    if (widthPx <= 0 || heightPx <= 0) return
    src.takeFrame()?.let { upload(it) }
    val (W, H) = src.viewSizeDp()
    if (W <= 0f || H <= 0f) return

    GLES30.glViewport(0, 0, widthPx, heightPx)
    GLES30.glClearColor(0.01f, 0.01f, 0.01f, 1f)
    GLES30.glClearDepthf(1f)
    GLES30.glDepthMask(true)
    GLES30.glColorMask(true, true, true, true)
    GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT or GLES30.GL_DEPTH_BUFFER_BIT)

    // Câmera em "cover" (o quadro já vem em pé e espelhado).
    if (texW > 0 && texH > 0) {
      val scale = maxOf(W / texW, H / texH)
      val sw = texW * scale / W
      val sh = texH * scale / H
      val quad = floats(floatArrayOf(-sw, sh, 0f, 0f, sw, sh, 1f, 0f, -sw, -sh, 0f, 1f, sw, -sh, 1f, 1f))
      GLES30.glDisable(GLES30.GL_DEPTH_TEST)
      GLES30.glDisable(GLES30.GL_BLEND)
      GLES30.glUseProgram(bgProgram)
      GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
      GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture)
      GLES30.glUniform1i(GLES30.glGetUniformLocation(bgProgram, "tex"), 0)
      GLES30.glEnableVertexAttribArray(0)
      GLES30.glVertexAttribPointer(0, 4, GLES30.GL_FLOAT, false, 16, quad)
      GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4)
    }

    val mesh = src.mesh()
    if (mesh != null) {
      // x, y em dp → recorte; profundidade: mais perto da câmera = menor.
      val u = floatArrayOf(2f / W, 2f / H, 1f / 4000f, pointPx)
      GLES30.glEnable(GLES30.GL_DEPTH_TEST)

      // Oclusor: só profundidade.
      GLES30.glUseProgram(lineProgram)
      GLES30.glUniform4fv(GLES30.glGetUniformLocation(lineProgram, "u"), 1, u, 0)
      GLES30.glDisable(GLES30.GL_BLEND)
      GLES30.glColorMask(false, false, false, false)
      GLES30.glDepthMask(true)
      GLES30.glDepthFunc(GLES30.GL_LESS)
      GLES30.glEnableVertexAttribArray(0)
      GLES30.glVertexAttribPointer(0, 4, GLES30.GL_FLOAT, false, 16, floats(mesh.occluder))
      triBuf.position(0)
      GLES30.glDrawElements(GLES30.GL_TRIANGLES, grid.tris.size, GLES30.GL_UNSIGNED_SHORT, triBuf)

      // Linhas somadas à imagem (como o `blendMode = .add`).
      GLES30.glColorMask(true, true, true, true)
      GLES30.glDepthMask(false)
      GLES30.glDepthFunc(GLES30.GL_LEQUAL)
      GLES30.glEnable(GLES30.GL_BLEND)
      GLES30.glBlendEquation(GLES30.GL_FUNC_ADD)
      GLES30.glBlendFuncSeparate(GLES30.GL_ONE, GLES30.GL_ONE, GLES30.GL_ZERO, GLES30.GL_ONE)
      GLES30.glLineWidth(1f)
      val nodes = floats(mesh.nodes)
      GLES30.glVertexAttribPointer(0, 4, GLES30.GL_FLOAT, false, 16, nodes)
      edgeBuf.position(0)
      GLES30.glDrawElements(GLES30.GL_LINES, grid.edges.size, GLES30.GL_UNSIGNED_SHORT, edgeBuf)

      if (mesh.glints.isNotEmpty()) {
        GLES30.glUseProgram(pointProgram)
        GLES30.glUniform4fv(GLES30.glGetUniformLocation(pointProgram, "u"), 1, u, 0)
        GLES30.glVertexAttribPointer(0, 4, GLES30.GL_FLOAT, false, 16, nodes)
        GLES30.glDrawElements(GLES30.GL_POINTS, mesh.glints.size, GLES30.GL_UNSIGNED_SHORT, shorts(mesh.glints))
      }
      if (mesh.scan.isNotEmpty()) {
        GLES30.glUseProgram(lineProgram)
        GLES30.glUniform4fv(GLES30.glGetUniformLocation(lineProgram, "u"), 1, u, 0)
        GLES30.glVertexAttribPointer(0, 4, GLES30.GL_FLOAT, false, 16, floats(mesh.scan))
        GLES30.glDrawArrays(GLES30.GL_LINES, 0, mesh.scan.size / 4)
      }
      GLES30.glDepthMask(true)
    }
    EGL14.eglSwapBuffers(display, surface)
  }

  private fun program(vs: String, fs: String): Int {
    fun shader(type: Int, src: String): Int {
      val s = GLES30.glCreateShader(type)
      GLES30.glShaderSource(s, src)
      GLES30.glCompileShader(s)
      val ok = IntArray(1)
      GLES30.glGetShaderiv(s, GLES30.GL_COMPILE_STATUS, ok, 0)
      if (ok[0] == 0) Log.w(TAG, "shader: " + GLES30.glGetShaderInfoLog(s))
      return s
    }
    val p = GLES30.glCreateProgram()
    GLES30.glAttachShader(p, shader(GLES30.GL_VERTEX_SHADER, vs))
    GLES30.glAttachShader(p, shader(GLES30.GL_FRAGMENT_SHADER, fs))
    GLES30.glBindAttribLocation(p, 0, "a")
    GLES30.glLinkProgram(p)
    return p
  }

  companion object {
    private const val TAG = "niks-mp"
    private const val EGL_OPENGL_ES3_BIT = 0x40
    private const val EGL_GL_COLORSPACE_KHR = 0x309D
    private const val EGL_GL_COLORSPACE_SRGB_KHR = 0x3089

    private fun floats(a: FloatArray): FloatBuffer =
      ByteBuffer.allocateDirect(a.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().apply { put(a); position(0) }

    private fun shorts(a: ShortArray): ShortBuffer =
      ByteBuffer.allocateDirect(a.size * 2).order(ByteOrder.nativeOrder()).asShortBuffer().apply { put(a); position(0) }

    // Mesmos shaders do Metal, em GLSL ES 3.
    private const val BG_VS = """#version 300 es
      layout(location = 0) in vec4 a;
      out vec2 uv;
      void main() { gl_Position = vec4(a.xy, 1.0, 1.0); uv = a.zw; }"""
    private const val BG_FS = """#version 300 es
      precision mediump float;
      in vec2 uv; uniform sampler2D tex; out vec4 o;
      void main() { o = vec4(texture(tex, uv).rgb, 1.0); }"""
    private const val MESH_VS = """#version 300 es
      layout(location = 0) in vec4 a;
      uniform vec4 u;
      out float alpha;
      void main() {
        gl_Position = vec4(a.x * u.x - 1.0, 1.0 - a.y * u.y, 0.5 - a.z * u.z, 1.0);
        alpha = a.w; gl_PointSize = u.w;
      }"""
    private const val LINE_FS = """#version 300 es
      precision mediump float;
      in float alpha; out vec4 o;
      void main() { o = vec4(alpha, alpha, alpha, 1.0); }"""
    private const val POINT_FS = """#version 300 es
      precision mediump float;
      in float alpha; out vec4 o;
      void main() {
        float a = alpha * clamp(1.5 - 2.0 * length(gl_PointCoord - 0.5) * 1.5, 0.0, 1.0);
        o = vec4(a, a, a, 1.0);
      }"""
  }
}
