Pod::Spec.new do |s|
  s.name           = 'CloudBackup'
  s.version        = '1.0.0'
  s.summary        = 'Keeps a copy of the study progress in iCloud key-value storage.'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'N5 Turbo'
  s.homepage       = 'https://guillaumegre.github.io/N5_turbo/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
