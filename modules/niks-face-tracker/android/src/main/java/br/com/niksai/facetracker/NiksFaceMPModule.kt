package br.com.niksai.facetracker

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Scan com o MediaPipe Face Landmarker (Android). Mesma interface de `ios/NiksFaceMPModule.swift`.
class NiksFaceMPModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NiksFaceMP")

    // Câmera frontal + modelo e grade no app.
    Function("isSupported") {
      val ctx = appContext.reactContext ?: return@Function false
      NiksFaceMPView.isSupported(ctx)
    }

    View(NiksFaceMPView::class) {
      Events("onFace", "onReady")

      // Furo do oval no fundo desfocado: [x, y, largura, altura] em dp.
      Prop("hole") { view: NiksFaceMPView, value: List<Double> -> view.setHole(value) }
      // Escurecimento por cima do desfoque (0…1).
      Prop("dim") { view: NiksFaceMPView, value: Double -> view.setDim(value) }
      // Intensidade da malha em repouso e logo atrás da linha de scan (0…1).
      Prop("meshBase") { view: NiksFaceMPView, value: Double -> view.setMeshBase(value) }
      Prop("meshPeak") { view: NiksFaceMPView, value: Double -> view.setMeshPeak(value) }

      // Foto do quadro ao vivo: sem som, em pé, sem espelhar. → { uri, width, height }
      AsyncFunction("takePhoto") { view: NiksFaceMPView, promise: Promise -> view.takePhoto(promise) }
    }
  }
}
