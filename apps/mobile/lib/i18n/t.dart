import 'package:flutter/widgets.dart';

import '../state/language_provider.dart';

export '../state/language_provider.dart' show AppLanguage, LanguageProvider;

/// Picks between an English and a Bangla string, matching the web app's
/// `t(en, bn)` convention. All customer-visible strings are authored in
/// both languages.
typedef Bilingual = String Function(String en, String bn);

/// Extension-free helper used by widgets:
/// `final t = bilingual(context); t('Sign in', 'সাইন ইন করুন')`
Bilingual bilingual(BuildContext context) {
  final language = LanguageProvider.of(context);
  return language == AppLanguage.bn ? (_, String bn) => bn : (String en, _) => en;
}

/// Same selection without a BuildContext, for providers and tests.
String pick(AppLanguage language, String en, String bn) =>
    language == AppLanguage.bn ? bn : en;
