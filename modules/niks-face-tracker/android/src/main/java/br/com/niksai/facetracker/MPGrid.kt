package br.com.niksai.facetracker

import android.content.Context
import org.json.JSONObject
import kotlin.math.floor
import kotlin.math.sin

// Grade da malha — tradução de `MPGrid` em `ios/NiksFaceMPView.swift`. O arquivo é o MESMO
// do iPhone (`ios/MediaPipe/niks_face_grid.json`, copiado para os assets na compilação).
class MPGrid private constructor(json: JSONObject) {
  val count: Int
  val i0: IntArray
  val i1: IntArray
  val i2: IntArray
  val w0: FloatArray
  val w1: FloatArray
  val w2: FloatArray
  val nodeY: FloatArray
  val fade: FloatArray
  /** Pontos que podem brilhar no rastro (~35%, mesma regra do iPhone). */
  val glint: BooleanArray
  val edges: ShortArray
  val cells: IntArray
  /** Triângulos do Face Landmarker (oclusor). */
  val tris: ShortArray
  val minY: Float
  val maxY: Float

  init {
    val tr = json.getJSONArray("tris")
    val nodeTri = json.getJSONArray("nodeTri")
    val nodeB = json.getJSONArray("nodeB")
    val ny = json.getJSONArray("nodeY")
    val fd = json.getJSONArray("fade")
    val ed = json.getJSONArray("edges")
    val ce = json.getJSONArray("cells")
    tris = ShortArray(tr.length()) { tr.getInt(it).toShort() }
    count = nodeTri.length()
    i0 = IntArray(count); i1 = IntArray(count); i2 = IntArray(count)
    w0 = FloatArray(count); w1 = FloatArray(count); w2 = FloatArray(count)
    for (k in 0 until count) {
      val t = nodeTri.getInt(k) * 3
      i0[k] = tr.getInt(t); i1[k] = tr.getInt(t + 1); i2[k] = tr.getInt(t + 2)
      val b1 = nodeB.getDouble(2 * k).toFloat()
      val b2 = nodeB.getDouble(2 * k + 1).toFloat()
      w0[k] = 1 - b1 - b2; w1[k] = b1; w2[k] = b2
    }
    nodeY = FloatArray(ny.length()) { ny.getDouble(it).toFloat() }
    fade = FloatArray(fd.length()) { fd.getDouble(it).toFloat() }
    glint = BooleanArray(count) { i ->
      // Mesma conta do Swift, em Float (sinf).
      val s = sin(i.toFloat() * 12.9898f) * 43758.5453f
      s - floor(s) < 0.35f
    }
    edges = ShortArray(ed.length()) { ed.getInt(it).toShort() }
    cells = IntArray(ce.length()) { ce.getInt(it) }
    minY = nodeY.minOrNull() ?: -1f
    maxY = nodeY.maxOrNull() ?: 1f
  }

  companion object {
    const val MODEL = "face_landmarker.task"
    private const val GRID = "niks_face_grid.json"
    @Volatile private var cached: MPGrid? = null

    fun shared(context: Context): MPGrid? {
      cached?.let { return it }
      return try {
        val text = context.assets.open(GRID).bufferedReader().use { it.readText() }
        MPGrid(JSONObject(text)).also { cached = it }
      } catch (e: Exception) {
        null
      }
    }

    fun hasModel(context: Context): Boolean =
      try { context.assets.openFd(MODEL).close(); true } catch (e: Exception) {
        try { context.assets.open(MODEL).close(); true } catch (e2: Exception) { false }
      }
  }
}

/** Filtro One Euro por coordenada — tradução de `OneEuro` do Swift (mesmos parâmetros). */
class OneEuro(private val minCutoff: Float, private val beta: Float, private val dCutoff: Float) {
  private var x: FloatArray? = null
  private var dx: FloatArray? = null
  private var last = 0.0

  fun reset() { x = null; dx = null }

  private fun alpha(cutoff: Float, dt: Float): Float {
    val r = 2f * Math.PI.toFloat() * cutoff * dt
    return r / (r + 1f)
  }

  /** `v`: n × 3 valores (x, y, z). Devolve o vetor filtrado (novo array). */
  fun apply(v: FloatArray, t: Double): FloatArray {
    val dt = (t - last).toFloat()
    last = t
    val xs = x
    val dxs = dx
    if (xs == null || dxs == null || xs.size != v.size || dt <= 0f || dt >= 0.5f) {
      x = v.copyOf()
      dx = FloatArray(v.size)
      return v.copyOf()
    }
    val ad = alpha(dCutoff, dt)
    for (i in v.indices) {
      val d = (v[i] - xs[i]) / dt
      dxs[i] = dxs[i] + ad * (d - dxs[i])
      val cutoff = minCutoff + beta * kotlin.math.abs(dxs[i])
      xs[i] = xs[i] + alpha(cutoff, dt) * (v[i] - xs[i])
    }
    return xs.copyOf()
  }
}
