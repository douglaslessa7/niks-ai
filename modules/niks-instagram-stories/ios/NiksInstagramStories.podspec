Pod::Spec.new do |s|
  s.name           = 'NiksInstagramStories'
  s.version        = '1.0.0'
  s.summary        = 'Compartilhar uma imagem direto no Stories do Instagram'
  s.description    = 'Grava a imagem na area de transferencia com as chaves do Instagram e abre instagram-stories://share com o App ID da Meta (source_application).'
  s.author         = 'NIKS'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
