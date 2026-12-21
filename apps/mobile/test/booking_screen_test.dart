import 'dart:async';

import 'package:bcarz_app/api/api_client.dart';
import 'package:bcarz_app/features/home/booking_screen.dart';
import 'package:bcarz_app/i18n/bangla_material_localizations.dart';
import 'package:bcarz_app/models/models.dart';
import 'package:bcarz_app/state/api_provider.dart';
import 'package:bcarz_app/state/booking_form_provider.dart';
import 'package:bcarz_app/state/catalog_providers.dart';
import 'package:bcarz_app/theme/brand_theme.dart';
import 'package:cupertino_ui/cupertino_ui.dart' as cupertino_ui;
import 'package:flutter_localizations/flutter_localizations.dart'
    show GlobalWidgetsLocalizations;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUpAll(() => initializeDateFormatting());

  testWidgets(
    'Trip direction fits a narrow screen and restores the one-way trip type',
    (tester) async {
      tester.view.physicalSize = const Size(320, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final container = await _pumpBookingScreen(
        tester,
        theme: BrandTheme.dark(),
      );
      final airport = find.text('Airport Transfer');
      await tester.tap(airport);
      await tester.pumpAndSettle();
      expect(find.text('Airport drop-off'), findsOneWidget);

      await tester.tap(find.text('Round trip'));
      await tester.pumpAndSettle();
      expect(container.read(bookingFormProvider).isRoundTrip, isTrue);
      expect(find.text('Trip type'), findsNothing);
      await tester.scrollUntilVisible(
        find.text('Return departure'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Return departure'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('One way').hitTestable(),
        -160,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('One way'));
      await tester.pumpAndSettle();
      expect(container.read(bookingFormProvider).service, 'airport');
      expect(
        _background(tester, airport),
        BrandTheme.dark().colorScheme.primaryContainer,
      );
    },
  );

  for (final theme in [BrandTheme.light(), BrandTheme.dark()]) {
    testWidgets(
      'Trip type selection uses readable colors in ${theme.brightness.name} mode',
      (tester) async {
        await _pumpBookingScreen(tester, theme: theme);

        final scheme = theme.colorScheme;
        final city = find.text('City Package');
        final airport = find.text('Airport Transfer');

        expect(_background(tester, city), scheme.primaryContainer);
        expect(_background(tester, airport), scheme.surface);

        await tester.tap(airport);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 150));

        expect(_background(tester, city), scheme.surface);
        expect(_background(tester, airport), scheme.primaryContainer);
        expect(
          tester.widget<Text>(airport).style?.color,
          scheme.onPrimaryContainer,
        );
        final airportDetail = find.text('Airport pickups and drop-offs');
        expect(
          tester.widget<Text>(airportDetail).style?.color,
          scheme.onPrimaryContainer,
        );
      },
    );

    testWidgets(
      'Vehicle selection uses readable colors in ${theme.brightness.name} mode',
      (tester) async {
        await _pumpBookingScreen(tester, theme: theme);
        final scheme = theme.colorScheme;
        final noah = find.text('Noah');
        await tester.scrollUntilVisible(
          noah,
          260,
          scrollable: find.byType(Scrollable).first,
        );
        expect(_background(tester, noah), scheme.surface);

        await tester.tap(noah);
        await tester.pumpAndSettle();

        expect(_background(tester, noah), scheme.primaryContainer);
        expect(
          tester.widget<Text>(noah).style?.color,
          scheme.onPrimaryContainer,
        );
        expect(
          tester.widget<Text>(find.text('6 seats')).style?.color,
          scheme.onPrimaryContainer,
        );
      },
    );
  }

  for (final (locale, evening, morning) in [
    (const Locale('en'), '6:30 PM', '6:30 AM'),
    (const Locale('bn'), '৬:৩০ PM', '৬:৩০ AM'),
  ]) {
    testWidgets('Pickup time uses AM/PM in ${locale.languageCode}', (
      tester,
    ) async {
      tester.platformDispatcher.alwaysUse24HourFormatTestValue = true;
      addTearDown(tester.platformDispatcher.clearAlwaysUse24HourTestValue);
      final container = await _pumpBookingScreen(
        tester,
        theme: BrandTheme.light(),
        locale: locale,
      );
      container.read(bookingFormProvider.notifier).setSchedule(time: '18:30');
      await tester.pumpAndSettle();
      final time = find.text(evening);
      await tester.scrollUntilVisible(
        time.hitTestable(),
        160,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(time);
      await tester.pumpAndSettle();

      final picker = find.byType(TimePickerDialog);
      final okLabel = MaterialLocalizations.of(tester.element(picker))
          .okButtonLabel;
      expect(find.text('PM'), findsOneWidget);
      await tester.tap(find.text('AM'));
      await tester.tap(find.text(okLabel));
      await tester.pumpAndSettle();
      expect(find.text(morning), findsOneWidget);
      expect(container.read(bookingFormProvider).time, '06:30');
    });
  }
}

Color? _background(WidgetTester tester, Finder label) {
  final card = tester.widget<AnimatedContainer>(
    find.ancestor(of: label, matching: find.byType(AnimatedContainer)),
  );
  return (card.decoration as BoxDecoration).color;
}

Future<ProviderContainer> _pumpBookingScreen(
  WidgetTester tester, {
  required ThemeData theme,
  Locale locale = const Locale('en'),
}) async {
  SharedPreferences.setMockInitialValues({});
  final api = Completer<ApiClient>();
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWith((_) => api.future),
      catalogProvider.overrideWith(
        (_) async => const [
          CatalogRoute(
            service: 'city',
            pickup: 'dhaka',
            destination: 'dhaka',
            vehicleClasses: ['sedan', 'mpv'],
            minimumReturnMinutes: {},
          ),
        ],
      ),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: theme,
        locale: locale,
        supportedLocales: const [Locale('en'), Locale('bn')],
        localizationsDelegates: const [
          BanglaMaterialLocalizationsDelegate(),
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          cupertino_ui.GlobalCupertinoLocalizations.delegate,
        ],
        home: const BookingScreen(),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return container;
}
