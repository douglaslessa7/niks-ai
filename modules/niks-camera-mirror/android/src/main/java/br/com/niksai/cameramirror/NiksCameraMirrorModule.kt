package br.com.niksai.cameramirror

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NiksCameraMirrorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NiksCameraMirror")

    View(NiksCameraMirrorView::class) {
      // Escurecimento por cima do blur (0…1). Calibrável do JS, sem build novo.
      Prop("dim") { view: NiksCameraMirrorView, value: Double -> view.setDim(value) }
    }
  }
}
