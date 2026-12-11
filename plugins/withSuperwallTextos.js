const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('@expo/config-plugins');

/**
 * Textos em português do alerta de COMPRA PENDENTE do SuperwallKit (1.69, aprovados pelo Felipe
 * em 10/dez/2026).
 *
 * ⚠️ POR QUE UM PLUGIN: esse alerta não tem opção no SDK. O SuperwallKit lê o título, o texto e o
 * botão da tradução dele (`Resources/Localizations/<idioma>.lproj/Localizable.strings`, chaves
 * `purchase_pending_title`, `purchase_pending_message` e `alert_action_done`). A tradução que vem
 * no pod fala em "aprovação do seu responsável" (Ask to Buy), o que não serve para quem aprova a
 * compra no app do banco. Este hook reescreve essas três chaves nos `pt*.lproj` do pod a cada
 * `pod install` (os arquivos do pod voltam ao original quando o pod é baixado de novo).
 *
 * `alert_action_done` é o botão de fechar de TODOS os alertas do SDK que não passam um botão
 * próprio: passa de "Concluído" para "OK" em todos eles.
 *
 * O alerta de "Restaurar compra" sem assinatura tem opção no SDK e é traduzido no
 * `SuperwallProvider` (`options.paywalls.restoreFailed`, `app/_layout.tsx`), não aqui.
 *
 * ⚠️ AO SUBIR O SUPERWALLKIT: confira se as chaves ainda existem (o hook só troca o que acha) e
 * se o SDK ganhou opção para esse alerta; se ganhou, apague este plugin.
 */

const HOOK = `
    # >>> niks: textos do SuperwallKit (ver plugins/withSuperwallTextos.js) >>>
    textos_superwall = {
      'purchase_pending_title' => 'Compra aguardando aprovação',
      'purchase_pending_message' => 'Se o seu banco pediu confirmação, aprove no app do banco. Assim que for aprovada, seu acesso é liberado sozinho.',
      'alert_action_done' => 'OK',
    }
    Dir.glob(File.join(installer.sandbox.root.to_s, 'SuperwallKit', '**', 'pt*.lproj', 'Localizable.strings')).each do |arquivo|
      texto = File.read(arquivo, encoding: 'UTF-8')
      textos_superwall.each do |chave, valor|
        texto = texto.gsub(/^"#{chave}" = ".*";$/) { "\\"#{chave}\\" = \\"#{valor}\\";" }
      end
      File.chmod(0644, arquivo)
      File.write(arquivo, texto, encoding: 'UTF-8')
    end
    # <<< niks: textos do SuperwallKit <<<
`;

const MARKER = 'niks: textos do SuperwallKit';

module.exports = (config) =>
  withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      const contents = fs.readFileSync(podfile, 'utf8');

      if (contents.includes(MARKER)) return cfg; // idempotente

      // Entra no COMEÇO do `post_install` (só mexe em arquivos do pod, não depende da ordem).
      const anchor = '  post_install do |installer|\n';
      if (!contents.includes(anchor)) {
        throw new Error(
          '[niks-superwall-textos] não achei o post_install no ios/Podfile — o template do ' +
            'Expo mudou. Ajuste plugins/withSuperwallTextos.js antes de seguir.',
        );
      }

      fs.writeFileSync(podfile, contents.replace(anchor, `${anchor}${HOOK}`));
      return cfg;
    },
  ]);
