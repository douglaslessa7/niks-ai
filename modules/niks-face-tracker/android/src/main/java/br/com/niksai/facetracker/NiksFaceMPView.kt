package br.com.niksai.facetracker

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Region
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import androidx.camera.camera2.interop.Camera2Interop
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.atan2
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sqrt

// ── Scan com o MediaPipe Face Landmarker (Android) ────────────────────────────────
// Tradução de `ios/NiksFaceMPView.swift` — ler o cabeçalho de lá: o que a view faz é o mesmo.
//   • câmera frontal (CameraX) em 1080×1920 em pé; o quadro é ESPELHADO e posto em pé aqui
//     (no iPhone a conexão da câmera já entrega assim) e é esse quadro que vai ao MediaPipe,
//     à textura da tela e (desespelhado) à foto;
//   • malha: mesma grade, mesmas fórmulas e constantes, desenhada em OpenGL ES (`MPRenderer`);
//   • fundo desfocado ao vivo com o furo do oval (`BlurHole`), mesma técnica (quadro reduzido a
//     80 px + gaussiana 1,6);
//   • `onFace` no MESMO formato `FaceFrame` (coordenadas em dp, que são os "pontos" do JS);
//   • luz: o BrightnessValue (APEX) que o iPhone põe no EXIF é calculado aqui da exposição do
//     quadro (abertura, tempo e ISO), na mesma escala;
//   • `takePhoto`: foto do QUADRO AO VIVO, sem som, em pé e SEM espelhar, JPEG 0,92.
class NiksFaceMPView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true
  private val onFace by EventDispatcher<Map<String, Any>>()
  private val onReady by EventDispatcher<Map<String, Any>>()

  private val density = resources.displayMetrics.density
  private val main = Handler(Looper.getMainLooper())
  private val grid = MPGrid.shared(context)

  // Câmera.
  private var lifecycle: CamLifecycle? = null
  private var provider: ProcessCameraProvider? = null
  private var analysis: ImageAnalysis? = null
  private val analysisExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  private var landmarker: FaceLandmarker? = null
  private var lastTs = -1L
  @Volatile private var lightValue: Double? = null

  // Quadros (fio da análise).
  private var srcBmp: Bitmap? = null
  private val pool = arrayOfNulls<Bitmap>(3)
  private var poolIdx = 0
  /** Último quadro inteiro (em pé, espelhado): é dele que sai a foto silenciosa. */
  private var latest: Bitmap? = null

  // Desenho.
  private val textureView = TextureView(context)
  private val blur = BlurHole(context)
  private var renderer: MPRenderer? = null
  private val lock = Any()
  private var pendingBmp: Bitmap? = null
  private var pendingPts: FloatArray? = null
  private var shownPts: FloatArray? = null
  private var hasShown = false
  @Volatile private var viewW = 0f   // dp
  @Volatile private var viewH = 0f

  // Malha (constantes herdadas do iPhone).
  @Volatile private var baseAlpha = 0.32f
  @Volatile private var peakAlpha = 0.95f
  private val startTime = SystemClock.uptimeMillis()
  private var faceVisibleSince: Long? = null

  // Eventos e filtro.
  private var lastEmit = 0L
  private var lastBlur = 0L
  private var readySent = false
  private val filter = OneEuro(1.0f, 0.012f, 1.0f)

  init {
    setBackgroundColor(Color.rgb(26, 26, 26))
    textureView.isOpaque = true
    addView(textureView, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    addView(blur, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    textureView.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
      override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
        val g = grid ?: return
        renderer = MPRenderer(g, density * 2f).also { it.start(st, w, h, source) }
      }
      override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) { renderer?.resize(w, h) }
      override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
        renderer?.stop(); renderer = null
        return true
      }
      override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    viewW = w / density
    viewH = h / density
  }

  // ── Ciclo de vida ─────────────────────────────────────────────────────────────

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    start()
  }

  override fun onDetachedFromWindow() {
    stop()
    super.onDetachedFromWindow()
  }

  private fun start() {
    if (lifecycle != null) return
    val owner = CamLifecycle().also { lifecycle = it }
    analysisExecutor.execute {
      if (landmarker == null) landmarker = makeLandmarker(context)
    }
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      val p = try { future.get() } catch (e: Exception) { return@addListener }
      if (lifecycle !== owner) return@addListener
      provider = p
      val a = buildAnalysis()
      analysis = a
      try {
        p.bindToLifecycle(owner, CameraSelector.DEFAULT_FRONT_CAMERA, a)
        owner.resume()
      } catch (e: Exception) {
        Log.w(TAG, "câmera não abriu", e)
      }
    }, ContextCompat.getMainExecutor(context))
  }

  private fun stop() {
    val owner = lifecycle ?: return
    lifecycle = null
    analysis?.let { a -> provider?.unbind(a) }
    analysis = null
    owner.destroy()
    analysisExecutor.execute {
      landmarker?.close(); landmarker = null
      lastTs = -1L
      filter.reset()
    }
  }

  @SuppressLint("UnsafeOptInUsageError")
  @OptIn(ExperimentalCamera2Interop::class)
  private fun buildAnalysis(): ImageAnalysis {
    // 1080×1920 em pé (o sensor fala em paisagem: 1920×1080): é esse quadro que vai à IA.
    val selector = ResolutionSelector.Builder()
      .setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
      .setResolutionStrategy(ResolutionStrategy(Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
      .build()
    val builder = ImageAnalysis.Builder()
      .setResolutionSelector(selector)
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
    // Luz da cena: a exposição de cada quadro vira o BrightnessValue (APEX) do EXIF do iPhone.
    Camera2Interop.Extender(builder).setSessionCaptureCallback(object : CameraCaptureSession.CaptureCallback() {
      override fun onCaptureCompleted(session: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
        lightValue = brightnessValue(result)
      }
    })
    return builder.build().also { it.setAnalyzer(analysisExecutor) { image -> onFrame(image) } }
  }

  // ── Props ─────────────────────────────────────────────────────────────────────

  fun setHole(value: List<Double>) {
    blur.hole = if (value.size == 4) RectF(
      (value[0] * density).toFloat(), (value[1] * density).toFloat(),
      ((value[0] + value[2]) * density).toFloat(), ((value[1] + value[3]) * density).toFloat(),
    ) else null
    blur.invalidate()
  }

  fun setDim(value: Double) { blur.dim = value.coerceIn(0.0, 1.0).toFloat(); blur.invalidate() }
  fun setMeshBase(value: Double) { baseAlpha = value.coerceIn(0.0, 1.0).toFloat() }
  fun setMeshPeak(value: Double) { peakAlpha = value.coerceIn(0.0, 1.0).toFloat() }

  // ── Quadros ───────────────────────────────────────────────────────────────────

  private fun onFrame(image: ImageProxy) {
    try {
      val frame = uprightMirrored(image) ?: return
      latest = frame
      val imgW = frame.width
      val imgH = frame.height
      val W = viewW
      val H = viewH
      if (imgW <= 0 || imgH <= 0 || W <= 0f || H <= 0f) return
      val now = SystemClock.uptimeMillis()
      if (!readySent) {
        readySent = true
        main.post { onReady(mapOf<String, Any>()) }
      }
      if (now - lastBlur >= 50) {
        lastBlur = now
        blur.update(frame)
      }
      val light = lightValue

      // Rosto (modo vídeo: síncrono, o resultado é DESTE quadro).
      var landmarks: FloatArray? = null
      val ts = image.imageInfo.timestamp / 1_000_000L
      val lm = landmarker
      if (lm != null && ts > lastTs) {
        lastTs = ts
        try {
          val result = lm.detectForVideo(BitmapImageBuilder(frame).build(), ts)
          val face = result.faceLandmarks().firstOrNull()
          if (face != null && face.isNotEmpty()) {
            landmarks = FloatArray(face.size * 3).also { out ->
              for (i in face.indices) {
                out[3 * i] = face[i].x(); out[3 * i + 1] = face[i].y(); out[3 * i + 2] = face[i].z()
              }
            }
          }
        } catch (e: Exception) {
          Log.w(TAG, "detecção falhou", e)
        }
      }

      // Quadro → pontos da tela ("cover", como a prévia), em dp.
      var pts: FloatArray? = null
      if (landmarks != null && landmarks.size / 3 >= 468) {
        val scale = max(W / imgW, H / imgH)
        val offX = (W - imgW * scale) / 2
        val offY = (H - imgH * scale) / 2
        val sw = imgW * scale
        val sh = imgH * scale
        val raw = FloatArray(landmarks.size)
        for (i in 0 until landmarks.size / 3) {
          raw[3 * i] = offX + landmarks[3 * i] * sw
          raw[3 * i + 1] = offY + landmarks[3 * i + 1] * sh
          raw[3 * i + 2] = -landmarks[3 * i + 2] * sw   // z do MediaPipe: menor = mais perto
        }
        pts = filter.apply(raw, now / 1000.0)
      } else {
        filter.reset()
      }

      synchronized(lock) { pendingBmp = frame; pendingPts = pts; hasShown = false }

      if (pts != null) {
        if (now - lastEmit >= 1000 / 30) {
          lastEmit = now
          emitFace(pts, W, H, light)
        }
      } else if (now - lastEmit >= 100) {
        lastEmit = now
        val payload = mutableMapOf<String, Any>("detected" to false, "imgW" to W.toDouble(), "imgH" to H.toDouble())
        light?.let { payload["light"] = it }
        main.post { onFace(payload) }
      }
    } finally {
      image.close()
    }
  }

  /** O quadro da câmera em pé e espelhado (o sentido da prévia de selfie), num bitmap reusado. */
  private fun uprightMirrored(image: ImageProxy): Bitmap? {
    val w = image.width
    val h = image.height
    val plane = image.planes.firstOrNull() ?: return null
    val src = srcBmp?.takeIf { it.width == w && it.height == h }
      ?: Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also { srcBmp = it }
    val buf = plane.buffer
    buf.rewind()
    if (plane.rowStride == w * 4) {
      src.copyPixelsFromBuffer(buf)
    } else {
      // Linhas com folga no fim: copia linha a linha.
      val row = ByteArray(w * 4)
      val packed = java.nio.ByteBuffer.allocate(w * h * 4)
      for (y in 0 until h) {
        buf.position(y * plane.rowStride)
        buf.get(row, 0, w * 4)
        packed.put(row)
      }
      packed.rewind()
      src.copyPixelsFromBuffer(packed)
    }
    val rot = image.imageInfo.rotationDegrees
    val outW = if (rot % 180 == 0) w else h
    val outH = if (rot % 180 == 0) h else w
    poolIdx = (poolIdx + 1) % pool.size
    val dst = pool[poolIdx]?.takeIf { it.width == outW && it.height == outH }
      ?: Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888).also { pool[poolIdx] = it }
    val m = Matrix()
    m.postTranslate(-w / 2f, -h / 2f)
    m.postRotate(rot.toFloat())
    m.postScale(-1f, 1f)                 // espelho (frontal), como a prévia
    m.postTranslate(outW / 2f, outH / 2f)
    Canvas(dst).drawBitmap(src, m, null)
    return dst
  }

  // ── Dados do rosto para o JS (mesmo formato do iPhone) ───────────────────────────

  private fun emitFace(p: FloatArray, W: Float, H: Float, light: Double?) {
    fun x(i: Int) = p[3 * i]
    fun y(i: Int) = p[3 * i + 1]
    fun z(i: Int) = p[3 * i + 2]
    var minX = Float.MAX_VALUE; var maxX = -Float.MAX_VALUE
    var minY = Float.MAX_VALUE; var maxY = -Float.MAX_VALUE
    for (i in 0 until 468) {
      minX = min(minX, x(i)); maxX = max(maxX, x(i)); minY = min(minY, y(i)); maxY = max(maxY, y(i))
    }
    val cx = (minX + maxX).toDouble() / 2
    val cy = (minY + maxY).toDouble() / 2
    val w = (maxX - minX).toDouble() * 0.85
    val h = (maxY - minY).toDouble() * 0.85

    // Para onde o rosto aponta, NA TELA (mesma conta do iPhone). Eixos: x direita, y CIMA, z câmera.
    fun s(i: Int) = doubleArrayOf(x(i).toDouble(), -y(i).toDouble(), z(i).toDouble())
    val r454 = s(454); val r234 = s(234); val r10 = s(10); val r152 = s(152)
    val right = doubleArrayOf(r454[0] - r234[0], r454[1] - r234[1], r454[2] - r234[2])
    val up = doubleArrayOf(r10[0] - r152[0], r10[1] - r152[1], r10[2] - r152[2])
    var nx = right[1] * up[2] - right[2] * up[1]
    var ny = right[2] * up[0] - right[0] * up[2]
    var nz = right[0] * up[1] - right[1] * up[0]
    val nl = sqrt(nx * nx + ny * ny + nz * nz)
    if (nl > 0) { nx /= nl; ny /= nl; nz /= nl }
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz }
    val theta = acos(nz.coerceIn(-1.0, 1.0))
    val vx = nx
    val vy = -ny
    val len = hypot(vx, vy)
    val yawS = if (len > 1e-4) theta * vx / len else 0.0
    val pitchDown = if (len > 1e-4) theta * vy / len else 0.0
    var roll = atan2((y(263) - y(33)).toDouble(), (x(263) - x(33)).toDouble())
    if (roll > Math.PI / 2) roll -= Math.PI else if (roll < -Math.PI / 2) roll += Math.PI

    val payload = mutableMapOf<String, Any>(
      "detected" to true,
      "x" to (cx - w / 2) / W, "y" to (cy - h / 2) / H,
      "w" to w / W, "h" to h / H,
      "imgW" to W.toDouble(), "imgH" to H.toDouble(),
      "yaw" to yawS, "pitch" to pitchDown, "roll" to roll,
      "nose" to 0.32 * yawS,
    )
    light?.let { payload["light"] = it }
    main.post { onFace(payload) }
  }

  // ── Malha (fio do GL) ─────────────────────────────────────────────────────────

  private val source = object : MPRenderer.Source {
    override fun takeFrame(): Bitmap? = synchronized(lock) {
      if (hasShown) return null
      hasShown = true
      shownPts = pendingPts
      pendingBmp
    }

    override fun mesh(): MPRenderer.Mesh? {
      val g = grid ?: return null
      val pts = shownPts
      val now = SystemClock.uptimeMillis()
      if (pts == null) { faceVisibleSince = null; return null }
      val since = faceVisibleSince ?: now.also { faceVisibleSince = it }
      val fadeIn = min(1f, (now - since) / 250f)
      return buildMesh(pts, g, (now - startTime).toFloat(), fadeIn)
    }

    override fun viewSizeDp() = Pair(viewW, viewH)
  }

  private fun buildMesh(p: FloatArray, g: MPGrid, t: Float, opacity: Float): MPRenderer.Mesh {
    val n = g.count
    val span = max(0.001f, g.maxY - g.minY)
    val cyc = (t % (2 * SWEEP_MS)) / SWEEP_MS
    val scanY = g.maxY - ease(if (cyc < 1) cyc else 2 - cyc) * span
    val band = 0.3f
    val base = baseAlpha
    val peak = peakAlpha

    val verts = FloatArray(n * 4)
    val glints = ArrayList<Short>()
    for (i in 0 until n) {
      val a = g.i0[i]; val b = g.i1[i]; val c = g.i2[i]
      val qx = p[3 * a] * g.w0[i] + p[3 * b] * g.w1[i] + p[3 * c] * g.w2[i]
      val qy = p[3 * a + 1] * g.w0[i] + p[3 * b + 1] * g.w1[i] + p[3 * c + 1] * g.w2[i]
      val qz = p[3 * a + 2] * g.w0[i] + p[3 * b + 2] * g.w1[i] + p[3 * c + 2] * g.w2[i]
      val y = g.nodeY[i]
      val age = sinceScan((g.maxY - y) / span, t)
      val trail = if (age.isInfinite()) 0f else exp(-age / TRAIL_MS)
      val d = (y - scanY) / band
      val glow = 0.5f * exp(-d * d)
      val alpha = min(1f, (base + (peak - base) * trail + glow) * g.fade[i] * opacity)
      verts[4 * i] = qx; verts[4 * i + 1] = qy; verts[4 * i + 2] = qz; verts[4 * i + 3] = alpha
      if (g.glint[i] && trail > 0.4f && g.fade[i] > 0.5f) glints.add(i.toShort())
    }

    // Linha de scan: o corte da grade pela altura `scanY` do rosto.
    val scan = ArrayList<Float>()
    var k = 0
    val pairs = intArrayOf(0, 1, 1, 2, 2, 0)
    while (k + 2 < g.cells.size) {
      val ids = intArrayOf(g.cells[k], g.cells[k + 1], g.cells[k + 2])
      k += 3
      val cut = ArrayList<Float>(8)
      for (e in 0 until 3) {
        val ia = ids[pairs[2 * e]]; val ib = ids[pairs[2 * e + 1]]
        val ya = g.nodeY[ia] - scanY
        val yb = g.nodeY[ib] - scanY
        if ((ya < 0) != (yb < 0)) {
          val f = ya / (ya - yb)
          for (c in 0 until 3) cut.add(verts[4 * ia + c] + (verts[4 * ib + c] - verts[4 * ia + c]) * f)
          val fd = g.fade[ia] + (g.fade[ib] - g.fade[ia]) * f
          cut.add(min(1f, fd * opacity))
        }
      }
      if (cut.size == 8) scan.addAll(cut)
    }

    // Oclusor: o rosto (468 pontos) um pouco PARA TRÁS na direção da câmera.
    val faceW = abs(p[3 * 454] - p[3 * 234])
    val back = max(1f, 0.012f * faceW)
    val occ = FloatArray(468 * 4)
    for (i in 0 until 468) {
      occ[4 * i] = p[3 * i]; occ[4 * i + 1] = p[3 * i + 1]; occ[4 * i + 2] = p[3 * i + 2] - back; occ[4 * i + 3] = 0f
    }
    return MPRenderer.Mesh(verts, glints.toShortArray(), scan.toFloatArray(), occ)
  }

  // ── Foto ──────────────────────────────────────────────────────────────────────

  /** Foto do último quadro ao vivo: em pé, SEM espelhar e sem som. → { uri, width, height } */
  fun takePhoto(promise: Promise) {
    analysisExecutor.execute {
      val frame = latest
      if (frame == null) {
        promise.reject("E_MP_PHOTO", "Sem quadro da câmera", null)
        return@execute
      }
      try {
        val m = Matrix().apply { postScale(-1f, 1f, frame.width / 2f, frame.height / 2f) }
        val out = Bitmap.createBitmap(frame, 0, 0, frame.width, frame.height, m, false)
        val file = File(context.cacheDir, "niks-mp-${UUID.randomUUID()}.jpg")
        FileOutputStream(file).use { out.compress(Bitmap.CompressFormat.JPEG, 92, it) }
        promise.resolve(mapOf("uri" to "file://${file.absolutePath}", "width" to out.width, "height" to out.height))
        out.recycle()
      } catch (e: Exception) {
        promise.reject("E_MP_PHOTO", "Falha ao gerar a foto", e)
      }
    }
  }

  // ── Fundo desfocado com o furo do oval ───────────────────────────────────────────

  private class BlurHole(context: Context) : View(context) {
    var hole: RectF? = null
    var dim = 0.35f
    @Volatile private var image: Bitmap? = null
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val dimPaint = Paint().apply { color = Color.BLACK }
    private val path = Path()

    /** Quadro reduzido a 80 px de largura + gaussiana mínima (a perda de resolução É o desfoque). */
    fun update(frame: Bitmap) {
      val w = DOWNSCALE_W
      val h = max(1, (frame.height * w.toFloat() / frame.width).toInt())
      val small = Bitmap.createScaledBitmap(frame, w, h, true)
      gaussian(small, 1.6f)
      image = small
      postInvalidate()
    }

    override fun onDraw(canvas: Canvas) {
      canvas.save()
      hole?.let { r ->
        path.reset(); path.addOval(r, Path.Direction.CW)
        if (Build.VERSION.SDK_INT >= 26) canvas.clipOutPath(path)
        else @Suppress("DEPRECATION") canvas.clipPath(path, Region.Op.DIFFERENCE)
      }
      canvas.drawColor(Color.rgb(26, 26, 26))
      image?.let { img ->
        // "Aspect fill", como o `resizeAspectFill` da camada do iPhone.
        val s = max(width.toFloat() / img.width, height.toFloat() / img.height)
        val dw = img.width * s
        val dh = img.height * s
        val l = (width - dw) / 2
        val t = (height - dh) / 2
        canvas.drawBitmap(img, null, RectF(l, t, l + dw, t + dh), paint)
      }
      dimPaint.alpha = (dim * 255).toInt()
      canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), dimPaint)
      canvas.restore()
    }

    companion object {
      private const val DOWNSCALE_W = 80

      /** Gaussiana separável com borda repetida (o `clampedToExtent` do iPhone). */
      fun gaussian(bmp: Bitmap, sigma: Float) {
        val w = bmp.width; val h = bmp.height
        val r = kotlin.math.ceil(3 * sigma).toInt()
        val k = FloatArray(2 * r + 1) { i -> exp(-((i - r).toFloat().pow(2)) / (2 * sigma * sigma)) }
        val sum = k.sum(); for (i in k.indices) k[i] /= sum
        val px = IntArray(w * h); bmp.getPixels(px, 0, w, 0, 0, w, h)
        val tmp = IntArray(w * h)
        fun pass(src: IntArray, dst: IntArray, horizontal: Boolean) {
          for (y in 0 until h) for (x in 0 until w) {
            var rr = 0f; var gg = 0f; var bb = 0f
            for (j in -r..r) {
              val xx = if (horizontal) (x + j).coerceIn(0, w - 1) else x
              val yy = if (horizontal) y else (y + j).coerceIn(0, h - 1)
              val c = src[yy * w + xx]; val f = k[j + r]
              rr += ((c shr 16) and 0xff) * f; gg += ((c shr 8) and 0xff) * f; bb += (c and 0xff) * f
            }
            dst[y * w + x] = (0xff shl 24) or (rr.toInt() shl 16) or (gg.toInt() shl 8) or bb.toInt()
          }
        }
        pass(px, tmp, true); pass(tmp, px, false)
        bmp.setPixels(px, 0, w, 0, 0, w, h)
      }
    }
  }

  /** LifecycleOwner só desta view: a câmera liga e desliga com ela. */
  private class CamLifecycle : LifecycleOwner {
    private val registry = LifecycleRegistry(this).apply { currentState = Lifecycle.State.CREATED }
    override fun getLifecycle(): Lifecycle = registry
    fun resume() { registry.currentState = Lifecycle.State.RESUMED }
    fun destroy() { registry.currentState = Lifecycle.State.DESTROYED }
  }

  companion object {
    private const val TAG = "niks-mp"
    private const val SWEEP_MS = 2600f
    private const val TRAIL_MS = 520f

    private fun ease(u: Float) = if (u < 0.5f) 2 * u * u else 1 - (-2 * u + 2).pow(2) / 2
    private fun easeInv(q: Float) = if (q < 0.5f) sqrt(q / 2) else 1 - sqrt((1 - q) / 2)

    /** Há quanto tempo (ms) a linha de scan passou pela altura `q` (0 = topo, 1 = queixo). */
    private fun sinceScan(q: Float, t: Float): Float {
      val half = (t / SWEEP_MS).toInt()
      val tau = (t % SWEEP_MS) / SWEEP_MS
      val down = half % 2 == 0
      val pos = if (down) ease(tau) else 1 - ease(tau)
      val passedNow = if (down) q <= pos else q >= pos
      if (passedNow) return (tau - easeInv(if (down) q else 1 - q)) * SWEEP_MS
      if (half == 0) return Float.POSITIVE_INFINITY
      return (tau + 1 - easeInv(if (down) 1 - q else q)) * SWEEP_MS
    }

    /** BrightnessValue (APEX) da exposição do quadro: Bv = Av + Tv − Sv (a escala do EXIF do iPhone). */
    fun brightnessValue(r: CaptureResult): Double? {
      val t = r.get(CaptureResult.SENSOR_EXPOSURE_TIME) ?: return null      // ns
      val iso = r.get(CaptureResult.SENSOR_SENSITIVITY) ?: return null
      val n = r.get(CaptureResult.LENS_APERTURE) ?: return null
      if (t <= 0 || iso <= 0 || n <= 0f) return null
      val av = 2 * ln(n.toDouble()) / ln(2.0)
      val tv = -ln(t / 1e9) / ln(2.0)
      val sv = ln(iso / 3.125) / ln(2.0)
      return av + tv - sv
    }

    fun makeLandmarker(context: Context, mode: RunningMode = RunningMode.VIDEO): FaceLandmarker? {
      for (delegate in listOf(Delegate.GPU, Delegate.CPU)) {
        try {
          val base = BaseOptions.builder().setModelAssetPath(MPGrid.MODEL).setDelegate(delegate).build()
          val options = FaceLandmarker.FaceLandmarkerOptions.builder()
            .setBaseOptions(base)
            .setRunningMode(mode)
            .setNumFaces(1)
            .setMinFaceDetectionConfidence(0.5f)
            .setMinFacePresenceConfidence(0.5f)
            .setMinTrackingConfidence(0.5f)
            .build()
          val lm = FaceLandmarker.createFromOptions(context, options)
          Log.i(TAG, "Face Landmarker pronto (${if (delegate == Delegate.GPU) "GPU" else "CPU"})")
          return lm
        } catch (e: Exception) {
          Log.w(TAG, "Face Landmarker não abriu em $delegate", e)
        }
      }
      return null
    }

    fun isSupported(context: Context): Boolean =
      context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT) &&
        MPGrid.shared(context) != null && MPGrid.hasModel(context)
  }
}
