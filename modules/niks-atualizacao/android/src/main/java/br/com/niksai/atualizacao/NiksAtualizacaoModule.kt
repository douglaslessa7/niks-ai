package br.com.niksai.atualizacao

import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Versão nova no Google Play? (API oficial de atualização dentro do app.) Só responde em app
// instalado pela loja; no APK de teste ou sem a loja, devolve null e o aviso não aparece.
class NiksAtualizacaoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NiksAtualizacao")

    // → { disponivel, versionCode } ou null (sem resposta da loja)
    AsyncFunction("versaoNaLoja") { promise: Promise ->
      val ctx = appContext.reactContext ?: return@AsyncFunction promise.resolve(null)
      try {
        AppUpdateManagerFactory.create(ctx).appUpdateInfo
          .addOnSuccessListener { info ->
            promise.resolve(mapOf(
              "disponivel" to (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE),
              "versionCode" to info.availableVersionCode(),
            ))
          }
          .addOnFailureListener { promise.resolve(null) }
      } catch (e: Exception) {
        promise.resolve(null)
      }
    }
  }
}
