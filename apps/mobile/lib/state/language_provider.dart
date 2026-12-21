import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The app's two supported languages, mirroring the web's en/bn toggle.
enum AppLanguage { en, bn }

/// Language preference, persisted under the same key the web app uses
/// (`bcarz-language`) so behaviour stays familiar. Accessible synchronously
/// via [LanguageProvider.of] — it sits above MaterialApp so every widget,
/// including non-Riverpod leaves like Intl helpers, can read it.
class LanguageProvider extends InheritedWidget {
  const LanguageProvider({
    super.key,
    required this.language,
    required this.setLanguage,
    required super.child,
  });

  final AppLanguage language;
  final ValueChanged<AppLanguage> setLanguage;

  static AppLanguage of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<LanguageProvider>()?.language ??
      AppLanguage.en;

  static ValueChanged<AppLanguage> setterOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<LanguageProvider>()?.setLanguage ??
      (_) {};

  @override
  bool updateShouldNotify(LanguageProvider oldWidget) => oldWidget.language != language;
}

/// Loads the persisted language (defaulting to English) and writes updates.
Future<AppLanguage> loadLanguage() async {
  final prefs = await SharedPreferences.getInstance();
  return prefs.getString('bcarz-language') == 'bn' ? AppLanguage.bn : AppLanguage.en;
}

Future<void> saveLanguage(AppLanguage language) async {
  final prefs = await SharedPreferences.getInstance();
  await prefs.setString('bcarz-language', language == AppLanguage.bn ? 'bn' : 'en');
}
