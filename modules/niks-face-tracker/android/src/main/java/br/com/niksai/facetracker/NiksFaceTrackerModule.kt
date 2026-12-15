package br.com.niksai.facetracker

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.google.android.gms.tasks.Tasks
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.label.ImageLabeling
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

// Funções sobre a FOTO já tirada — mesma interface de `ios/NiksFaceTrackerModule.swift`.
// No iPhone elas usam o Apple Vision; aqui, o MESMO Face Landmarker do scan (modo imagem) e,
// para os acessórios, o ML Kit (rótulos de imagem, no aparelho). Tudo roda no celular: a foto
// não sai dele. A view de rastreio (nível 2 do iPhone, Vision) não existe no Android: sem o
// MediaPipe, a tela cai direto no plano B.
class NiksFaceTrackerModule : Module() {
  private val ctx: Context get() = appContext.reactContext ?: throw IllegalStateException("sem contexto")

  override fun definition() = ModuleDefinition {
    Name("NiksFaceTracker")

    // A foto tem rosto? (segunda garantia, depois da detecção ao vivo)
    AsyncFunction("detectFaceInImage") { uri: String ->
      val bmp = load(uri) ?: return@AsyncFunction false
      face(bmp) != null
    }

    // Pontos do rosto NA FOTO, frações da imagem com origem no topo à esquerda, no formato dos
    // `face_landmarks`: eye_left = olho mais à ESQUERDA da imagem. Mesmas regras do iPhone
    // (centro dos contornos dos olhos e da boca, ponto mais baixo do contorno = queixo, ponto
    // mais baixo da crista do nariz = ponta, testa acima do meio das sobrancelhas).
    AsyncFunction("faceLandmarksInImage") { uri: String ->
      val bmp = load(uri) ?: return@AsyncFunction null
      val lm = face(bmp) ?: return@AsyncFunction null
      val W = bmp.width.toDouble(); val H = bmp.height.toDouble()
      fun pts(idx: IntArray) = idx.map { doubleArrayOf(lm[it].x().toDouble(), lm[it].y().toDouble()) }
      fun mid(p: List<DoubleArray>) = doubleArrayOf(p.sumOf { it[0] } / p.size, p.sumOf { it[1] } / p.size)
      val e1 = mid(pts(LEFT_EYE)); val e2 = mid(pts(RIGHT_EYE))
      val (eyeL, eyeR) = if (e1[0] <= e2[0]) e1 to e2 else e2 to e1
      val mouth = mid(pts(OUTER_LIPS))
      val chin = pts(FACE_OVAL).maxByOrNull { it[1] }!!
      val nose = pts(NOSE_CREST).maxByOrNull { it[1] }!!
      val eyeMid = doubleArrayOf((eyeL[0] + eyeR[0]) / 2, (eyeL[1] + eyeR[1]) / 2)
      val edPx = hypot((eyeR[0] - eyeL[0]) * W, (eyeR[1] - eyeL[1]) * H)
      val brows = pts(LEFT_BROW) + pts(RIGHT_BROW)
      val browMid = if (brows.isNotEmpty()) mid(brows) else doubleArrayOf(eyeMid[0], eyeMid[1] - 0.35 * edPx / H)
      val forehead = doubleArrayOf(browMid[0], browMid[1] - 0.55 * edPx / H)
      fun d(p: DoubleArray) = mapOf("x" to p[0], "y" to p[1])
      mapOf(
        "eye_left" to d(eyeL), "eye_right" to d(eyeR), "nose_tip" to d(nose),
        "mouth_center" to d(mouth), "chin" to d(chin), "forehead" to d(forehead),
      )
    }

    // Acessório no rosto NA FOTO de frente → "glasses", "hat" ou null. Mesmo recorte do iPhone
    // (rosto com folga para cima e para os lados); classificador = ML Kit. O ML Kit não tem
    // rótulo de máscara: "mask" não sai no Android.
    AsyncFunction("detectAccessoryInImage") { uri: String, minConfidence: Double ->
      val bmp = load(uri) ?: return@AsyncFunction null
      val lm = face(bmp) ?: return@AsyncFunction null
      val W = bmp.width.toFloat(); val H = bmp.height.toFloat()
      // Caixa do rosto na escala da caixa do Vision (a borda dos pontos, apertada a 85%).
      var minX = 1f; var maxX = 0f; var minY = 1f; var maxY = 0f
      for (i in 0 until min(468, lm.size)) {
        minX = min(minX, lm[i].x()); maxX = max(maxX, lm[i].x()); minY = min(minY, lm[i].y()); maxY = max(maxY, lm[i].y())
      }
      val cx = (minX + maxX) / 2 * W; val cy = (minY + maxY) / 2 * H
      val fw = (maxX - minX) * W * 0.85f; val fh = (maxY - minY) * H * 0.85f
      val rx = cx - fw / 2; val ry = cy - fh / 2
      val l = max(0f, rx - fw * 0.25f); val t = max(0f, ry - fh * 0.45f)
      val r = min(W, rx - fw * 0.25f + fw * 1.5f); val b = min(H, ry - fh * 0.45f + fh * 1.75f)
      if (r - l < 2 || b - t < 2) return@AsyncFunction null
      val crop = Bitmap.createBitmap(bmp, l.toInt(), t.toInt(), (r - l).toInt(), (b - t).toInt())
      val labeler = ImageLabeling.getClient(ImageLabelerOptions.Builder().setConfidenceThreshold(0.1f).build())
      try {
        val labels = Tasks.await(labeler.process(InputImage.fromBitmap(crop, 0)))
        labels.filter { GROUPS[it.text] != null && it.confidence >= minConfidence }
          .maxByOrNull { it.confidence }
          ?.let { GROUPS[it.text] }
      } finally {
        labeler.close()
      }
    }
  }

  private fun load(uri: String): Bitmap? {
    val path = if (uri.startsWith("file://")) uri.removePrefix("file://") else uri
    return BitmapFactory.decodeFile(path)?.let {
      if (it.config == Bitmap.Config.ARGB_8888) it else it.copy(Bitmap.Config.ARGB_8888, false)
    }
  }

  private fun face(bmp: Bitmap): List<NormalizedLandmark>? = synchronized(Companion) {
    val lm = imageLandmarker ?: NiksFaceMPView.makeLandmarker(ctx, RunningMode.IMAGE).also { imageLandmarker = it }
      ?: return null
    lm.detect(BitmapImageBuilder(bmp).build()).faceLandmarks().firstOrNull()?.takeIf { it.size >= 468 }
  }

  companion object {
    private var imageLandmarker: FaceLandmarker? = null

    // Rótulos do ML Kit → o mesmo grupo do iPhone.
    private val GROUPS = mapOf(
      "Glasses" to "glasses", "Sunglasses" to "glasses", "Goggles" to "glasses",
      "Hat" to "hat", "Cap" to "hat", "Beanie" to "hat", "Helmet" to "hat",
    )

    // Índices do Face Landmarker (mesh do MediaPipe) para as regiões que o Vision dá prontas.
    private val LEFT_EYE = intArrayOf(33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246)
    private val RIGHT_EYE = intArrayOf(263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466)
    private val OUTER_LIPS = intArrayOf(61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185)
    private val FACE_OVAL = intArrayOf(10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109)
    private val NOSE_CREST = intArrayOf(168, 6, 197, 195, 5, 4, 1)
    private val LEFT_BROW = intArrayOf(70, 63, 105, 66, 107, 55, 65, 52, 53, 46)
    private val RIGHT_BROW = intArrayOf(300, 293, 334, 296, 336, 285, 295, 282, 283, 276)
  }
}
