/**
 * Regras de backup do Android que JUNTAM as do expo-secure-store e as da Adapty (15/dez/2026).
 *
 * Por quê: as duas bibliotecas declaram `android:fullBackupContent` e
 * `android:dataExtractionRules` no <application> com XMLs diferentes, e o manifest merger
 * do Gradle falha (`:app:processReleaseMainManifest`). Usar só as regras de uma deixaria
 * os dados da outra entrarem no backup.
 *
 * Por que não a opção `replaceAndroidBackupConfig` do plugin da Adapty: as regras dela
 * excluem SecureStore e Adapty, mas não têm o `<include domain="sharedpref">` do
 * SecureStore. Sem ele, o backup passa a levar TUDO o mais (arquivos e bancos, inclusive o
 * AsyncStorage, onde fica a sessão do Supabase). Aqui o backup continua como hoje (só
 * sharedprefs), sem o SecureStore e sem as preferências da Adapty.
 *
 * Só Android. Grava os dois XMLs em res/xml e aponta o <application> para eles com
 * `tools:replace`, que vence as declarações das bibliotecas na junção do manifesto.
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const BACKUP = 'niks_backup_rules';
const EXTRACAO = 'niks_data_extraction_rules';

const REGRAS = `    <include domain="sharedpref" path="."/>
    <exclude domain="sharedpref" path="SecureStore"/>
    <exclude domain="sharedpref" path="AdaptySDKPrefs.xml"/>`;

const XML_BACKUP = `<?xml version="1.0" encoding="utf-8"?>
<!-- Android 11 e anteriores. Gerado por plugins/withBackupRulesNiks.js. -->
<full-backup-content>
${REGRAS.replace(/^ {4}/gm, '  ')}
</full-backup-content>
`;

const XML_EXTRACAO = `<?xml version="1.0" encoding="utf-8"?>
<!-- Android 12 e posteriores. Gerado por plugins/withBackupRulesNiks.js. -->
<data-extraction-rules>
  <cloud-backup>
${REGRAS}
  </cloud-backup>
  <device-transfer>
${REGRAS}
  </device-transfer>
</data-extraction-rules>
`;

const ATRIBUTOS = ['android:fullBackupContent', 'android:dataExtractionRules'];

function withArquivos(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${BACKUP}.xml`), XML_BACKUP);
      fs.writeFileSync(path.join(dir, `${EXTRACAO}.xml`), XML_EXTRACAO);
      return cfg;
    },
  ]);
}

function withManifesto(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:fullBackupContent'] = `@xml/${BACKUP}`;
    app.$['android:dataExtractionRules'] = `@xml/${EXTRACAO}`;
    const atuais = (app.$['tools:replace'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    app.$['tools:replace'] = [...new Set([...atuais, ...ATRIBUTOS])].join(',');
    return cfg;
  });
}

module.exports = function withBackupRulesNiks(config) {
  return withManifesto(withArquivos(config));
};
