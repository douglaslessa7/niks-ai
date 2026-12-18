package br.com.niksai.cameramirror

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import androidx.camera.view.PreviewView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// ── Espelho da câmera (Android) ───────────────────────────────────────────────
// Versão Android de `ios/NiksCameraMirrorView.swift`: fundo AO VIVO, borrado, da MESMA câmera
// que o `<CameraView>` da tela já mostra (células vazias da grade de `share-capture`).
//
// ⚠️ POR QUE NÃO ABRIR A CÂMERA AQUI. O expo-camera usa o CameraX, que só deixa um dono ativo
// por câmera: ligar uma segunda desligaria a prévia da tela (no iPhone o problema é o mesmo,
// com a sessão do AVFoundation). Em vez disso, lemos a imagem da `PreviewView` do próprio
// expo-camera (`getBitmap()`), que já vem em pé e espelhada como a tela mostra.
//
// Mesmos números do iPhone: ~12 quadros por segundo, quadro reduzido a 80 px de largura (a
// redução É o desfoque) com uma gaussiana mínima (σ 1,4), esticado em "aspect fill". Por cima,
// o equivalente do `UIBlurEffect(.dark)` (um véu escuro) e o `dim` do JS.
class NiksCameraMirrorView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var dim = 0f
  private var frame: Bitmap? = null
  private var small: Bitmap? = null
  private var preview: PreviewView? = null
  private var rodando = false
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
  private val src = Rect()
  private val dst = Rect()

  init {
    setWillNotDraw(false)
    // Mesmo cinza do placeholder do JS: se nada der certo, fica o visual antigo.
    setBackgroundColor(Color.rgb(27, 27, 29))
    isClickable = false
    isFocusable = false
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
  }

  fun setDim(v: Double) { dim = v.toFloat().coerceIn(0f, 1f); invalidate() }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    rodando = true
    postDelayed(tick, INTERVALO_MS)
  }

  override fun onDetachedFromWindow() {
    rodando = false
    removeCallbacks(tick)
    preview = null
    super.onDetachedFromWindow()
  }

  private val tick = object : Runnable {
    override fun run() {
      if (!rodando) return
      try { capturar() } catch (_: Throwable) {}
      postDelayed(this, INTERVALO_MS)
    }
  }

  private fun capturar() {
    val pv = preview?.takeIf { it.isAttachedToWindow } ?: acharPreview(rootView)?.also { preview = it } ?: return
    val bmp = pv.bitmap ?: return
    if (bmp.width <= 0 || bmp.height <= 0) return
    val w = LARGURA
    val h = max(1, (bmp.height.toFloat() * w / bmp.width).roundToInt())
    val reduzido = Bitmap.createScaledBitmap(bmp, w, h, true)
    if (reduzido !== bmp) bmp.recycle()
    small?.recycle()
    small = desfocar(reduzido, 1.4f)
    if (small !== reduzido) reduzido.recycle()
    invalidate()
  }

  private fun acharPreview(v: View): PreviewView? {
    if (v is PreviewView) return v
    if (v is ViewGroup) for (i in 0 until v.childCount) acharPreview(v.getChildAt(i))?.let { return it }
    return null
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val b = small ?: return
    // "aspect fill" (contentsGravity = .resizeAspectFill)
    val escala = max(width.toFloat() / b.width, height.toFloat() / b.height)
    val sw = (width / escala).roundToInt().coerceAtMost(b.width)
    val sh = (height / escala).roundToInt().coerceAtMost(b.height)
    val sx = (b.width - sw) / 2; val sy = (b.height - sh) / 2
    src.set(sx, sy, sx + sw, sy + sh)
    dst.set(0, 0, width, height)
    canvas.drawBitmap(b, src, dst, paint)
    canvas.drawColor(Color.argb((VEU_ESCURO * 255).roundToInt(), 16, 16, 18))
    if (dim > 0f) canvas.drawColor(Color.argb((dim * 255).roundToInt(), 0, 0, 0))
  }

  // Gaussiana separável num bitmap pequeno (80 px): barato na CPU.
  private fun desfocar(b: Bitmap, sigma: Float): Bitmap {
    val w = b.width; val h = b.height
    val r = max(1, (sigma * 3).roundToInt())
    val k = FloatArray(2 * r + 1) { val x = (it - r).toFloat(); exp(-(x * x) / (2 * sigma * sigma)) }
    val soma = k.sum(); for (i in k.indices) k[i] /= soma
    val px = IntArray(w * h); b.getPixels(px, 0, w, 0, 0, w, h)
    val tmp = IntArray(w * h)
    fun passo(entrada: IntArray, saida: IntArray, horizontal: Boolean) {
      for (y in 0 until h) for (x in 0 until w) {
        var rr = 0f; var gg = 0f; var bb = 0f
        for (i in -r..r) {
          val xx = if (horizontal) min(w - 1, max(0, x + i)) else x
          val yy = if (horizontal) y else min(h - 1, max(0, y + i))
          val c = entrada[yy * w + xx]; val f = k[i + r]
          rr += Color.red(c) * f; gg += Color.green(c) * f; bb += Color.blue(c) * f
        }
        saida[y * w + x] = Color.rgb(rr.roundToInt(), gg.roundToInt(), bb.roundToInt())
      }
    }
    passo(px, tmp, true); passo(tmp, px, false)
    return Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888)
  }

  companion object {
    private const val INTERVALO_MS = 83L // ~12 quadros por segundo
    private const val LARGURA = 80
    // Véu do `UIBlurEffect(.dark)` do iPhone (aproximado; conferir lado a lado).
    private const val VEU_ESCURO = 0.45f
  }
}
