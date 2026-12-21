import 'package:material_ui/material_ui.dart';
import 'package:cupertino_ui/cupertino_ui.dart' as cupertino_ui;
import 'package:flutter_localizations/flutter_localizations.dart' show GlobalWidgetsLocalizations;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_native_splash/flutter_native_splash.dart';

import 'i18n/bangla_material_localizations.dart';
import 'state/language_provider.dart';
import 'routing/app_router.dart';
import 'theme/brand_theme.dart';

/// Root widget: owns the language preference (inherited above the router so
/// every screen reads it synchronously) and keeps the native splash until
/// the first frame is ready.
class BcarzApp extends ConsumerStatefulWidget {
  const BcarzApp({super.key});

  @override
  ConsumerState<BcarzApp> createState() => _BcarzAppState();
}

class _BcarzAppState extends ConsumerState<BcarzApp> {
  AppLanguage _language = AppLanguage.en;
  bool _bootstrapped = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      // Keep the native splash until the language loads, then remove it
      // after the first real frame renders.
      _bootstrap();
    });
  }

  @override
  void dispose() {
    super.dispose();
  }

  Future<void> _bootstrap() async {
    _language = await loadLanguage();
    if (mounted) setState(() => _bootstrapped = true);
    FlutterNativeSplash.remove();
  }

  void _setLanguage(AppLanguage language) {
    setState(() => _language = language);
    saveLanguage(language);
  }

  @override
  Widget build(BuildContext context) {
    final router = ref.watch(routerProvider);
    return LanguageProvider(
      language: _language,
      setLanguage: _setLanguage,
      child: MaterialApp.router(
        title: 'bCarz',
        debugShowCheckedModeBanner: false,
        theme: BrandTheme.light(),
        darkTheme: BrandTheme.dark(),
        themeMode: ThemeMode.system,
        locale: _language == AppLanguage.bn ? const Locale('bn') : const Locale('en'),
        supportedLocales: const [Locale('en'), Locale('bn')],
        localizationsDelegates: const [
          BanglaMaterialLocalizationsDelegate(),
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          cupertino_ui.GlobalCupertinoLocalizations.delegate,
        ],
        routerConfig: router,
        builder: (context, child) {
          // Hold the first frame behind the splash until language is loaded.
          if (!_bootstrapped) {
            return const SizedBox.shrink();
          }
          return child ?? const SizedBox.shrink();
        },
      ),
    );
  }
}
