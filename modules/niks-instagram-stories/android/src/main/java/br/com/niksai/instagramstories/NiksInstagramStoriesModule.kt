package br.com.niksai.instagramstories

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

// Compartilhar direto no Stories do Instagram — versão Android de
// `ios/NiksInstagramStoriesModule.swift`, mesma interface.
//
// Como a Meta pede no Android (developers.facebook.com/docs/instagram-platform/sharing-to-stories):
// Intent `com.instagram.share.ADD_TO_STORY` para o pacote `com.instagram.android`, com o App ID
// da Meta em `source_application` e a imagem por `content://` (FileProvider), com permissão de
// leitura para o Instagram.
//   • "fundo": a imagem ocupa o Story inteiro (dados do Intent);
//   • "adesivo": a imagem vai como adesivo (`interactive_asset_uri`) sobre o degradê
//     `top_background_color` → `bottom_background_color`.
class NiksInstagramStoriesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NiksInstagramStories")

    // O Instagram está instalado e aceita o Intent do Stories?
    AsyncFunction("disponivel") {
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      val intent = Intent(ACAO).setPackage(INSTAGRAM).setType("image/*")
      ctx.packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY).isNotEmpty()
    }

    AsyncFunction("compartilhar") { arquivo: String, appId: String, modo: String, topo: String, base: String ->
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      if (appId.isEmpty()) return@AsyncFunction false
      val caminho = if (arquivo.startsWith("file://")) Uri.parse(arquivo).path ?: arquivo else arquivo
      val origem = File(caminho)
      if (!origem.exists()) throw Exception("Imagem não encontrada")
      // O provider só serve o cache do app: copia para lá se a imagem estiver em outro lugar.
      val f = if (origem.canonicalPath.startsWith(ctx.cacheDir.canonicalPath)) origem
        else File(ctx.cacheDir, "niks-stories-${System.currentTimeMillis()}.png").also { origem.copyTo(it, overwrite = true) }
      val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.niksstories", f)

      val intent = Intent(ACAO).setPackage(INSTAGRAM).putExtra("source_application", appId)
      if (modo == "adesivo") {
        intent.setType("image/*")
        intent.putExtra("interactive_asset_uri", uri)
        intent.putExtra("top_background_color", topo)
        intent.putExtra("bottom_background_color", base)
        activity.grantUriPermission(INSTAGRAM, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      } else {
        intent.setDataAndType(uri, "image/*")
      }
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      if (activity.packageManager.resolveActivity(intent, 0) == null) return@AsyncFunction false
      activity.startActivity(intent)
      true
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
  }

  companion object {
    private const val ACAO = "com.instagram.share.ADD_TO_STORY"
    private const val INSTAGRAM = "com.instagram.android"
  }
}
