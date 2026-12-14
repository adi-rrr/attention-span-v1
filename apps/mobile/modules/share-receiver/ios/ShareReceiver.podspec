Pod::Spec.new do |s|
  s.name           = 'ShareReceiver'
  s.version        = '1.0.0'
  s.summary        = 'Hands the background share extension its key'
  s.description    = 'Stores the device share key in the app group so the share extension can save without opening the app.'
  s.author         = ''
  s.homepage       = 'https://github.com/adi-rrr/attention-span-v1'
  s.license        = 'MIT'
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.0'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = "**/*.{h,m,swift}"
end
