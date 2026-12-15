import ExpoModulesCore
import UIKit

// Compartilhar direto no Stories do Instagram (1.71, "Compartilhar estante").
//
// Como a Meta pede (developers.facebook.com/docs/instagram-platform/sharing-to-stories):
//   1. a imagem vai para a área de transferência com as chaves `com.instagram.sharedSticker.*`,
//      valendo por 5 minutos;
//   2. o app abre `instagram-stories://share?source_application=<App ID da Meta>`.
// Sem o App ID o Instagram recusa. O esquema `instagram-stories` precisa estar em
// `LSApplicationQueriesSchemes` (app.json), senão `canOpenURL` dá sempre falso.
public class NiksInstagramStoriesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NiksInstagramStories")

    // O Instagram está instalado e aceita o esquema?
    AsyncFunction("disponivel") { () -> Bool in
      guard let url = URL(string: "instagram-stories://share") else { return false }
      return UIApplication.shared.canOpenURL(url)
    }.runOnQueue(.main)

    // `modo`: "fundo" = a imagem ocupa o Story inteiro (9:16); "adesivo" = a imagem vai como
    // adesivo no meio, sobre o degradê `topo` → `base` (imagem 4:5).
    AsyncFunction("compartilhar") { (arquivo: String, appId: String, modo: String, topo: String, base: String, promise: Promise) in
      let caminho = arquivo.hasPrefix("file://") ? (URL(string: arquivo)?.path ?? arquivo) : arquivo
      guard let dados = FileManager.default.contents(atPath: caminho) else {
        promise.reject("ARQUIVO", "Imagem não encontrada")
        return
      }
      guard !appId.isEmpty,
            let url = URL(string: "instagram-stories://share?source_application=\(appId)"),
            UIApplication.shared.canOpenURL(url) else {
        promise.resolve(false)
        return
      }
      var item: [String: Any] = [
        "com.instagram.sharedSticker.backgroundTopColor": topo,
        "com.instagram.sharedSticker.backgroundBottomColor": base,
      ]
      if modo == "adesivo" {
        item["com.instagram.sharedSticker.stickerImage"] = dados
      } else {
        item["com.instagram.sharedSticker.backgroundImage"] = dados
      }
      UIPasteboard.general.setItems([item], options: [.expirationDate: Date().addingTimeInterval(300)])
      UIApplication.shared.open(url, options: [:]) { abriu in
        promise.resolve(abriu)
      }
    }.runOnQueue(.main)
  }
}
